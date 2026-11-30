// Juice Box Football billing: starts Stripe Checkout for N coach seats, or opens the Stripe
// billing portal (change seats, update card, invoices, cancel).
// Secrets (Supabase > Edge Functions > Secrets): STRIPE_SECRET_KEY, STRIPE_PRICE_YEARLY (volume-tiered,
// per coach per year), STRIPE_PRICE_MONTHLY (volume-tiered, per coach per month), SITE_URL.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

const STRIPE = "https://api.stripe.com/v1";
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
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const b = await r.json();
  if (!r.ok) throw new Error(b?.error?.message || "Stripe error");
  return b;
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
      const p = await stripe("/billing_portal/sessions", { customer, return_url: SITE + "/?billing=portal" });
      return json({ url: p.url });
    }

    if (team.stripe_subscription_id && team.status !== "canceled") {
      // Already subscribed: seat changes happen in the portal.
      const p = await stripe("/billing_portal/sessions", { customer, return_url: SITE + "/?billing=portal" });
      return json({ url: p.url });
    }

    const seats = Math.max(1, Math.min(200, parseInt(body.seats, 10) || 1));
    const price = Deno.env.get(body.interval === "month" ? "STRIPE_PRICE_MONTHLY" : "STRIPE_PRICE_YEARLY")!;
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
