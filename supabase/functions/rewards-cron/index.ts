// Juice Box Rewards: the daily job.
//   1. Releases rewards and commissions that have cleared their holding period (jb_rw_release).
//   2. Sends each released credit to the coach's Stripe customer balance, where Stripe takes it off
//      their next invoices automatically and carries any remainder forward.
//   3. On the 1st of the month, builds the ambassador payout list (paid by hand from the admin page).
// Runs from a Supabase cron job. Safe to call at any time and any number of times: a credit is sent
// once (the ledger row moves to "applied", and Stripe gets an idempotency key per ledger row).
// Secrets: STRIPE_SECRET_KEY, and STRIPE_TEST_SECRET_KEY for teams marked test_mode. Deploy with "Verify JWT" OFF.

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const SKEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function rpc(fn: string, args: Record<string, unknown> = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/" + fn, {
    method: "POST", headers: { apikey: SKEY(), Authorization: "Bearer " + SKEY(), "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + " " + r.status + " " + (await r.text()));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

Deno.serve(async () => {
  try {
    const released = await rpc("jb_rw_release");
    const todo: { ledger_id: number; amount_cents: number; customer: string; team_id: string; test_mode: boolean }[] = (await rpc("jb_rw_to_apply")) || [];
    let applied = 0; const failed: number[] = [];
    for (const row of todo.slice(0, 100)) {
      const key = Deno.env.get(row.test_mode ? "STRIPE_TEST_SECRET_KEY" : "STRIPE_SECRET_KEY");
      if (!key) { failed.push(row.ledger_id); continue; }
      try {
        // Stripe customer balance: a negative amount is credit toward future invoices.
        const r = await fetch("https://api.stripe.com/v1/customers/" + row.customer + "/balance_transactions", {
          method: "POST",
          headers: { Authorization: "Bearer " + key, "Stripe-Version": "2024-06-20", "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": "jb-rewards-ledger-" + row.ledger_id },
          body: new URLSearchParams({ amount: String(-row.amount_cents), currency: "usd", description: row.amount_cents >= 0 ? "Juice Box Rewards: referral credit" : "Juice Box Rewards: reward reversed" }),
        });
        const b = await r.json();
        if (!r.ok) throw new Error(b?.error?.message || "Stripe error");
        await rpc("jb_rw_applied", { p_ledger: row.ledger_id, p_stripe_ref: b.id });
        if (typeof b.ending_balance === "number") await rpc("jb_rw_set_balance", { p_team: row.team_id, p_cents: -b.ending_balance });
        applied++;
      } catch (e) { console.error("ledger", row.ledger_id, (e as Error).message); failed.push(row.ledger_id); }
    }
    let payouts = 0;
    const now = new Date();
    if (now.getUTCDate() === 1) {
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      payouts = await rpc("jb_rw_payouts_build", { p_period: prev.toISOString().slice(0, 7) });
    }
    // send any emails the steps above queued (reward earned, and so on); never fails the job
    let mailed: unknown = null;
    try {
      const m = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/rewards-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      mailed = m.ok ? await m.json() : "error " + m.status;
    } catch (e) { mailed = "error " + (e as Error).message; }
    return json({ released, applied, failed, payouts, mailed });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
