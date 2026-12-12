// Juice Box Rewards: sends the emails waiting in jb_rw_outbox (see supabase/rewards.sql).
//   reward_pending, reward_earned, reward_reversed      -> the coach who referred
//   amb_applied, amb_approved, amb_rejected, payout_sent -> the ambassador
//   admin_new_application                                -> the admin
// Nothing is queued unless the setting emails_enabled is true. Safe to call at any time and any
// number of times: each row is sent once, then marked. Called after the actions in the app and
// by the daily rewards job. Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF.
const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const FROM = Deno.env.get("WELCOME_FROM") || "Frankie at Juice Box Football <hello@juiceboxfootball.cc>";
const REPLY_TO = Deno.env.get("REPLY_TO") || "frankiesutera46@gmail.com";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" } });
const SKEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function rpc(fn: string, args: Record<string, unknown> = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/" + fn, {
    method: "POST", headers: { apikey: SKEY(), Authorization: "Bearer " + SKEY(), "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + " " + r.status + " " + (await r.text()));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const usd = (c: unknown) => { const v = Math.round(Number(c) || 0) / 100; return "$" + (v % 1 ? v.toFixed(2) : String(v)); };
const day = (iso: unknown) => { try { return new Date(String(iso)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/Denver" }); } catch (_) { return ""; } };

type Mail = { subject: string; lines: string[]; cta?: [string, string]; why: string };
const WHY_RW = "You're getting this because you shared your Juice Box Football referral link.";
const WHY_AMB = "You're getting this because you applied to the Juice Box Football ambassador program.";
function build(kind: string, d: any): Mail | null {
  switch (kind) {
    case "reward_pending": return { subject: "A coach you referred just subscribed", why: WHY_RW,
      lines: ["A coach you referred just started a Juice Box plan. Thank you.", `Your ${usd(d.cents)} credit is pending${d.available_at ? " until " + day(d.available_at) : ""}. After that it comes off your next bill by itself.`], cta: ["See your rewards", SITE + "/?rewards"] };
    case "reward_earned": return { subject: `You earned ${usd(d.cents)} in Juice Box credit`, why: WHY_RW,
      lines: [`${usd(d.cents)} in credit is now on your account. It comes off your next Juice Box bill automatically.`, d.milestone ? `That makes ${d.count} paid referral${d.count === 1 ? "" : "s"}. Thank you for spreading the word.` : "Thanks for spreading the word."], cta: ["Share your link again", SITE + "/?rewards"] };
    case "reward_reversed": return { subject: "A referral reward was cancelled", why: WHY_RW,
      lines: [`The coach you referred was refunded, so the ${usd(d.cents)} reward tied to that signup was cancelled.`, "Nothing else on your account changed."], cta: ["See your rewards", SITE + "/?rewards"] };
    case "amb_applied": return { subject: "We got your ambassador application", why: WHY_AMB,
      lines: [`Thanks${d.name ? ", " + d.name : ""}. Your application is in.`, "I read every one myself and will email you back, usually within a few days."], cta: ["View your application", SITE + "/?ambassador"] };
    case "amb_approved": return { subject: "You're in: your Juice Box ambassador link", why: WHY_AMB,
      lines: [`Welcome aboard${d.name ? ", " + d.name : ""}. You're approved.`, d.code ? `Your code is ${d.code}, and your link is ${SITE}/?ref=${d.code}` : "Your link is in your dashboard.", "Two things before you post: say you earn a commission when you share it, and send me a W-9 by replying to this email. I need it before your first payout."], cta: ["Open your dashboard", SITE + "/?ambassador"] };
    case "amb_rejected": return { subject: "About your ambassador application", why: WHY_AMB,
      lines: [`Thanks for applying${d.name ? ", " + d.name : ""}. I'm not able to approve it right now.`, "If something changes, like a bigger audience of coaches, you can update your details and apply again.", "In the meantime the regular referral program is open to you: you and any coach you refer each get $15."], cta: ["Update your application", SITE + "/?ambassador"] };
    case "payout_sent": return { subject: `Your ${usd(d.cents)} ambassador payout is on the way`, why: WHY_AMB,
      lines: [`I just sent ${usd(d.cents)}${d.method ? " by " + d.method : ""}${d.period ? " for " + d.period : ""}.`, "If it has not arrived in a day or two, reply to this email."], cta: ["See your payouts", SITE + "/?ambassador"] };
    case "admin_new_application": return { subject: `New ambassador application: ${d.name || "unnamed"}`, why: "You're getting this because you are the Juice Box Football rewards admin.",
      lines: [`${d.name || "Someone"}${d.org ? " (" + d.org + ")" : ""} applied to be an ambassador.`, d.audience ? "Audience: " + d.audience : "No audience given.", "Open Earn rewards, then Admin, to approve or reject."], cta: ["Open Juice Box", SITE + "/?rewards"] };
  }
  return null;
}
function render(m: Mail) {
  const p = m.lines.map((l) => `<p style="margin:0 0 16px;font:16px/1.55 Arial,sans-serif;color:#222">${esc(l)}</p>`).join("");
  const btn = m.cta ? `<p style="margin:6px 0 26px"><a href="${esc(m.cta[1])}" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 22px;border-radius:8px">${esc(m.cta[0])}</a></p>` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f4f3ef;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e3e1dc;border-radius:12px">
<tr><td style="padding:28px 28px 8px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:20px"><tr><td style="vertical-align:middle"><img src="${SITE}/icon-192.png" alt="Juice Box Football" width="44" height="44" style="display:block;border-radius:10px"></td><td style="padding-left:11px;vertical-align:middle"><div style="font:800 22px/1 Arial,sans-serif;letter-spacing:-.5px;color:#161614">Juice Box</div><div style="font:700 9px/1 Arial,sans-serif;letter-spacing:3px;color:#8a857f;margin-top:5px">FOOTBALL</div></td></tr></table>
  ${p}${btn}
  <p style="margin:0 0 26px;font:14px/1.55 Arial,sans-serif;color:#333">Frankie Sutera<br><span style="color:#777">Defensive Coordinator, Corner Canyon HS &middot; Builder of Juice Box</span></p>
</td></tr></table>
<p style="font:12px/1.5 Arial,sans-serif;color:#888;margin:14px 0 0">${esc(m.why)} <a href="${SITE}/rewards-terms/" style="color:#888">Program terms</a></p>
</td></tr></table></body></html>`;
  const text = m.lines.join("\n\n") + (m.cta ? "\n\n" + m.cta[0] + ": " + m.cta[1] : "") + "\n\nFrankie Sutera\nJuice Box Football\n\n" + m.why;
  return { subject: m.subject, html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  try {
    if (!Deno.env.get("RESEND_API_KEY")) return json({ sent: 0, skipped: "no mail key" });
    const rows: { id: number; email: string; kind: string; data: any }[] = (await rpc("jb_rw_outbox_next")) || [];
    let sent = 0; const failed: number[] = [];
    for (const row of rows) {
      const m = build(row.kind, row.data || {});
      if (!m) { await rpc("jb_rw_outbox_done", { p_id: row.id, p_error: "unknown kind" }); failed.push(row.id); continue; }
      const out = render(m);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json", "Idempotency-Key": "jb-rewards-mail-" + row.id },
        body: JSON.stringify({ from: FROM, to: [row.email], reply_to: REPLY_TO, subject: out.subject, html: out.html, text: out.text }),
      });
      if (r.ok) { await rpc("jb_rw_outbox_done", { p_id: row.id }); sent++; }
      else { failed.push(row.id); console.error("mail", row.id, r.status, (await r.text()).slice(0, 200)); } // left unsent: tried again next run
    }
    return json({ sent, failed });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
