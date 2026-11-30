// Juice Box Football: Stripe tells us when a subscription starts, changes seats, renews, fails or
// is canceled, and this keeps the team's plan in step.
// Deploy with "Verify JWT" turned OFF (Stripe has no Supabase sign-in); the Stripe signature is checked instead.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.
// Stripe events to send: checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted.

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

async function getSub(id: string) {
  const r = await fetch("https://api.stripe.com/v1/subscriptions/" + id, {
    headers: { Authorization: "Bearer " + Deno.env.get("STRIPE_SECRET_KEY"), "Stripe-Version": "2024-06-20" },
  });
  if (!r.ok) throw new Error("Could not read subscription " + id);
  return r.json();
}

const STATUS: Record<string, string> = {
  active: "active", trialing: "active", past_due: "past_due", unpaid: "past_due",
  canceled: "canceled", incomplete_expired: "canceled", incomplete: "past_due", paused: "canceled",
};

async function applySub(sub: any, teamHint?: string) {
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
  await db("teams?" + where, { method: "PATCH", body: JSON.stringify(patch) });
}

Deno.serve(async (req) => {
  const raw = await req.text();
  const ok = await verify(raw, req.headers.get("stripe-signature") || "", Deno.env.get("STRIPE_WEBHOOK_SECRET") || "");
  if (!ok) return new Response("Bad signature", { status: 400 });
  const ev = JSON.parse(raw);
  try {
    const o = ev.data.object;
    if (ev.type === "checkout.session.completed" && o.subscription) { // (older API versions send no "mode")
      await applySub(await getSub(o.subscription), o.client_reference_id);
    } else if (ev.type.startsWith("customer.subscription.")) {
      // Stripe can deliver these out of order (an "incomplete" event after the "active" one), so
      // always read the subscription as it stands now instead of trusting the event's copy.
      await applySub(await getSub(o.id));
    }
    return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error(e);
    return new Response((e as Error).message, { status: 500 });
  }
});
