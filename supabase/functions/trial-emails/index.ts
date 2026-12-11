// Juice Box Football: trial reminder emails.
//  - "Day 3 check-in" once, 2 to 4 days in. One version for coaches who have not named a card yet
//    (offers help), one for coaches who have (points at play sheets and the staff invite).
//  - "2 days left" once, when a trial has 2 days or less to go.
//  - "Your trial ended" once, right after it ends (skipped for trials that ended more than 3 days ago).
// Runs every hour from a Supabase cron job. Safe to call any time: each email is claimed in the
// database before it is sent, so nobody gets one twice and only coaches who are due get one.
// The owner (Frankie) can send himself both as a preview with {"preview": true}.
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF.

const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const FROM = Deno.env.get("WELCOME_FROM") || "Frankie at Juice Box Football <hello@juiceboxfootball.cc>";
const REPLY_TO = "frankiesutera46@gmail.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: KEY(), Authorization: "Bearer " + KEY(), "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
  return r.json();
}
async function ownerEmail(id: string): Promise<string | null> {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/admin/users/" + id, { headers: { apikey: KEY(), Authorization: "Bearer " + KEY() } });
  if (!r.ok) return null;
  const u = await r.json();
  return u.email || null;
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Denver" });
}

const PRICES = `<b>$150 per coach per year</b>, or $15 a month. Staffs pay less per coach: $135 each for 2 to 4 coaches, $120 for 5 to 9, $105 for 10 or more.`;
const PRICES_TXT = "$150 per coach per year, or $15 a month. Staffs pay less per coach: $135 each for 2-4 coaches, $120 for 5-9, $105 for 10+.";

function shell(inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f3ef;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e3e1dc;border-radius:12px">
<tr><td style="padding:28px 28px 8px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:20px"><tr><td style="vertical-align:middle"><img src="${SITE}/icon-192.png" alt="Juice Box Football" width="44" height="44" style="display:block;border-radius:10px"></td><td style="padding-left:11px;vertical-align:middle"><div style="font:800 22px/1 Arial,sans-serif;letter-spacing:-.5px;color:#161614">Juice Box</div><div style="font:700 9px/1 Arial,sans-serif;letter-spacing:3px;color:#8a857f;margin-top:5px">FOOTBALL</div></td></tr></table>
  ${inner}
  <p style="margin:0 0 26px;font:14px/1.55 Arial,sans-serif;color:#333">Frankie Sutera<br><span style="color:#777">Defensive Coordinator, Corner Canyon HS &middot; Builder of Juice Box</span></p>
</td></tr></table>
<p style="font:12px/1.5 Arial,sans-serif;color:#888;margin:14px 0 0">You're getting this because you started a Juice Box Football trial at juiceboxfootball.cc.</p>
</td></tr></table></body></html>`;
}
const P = (t: string) => `<p style="margin:0 0 16px;font:15px/1.55 Arial,sans-serif;color:#333">${t}</p>`;
const BTN = (t: string) => `<p style="margin:6px 0 24px"><a href="${SITE}/?plan" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 26px;border-radius:8px">${t}</a></p>`;

function reminder(ends: string) {
  const day = fmtDate(ends);
  return {
    subject: "2 days left on your Juice Box trial",
    html: shell(
      `<h1 style="margin:0 0 14px;font:700 22px/1.3 Arial,sans-serif;color:#111">2 days left on your trial</h1>` +
      P(`Hey Coach, quick heads up: your free trial ends <b>${day}</b>.`) +
      P(`Everything you've built stays put. To keep editing after that, pick a plan: ${PRICES}`) +
      BTN("Pick a plan") +
      P(`Still figuring it out, or need a few more days to try it with your staff? Just reply to this email. It comes straight to me.`)
    ),
    text: `Hey Coach, quick heads up: your free trial ends ${day}.\n\nEverything you've built stays put. To keep editing after that, pick a plan: ${PRICES_TXT}\n\nPick a plan: ${SITE}/?plan\n\nStill figuring it out, or need a few more days to try it with your staff? Just reply to this email.\n\nFrankie Sutera`,
  };
}
// Has this coach named at least one card of his own? (The sample card does not count.)
async function builtCards(owner: string): Promise<number> {
  try {
    const rows: any[] = await db("cards?user_id=eq." + owner + "&select=cards_data");
    let n = 0;
    for (const g of (rows[0]?.cards_data?.games || [])) for (const c of (g.cards || [])) {
      const name = String(c?.play || "").trim();
      if (name && !/^sample:/i.test(name)) n++;
    }
    return n;
  } catch (_) { return 0; }
}
function nudge(built: number) {
  if (built > 0) return {
    subject: "Two things worth trying before your trial ends",
    html: shell(
      `<h1 style="margin:0 0 14px;font:700 22px/1.3 Arial,sans-serif;color:#111">You've got ${built} card${built === 1 ? "" : "s"} built</h1>` +
      P(`Hey Coach, nice start. Two things most coaches miss in the first week:`) +
      P(`<b>1. Create &rarr; Play sheet.</b> It turns the card you already drew into a page with each position's rule under it. You don't draw anything twice.`) +
      P(`<b>2. Account &rarr; invite your staff.</b> Up to 4 more coaches can use your trial, each with his own login.`) +
      `<p style="margin:6px 0 24px"><a href="${SITE}" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 26px;border-radius:8px">Open Juice Box</a></p>` +
      P(`What's missing for your staff? Reply and tell me. It comes straight to me.`)
    ),
    text: `Hey Coach, nice start: you've got ${built} card${built === 1 ? "" : "s"} built. Two things most coaches miss in the first week:\n\n1. Create > Play sheet turns the card you already drew into a page with each position's rule under it.\n2. Account > invite your staff. Up to 4 more coaches can use your trial.\n\nOpen Juice Box: ${SITE}\n\nWhat's missing for your staff? Reply and tell me.\n\nFrankie Sutera\nDefensive Coordinator, Corner Canyon HS`,
  };
  return {
    subject: "Want a hand with your first card?",
    html: shell(
      `<h1 style="margin:0 0 14px;font:700 22px/1.3 Arial,sans-serif;color:#111">Want a hand with your first card?</h1>` +
      P(`Hey Coach, you started a Juice Box trial a few days ago and haven't built a card yet. That usually means the week got busy or something wasn't obvious.`) +
      P(`The fastest start: pick a formation, tap a receiver, pick a route, drop in a front. That's a finished scout card.`) +
      `<p style="margin:6px 0 24px"><a href="${SITE}" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 26px;border-radius:8px">Build a card</a></p>` +
      P(`Or reply with one of your opponent's formations and I'll tell you exactly how to draw it. I'm a DC too, and this email comes straight to me.`)
    ),
    text: `Hey Coach, you started a Juice Box trial a few days ago and haven't built a card yet.\n\nThe fastest start: pick a formation, tap a receiver, pick a route, drop in a front. That's a finished scout card.\n\nBuild a card: ${SITE}\n\nOr reply with one of your opponent's formations and I'll tell you exactly how to draw it. I'm a DC too, and this email comes straight to me.\n\nFrankie Sutera\nDefensive Coordinator, Corner Canyon HS`,
  };
}
function ended() {
  return {
    subject: "Your Juice Box trial ended (your cards are saved)",
    html: shell(
      `<h1 style="margin:0 0 14px;font:700 22px/1.3 Arial,sans-serif;color:#111">Your trial ended. Nothing's deleted.</h1>` +
      P(`Hey Coach, your 7-day trial wrapped up. Your cards, play sheets and playbook are all still there. You can open and look at them anytime; editing is paused.`) +
      P(`Pick a plan to keep building: ${PRICES}`) +
      BTN("Pick a plan") +
      P(`If you need a few more days to try it with your staff, reply to this email and I'll extend your trial.`)
    ),
    text: `Hey Coach, your 7-day trial wrapped up. Your cards, play sheets and playbook are all still there. You can open and look at them anytime; editing is paused.\n\nPick a plan to keep building: ${PRICES_TXT}\n\nPick a plan: ${SITE}/?plan\n\nIf you need a few more days to try it with your staff, reply to this email and I'll extend your trial.\n\nFrankie Sutera`,
  };
}
async function send(to: string, m: { subject: string; html: string; text: string }) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject: m.subject, html: m.html, text: m.text }),
  });
  return r.ok ? null : await r.text();
}

async function run(kind: "nudge" | "reminder" | "ended") {
  const now = new Date();
  const iso = (d: Date) => encodeURIComponent(d.toISOString());
  const col = kind === "nudge" ? "nudge_sent_at" : kind === "reminder" ? "reminder_sent_at" : "ended_sent_at";
  const win = kind === "nudge"
    // 2 to 4 days in, and not inside the last 2 days (the "2 days left" email owns those).
    ? `created_at=lte.${iso(new Date(now.getTime() - 2 * 864e5))}&created_at=gt.${iso(new Date(now.getTime() - 4 * 864e5))}&trial_ends=gt.${iso(new Date(now.getTime() + 2 * 864e5))}`
    : kind === "reminder"
    ? `trial_ends=gt.${iso(now)}&trial_ends=lte.${iso(new Date(now.getTime() + 2 * 864e5))}&created_at=lt.${iso(new Date(now.getTime() - 2 * 864e5))}`
    : `trial_ends=lte.${iso(now)}&trial_ends=gt.${iso(new Date(now.getTime() - 3 * 864e5))}`;
  // Claim first so two runs can never send the same email.
  const claimed: any[] = await db(`teams?status=eq.trialing&${col}=is.null&${win}`, {
    method: "PATCH", body: JSON.stringify({ [col]: now.toISOString() }),
  });
  let sent = 0; const errors: string[] = [];
  for (const t of claimed) {
    const to = await ownerEmail(t.owner);
    const err = to ? await send(to, kind === "nudge" ? nudge(await builtCards(t.owner)) : kind === "reminder" ? reminder(t.trial_ends) : ended()) : "no email";
    if (err) { errors.push(err.slice(0, 200)); await db("teams?id=eq." + t.id, { method: "PATCH", body: JSON.stringify({ [col]: null }) }); }
    else sent++;
  }
  return { claimed: claimed.length, sent, errors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (body && body.preview) {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: KEY(), Authorization: "Bearer " + token } });
      const user = ur.ok ? await ur.json() : null;
      if (!user || String(user.email).toLowerCase() !== REPLY_TO) return json({ error: "Not allowed" }, 403);
      const e1 = await send(user.email, { ...reminder(new Date(Date.now() + 2 * 864e5).toISOString()), subject: "[Preview] 2 days left on your Juice Box trial" });
      const e2 = await send(user.email, { ...ended(), subject: "[Preview] Your Juice Box trial ended (your cards are saved)" });
      const n0 = nudge(0), n1 = nudge(3);
      const e3 = await send(user.email, { ...n0, subject: "[Preview] " + n0.subject });
      const e4 = await send(user.email, { ...n1, subject: "[Preview] " + n1.subject });
      return json({ preview: true, errors: [e1, e2, e3, e4].filter(Boolean) });
    }
    return json({ nudge: await run("nudge"), reminder: await run("reminder"), ended: await run("ended") });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
