// Juice Box Football: Stripe tells us when a subscription starts, changes seats, renews, fails or
// is canceled, and this keeps the team's plan in step.
// Deploy with "Verify JWT" turned OFF (Stripe has no Supabase sign-in); the Stripe signature is checked instead.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
// Stripe events to send: checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted, and for Juice Box Rewards:
// invoice.paid, charge.refunded, charge.dispute.created.
//
// Testing: a second endpoint in Stripe's test mode / sandbox points at this function with ?mode=test.
// It checks the signature with STRIPE_TEST_WEBHOOK_SECRET, reads Stripe with STRIPE_TEST_SECRET_KEY and
// only ever touches teams marked test_mode. The live endpoint never touches those teams.
//
// Rewards: payments, refunds and chargebacks are passed to jb_rw_payment / jb_rw_refund with the
// Stripe event id, so a repeated delivery changes nothing. A problem in the rewards step is logged and
// never fails the webhook: keeping the coach's plan in step always comes first.
//
// Refunds: a full refund or a chargeback of the plan's current payment cancels the plan right away.

const enc = new TextEncoder();

async function verify(raw: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2))) as Record<string, string>;
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = parts.t;
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(t + "." + raw)));
  const hex = Array.from(mac).map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].every((c, i) => c === hex[i]));
}

async function db(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
}

async function sget(key: string, path: string) {
  const r = await fetch("https://api.stripe.com/v1" + path, { headers: { Authorization: "Bearer " + key, "Stripe-Version": "2024-06-20" } });
  if (!r.ok) throw new Error("Could not read " + path.split("?")[0]);
  return r.json();
}
const getSub = (key: string, id: string) => sget(key, "/subscriptions/" + id);

// A full refund or a chargeback of the plan's current payment ends the plan: money back means no
// access. Partial refunds, and refunds of an older invoice, leave the plan alone.
async function cancelOnRefund(ev: any, key: string, test: boolean) {
  const o = ev.data.object;
  const dispute = ev.type === "charge.dispute.created";
  const ch = dispute ? await sget(key, "/charges/" + (typeof o.charge === "string" ? o.charge : o.charge?.id)) : o;
  if (!dispute && !(ch?.refunded === true || (ch?.amount > 0 && ch?.amount_refunded >= ch?.amount))) return "partial";
  const invId = typeof ch?.invoice === "string" ? ch.invoice : ch?.invoice?.id;
  if (!invId) return "no_invoice";
  const team = await teamFor(typeof ch.customer === "string" ? ch.customer : ch.customer?.id, test);
  if (!team?.stripe_subscription_id) return "no_plan";
  const sub = await getSub(key, team.stripe_subscription_id);
  const latest = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice?.id;
  if (latest !== invId) return "older_invoice";
  if (sub.status === "canceled" || sub.status === "incomplete_expired") return "already";
  const r = await fetch("https://api.stripe.com/v1/subscriptions/" + sub.id, {
    method: "DELETE",
    headers: { Authorization: "Bearer " + key, "Stripe-Version": "2024-06-20", "Idempotency-Key": "jb-refund-cancel-" + ev.id },
  });
  if (!r.ok) throw new Error("Could not cancel the plan after a refund: " + (await r.text()).slice(0, 200));
  await applySub(await r.json(), test);
  return "canceled";
}

async function dbGet(path: string) {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, { headers: { apikey: k, Authorization: "Bearer " + k } });
  if (!r.ok) throw new Error("Database error " + r.status);
  return r.json();
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/" + fn, {
    method: "POST", headers: { apikey: k, Authorization: "Bearer " + k, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + " " + r.status + " " + (await r.text()));
  return r.json();
}

// The team a Stripe customer belongs to, but only if it is on this endpoint's side of the test wall.
async function teamFor(customer: string, test: boolean) {
  if (!customer) return null;
  const rows = await dbGet("teams?stripe_customer_id=eq." + encodeURIComponent(customer) + "&select=*");
  const t = rows[0];
  return t && !!t.test_mode === test ? t : null;
}

// ----- Juice Box Rewards -----
async function rewardsPayment(ev: any, key: string, test: boolean) {
  const inv = ev.data.object;
  if (!inv.subscription && inv.billing_reason !== "subscription_create" && inv.billing_reason !== "subscription_cycle" && inv.billing_reason !== "subscription_update") return;
  const team = await teamFor(typeof inv.customer === "string" ? inv.customer : inv.customer?.id, test);
  if (!team) return;
  // what was actually collected for the plan: after discounts, before tax
  const amount = inv.total_excluding_tax ?? ((inv.total ?? 0) - (inv.tax ?? 0));
  const line = inv.lines?.data?.[0];
  const interval = line?.price?.recurring?.interval || line?.plan?.interval || team.billing_interval || "year";
  const paidAt = inv.status_transitions?.paid_at ? new Date(inv.status_transitions.paid_at * 1000).toISOString() : new Date().toISOString();
  let fp: string | null = null;
  try {
    const ch = typeof inv.charge === "string" ? await sget(key, "/charges/" + inv.charge) : inv.charge;
    fp = ch?.payment_method_details?.card?.fingerprint || null;
  } catch (_) { /* the fingerprint is a fraud check, not a requirement */ }
  await rpc("jb_rw_payment", { p_event: ev.id, p_team: team.id, p_invoice: inv.id, p_amount_cents: amount, p_interval: interval, p_paid_at: paidAt, p_card_fp: fp });
}
async function rewardsRefund(ev: any, key: string, test: boolean) {
  const o = ev.data.object;
  const dispute = ev.type === "charge.dispute.created";
  const ch = dispute ? await sget(key, "/charges/" + (typeof o.charge === "string" ? o.charge : o.charge?.id)) : o;
  if (!ch?.invoice) return;
  if (!(await teamFor(typeof ch.customer === "string" ? ch.customer : ch.customer?.id, test))) return;
  await rpc("jb_rw_refund", { p_event: ev.id, p_invoice: typeof ch.invoice === "string" ? ch.invoice : ch.invoice.id, p_refund_cents: dispute ? o.amount : ch.amount_refunded, p_reason: dispute ? "dispute" : "refund" });
}

const STATUS: Record<string, string> = {
  active: "active", trialing: "active", past_due: "past_due", unpaid: "past_due",
  canceled: "canceled", incomplete_expired: "canceled", incomplete: "past_due", paused: "canceled",
};

async function applySub(sub: any, test: boolean, teamHint?: string) {
  const teamId = sub.metadata?.team_id || teamHint;
  const item = sub.items?.data?.[0];
  const end = sub.current_period_end ?? item?.current_period_end;
  const patch = {
    status: STATUS[sub.status] || "canceled",
    seats: item?.quantity || 1,
    billing_interval: item?.price?.recurring?.interval || item?.plan?.interval || null,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
  };
  const where = teamId ? "id=eq." + teamId : "stripe_customer_id=eq." + patch.stripe_customer_id;
  // The test endpoint can only write to test teams. (The live path is unchanged, so it keeps working
  // whether or not the rewards migration that adds test_mode has been run.)
  await db("teams?" + where + (test ? "&test_mode=eq.true" : ""), { method: "PATCH", body: JSON.stringify(patch) });
}

Deno.serve(async (req) => {
  const raw = await req.text();
  const test = new URL(req.url).searchParams.get("mode") === "test";
  const secret = Deno.env.get(test ? "STRIPE_TEST_WEBHOOK_SECRET" : "STRIPE_WEBHOOK_SECRET") || "";
  const key = Deno.env.get(test ? "STRIPE_TEST_SECRET_KEY" : "STRIPE_SECRET_KEY") || "";
  const ok = !!secret && await verify(raw, req.headers.get("stripe-signature") || "", secret);
  if (!ok) return new Response("Bad signature", { status: 400 });
  const ev = JSON.parse(raw);
  // A test event on the live endpoint (or the reverse) is acknowledged and ignored.
  if (!!ev.livemode === test) return new Response(JSON.stringify({ received: true, ignored: "mode" }), { headers: { "Content-Type": "application/json" } });
  try {
    const o = ev.data.object;
    if (ev.type === "checkout.session.completed" && o.subscription) { // (older API versions send no "mode")
      await applySub(await getSub(key, o.subscription), test, o.client_reference_id);
    } else if (ev.type.startsWith("customer.subscription.")) {
      // Stripe can deliver these out of order (an "incomplete" event after the "active" one), so
      // always read the subscription as it stands now instead of trusting the event's copy.
      await applySub(await getSub(key, o.id), test);
    } else if (ev.type === "invoice.paid" || ev.type === "charge.refunded" || ev.type === "charge.dispute.created") {
      try {
        if (ev.type === "invoice.paid") await rewardsPayment(ev, key, test); else await rewardsRefund(ev, key, test);
      } catch (e) { console.error("rewards:", (e as Error).message); }
      // Not inside the catch above: if ending the plan fails, answer 500 so Stripe sends the event again.
      if (ev.type !== "invoice.paid") console.log("refund:", await cancelOnRefund(ev, key, test));
    }
    return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response((e as Error).message, { status: 500 });
  }
});
