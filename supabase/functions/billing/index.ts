// Juice Box Football billing: starts Stripe Checkout for N coach seats, or opens the Stripe
// billing portal (change seats, update card, invoices, cancel).
// Secrets (Supabase > Edge Functions > Secrets): STRIPE_SECRET_KEY, SITE_URL (optional).
// Prices are found by lookup key, so test and live mode need no ID changes:
//   juicebox_yearly  - volume tiers per coach per year  ($150 / $135 / $120 / $105)
//   juicebox_monthly - volume tiers per coach per month ($15 / $13.50 / $12 / $10.50)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

const STRIPE = "https://api.stripe.com/v1";
// Pin the API version: the account default is old (2018) and lacks some Checkout options.
const SV = "2024-06-20";
const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function stripe(path: string, params: Record<string, string>) {
  const r = await fetch(STRIPE + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + Deno.env.get("STRIPE_SECRET_KEY"),
      "Stripe-Version": SV,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const b = await r.json();
  if (!r.ok) throw new Error(b?.error?.message || "Stripe error");
  return b;
}

// Seat prices, per coach. Volume tiers: every seat is billed at the tier the total falls in.
const PLANS: Record<string, { interval: string; tiers: number[]; nickname: string }> = {
  juicebox_yearly: { interval: "year", tiers: [15000, 13500, 12000, 10500], nickname: "Yearly per coach" },
  juicebox_monthly: { interval: "month", tiers: [1500, 1350, 1200, 1050], nickname: "Monthly per coach" },
};

// Find the price by lookup key. If it is missing (first use in live mode), create the product and
// price exactly as they exist in test mode, so test and live always match.
async function priceFor(interval: string) {
  const key = interval === "month" ? "juicebox_monthly" : "juicebox_yearly";
  const found = await stripeGet("/prices?active=true&lookup_keys[]=" + key);
  if (found.data?.length) return found.data[0].id as string;
  const pr = await fetch(STRIPE + "/products/juicebox_coach_seat", {
    headers: { Authorization: "Bearer " + Deno.env.get("STRIPE_SECRET_KEY"), "Stripe-Version": SV },
  });
  if (pr.status === 404) {
    await stripe("/products", {
      id: "juicebox_coach_seat",
      name: "Juice Box Football - Coach seat",
      description: "Full access to Juice Box Football for one coach",
      statement_descriptor: "JUICEBOX FOOTBALL",
    });
  }
  const plan = PLANS[key];
  const t = plan.tiers;
  const p = await stripe("/prices", {
    product: "juicebox_coach_seat", currency: "usd", "recurring[interval]": plan.interval,
    billing_scheme: "tiered", tiers_mode: "volume", lookup_key: key, nickname: plan.nickname, tax_behavior: "exclusive",
    "tiers[0][up_to]": "1", "tiers[0][unit_amount]": String(t[0]),
    "tiers[1][up_to]": "4", "tiers[1][unit_amount]": String(t[1]),
    "tiers[2][up_to]": "9", "tiers[2][unit_amount]": String(t[2]),
    "tiers[3][up_to]": "inf", "tiers[3][unit_amount]": String(t[3]),
  });
  return p.id as string;
}

async function stripeGet(path: string) {
  const r = await fetch(STRIPE + path, { headers: { Authorization: "Bearer " + Deno.env.get("STRIPE_SECRET_KEY"), "Stripe-Version": SV } });
  const b = await r.json();
  if (!r.ok) throw new Error(b?.error?.message || "Stripe error");
  return b;
}

// The billing portal (change seats or yearly/monthly, update card, invoices, cancel). Made once and
// reused: found by metadata, so it works the same in test and live mode with nothing set up by hand.
async function portalConfig() {
  const list = await stripeGet("/billing_portal/configurations?active=true&limit=100");
  const found = list.data.find((c: any) => c.metadata?.app === "juicebox" && c.metadata?.v === "1");
  if (found) return found.id as string;
  const yearly = await priceFor("year"), monthly = await priceFor("month");
  const c = await stripe("/billing_portal/configurations", {
    "metadata[app]": "juicebox", "metadata[v]": "1",
    "business_profile[headline]": "Juice Box Football: manage your plan",
    "business_profile[privacy_policy_url]": SITE + "/privacy.html",
    "business_profile[terms_of_service_url]": SITE + "/terms.html",
    "features[customer_update][enabled]": "true",
    "features[customer_update][allowed_updates][0]": "email",
    "features[customer_update][allowed_updates][1]": "name",
    "features[customer_update][allowed_updates][2]": "address",
    "features[invoice_history][enabled]": "true",
    "features[payment_method_update][enabled]": "true",
    "features[subscription_cancel][enabled]": "true",
    "features[subscription_cancel][mode]": "at_period_end",
    "features[subscription_cancel][cancellation_reason][enabled]": "true",
    "features[subscription_cancel][cancellation_reason][options][0]": "too_expensive",
    "features[subscription_cancel][cancellation_reason][options][1]": "missing_features",
    "features[subscription_cancel][cancellation_reason][options][2]": "unused",
    "features[subscription_cancel][cancellation_reason][options][3]": "other",
    "features[subscription_update][enabled]": "true",
    "features[subscription_update][default_allowed_updates][0]": "price",
    "features[subscription_update][default_allowed_updates][1]": "quantity",
    "features[subscription_update][proration_behavior]": "create_prorations",
    "features[subscription_update][products][0][product]": "juicebox_coach_seat",
    "features[subscription_update][products][0][prices][0]": yearly,
    "features[subscription_update][products][0][prices][1]": monthly,
  });
  return c.id as string;
}

async function db(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status);
  return r.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Who is asking: verify the coach's sign-in token with Supabase Auth.
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, Authorization: "Bearer " + token },
    });
    if (!ur.ok) return json({ error: "Sign in first" }, 401);
    const user = await ur.json();

    const body = await req.json().catch(() => ({}));
    const teams = await db("teams?owner=eq." + user.id + "&select=*");
    let team = teams[0];
    if (!team) team = (await db("teams", { method: "POST", body: JSON.stringify({ owner: user.id }) }))[0];

    // Reuse one Stripe customer per team.
    let customer = team.stripe_customer_id;
    if (!customer) {
      const c = await stripe("/customers", {
        email: user.email || "",
        "metadata[team_id]": team.id,
        "metadata[user_id]": user.id,
        ...(team.name ? { name: team.name } : {}),
      });
      customer = c.id;
      await db("teams?id=eq." + team.id, { method: "PATCH", body: JSON.stringify({ stripe_customer_id: customer }) });
    }

    if (body.action === "portal") {
      const p = await stripe("/billing_portal/sessions", { customer, configuration: await portalConfig(), return_url: SITE + "/?billing=portal" });
      return json({ url: p.url });
    }

    if (team.stripe_subscription_id && team.status !== "canceled") {
      // Already subscribed: seat changes happen in the portal.
      const p = await stripe("/billing_portal/sessions", { customer, configuration: await portalConfig(), return_url: SITE + "/?billing=portal" });
      return json({ url: p.url });
    }

    const seats = Math.max(1, Math.min(200, parseInt(body.seats, 10) || 1));
    const price = await priceFor(body.interval);
    const s = await stripe("/checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: team.id,
      "line_items[0][price]": price,
      "line_items[0][quantity]": String(seats),
      "line_items[0][adjustable_quantity][enabled]": "true",
      "line_items[0][adjustable_quantity][minimum]": "1",
      "line_items[0][adjustable_quantity][maximum]": "200",
      "subscription_data[metadata][team_id]": team.id,
      allow_promotion_codes: "true",
      billing_address_collection: "auto",
      success_url: SITE + "/?billing=success",
      cancel_url: SITE + "/?billing=cancel",
    });
    return json({ url: s.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
