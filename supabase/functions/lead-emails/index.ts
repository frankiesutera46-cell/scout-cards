// Juice Box Football: one email to each coach who unlocks the free resource library.
// It confirms the library link and says what the app does. Runs every hour from a Supabase cron job.
// Each row is claimed before sending, so nobody gets it twice. At most 25 an hour, so a flood of
// junk sign-ups cannot turn this into a bulk sender.
// Secrets: RESEND_API_KEY. Optional: MAIL_ADDRESS (postal address for the footer). Deploy with "Verify JWT" OFF.

const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const FROM = Deno.env.get("WELCOME_FROM") || "Frankie at Juice Box Football <hello@juiceboxfootball.cc>";
const REPLY_TO = "frankiesutera46@gmail.com";
const ADDRESS = Deno.env.get("MAIL_ADDRESS") || "";
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const KEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: KEY(), Authorization: "Bearer " + KEY(), "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
  return r.json();
}
const P = (t: string) => `<p style="margin:0 0 16px;font:15px/1.55 Arial,sans-serif;color:#333">${t}</p>`;

function mail() {
  const foot = `You're getting this because you asked for the free coaching library at juiceboxfootball.cc. Reply "stop" and I won't email you again.` + (ADDRESS ? ` Juice Box Football, ${ADDRESS}.` : "");
  return {
    subject: "Your free coaching sheets",
    html: `<!doctype html><html><body style="margin:0;background:#f4f3ef;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e3e1dc;border-radius:12px"><tr><td style="padding:28px 28px 8px 28px">
<h1 style="margin:0 0 14px;font:700 22px/1.3 Arial,sans-serif;color:#111">Your free coaching sheets</h1>
${P(`Hey Coach, thanks for grabbing the library. All 11 sheets are here any time you need to print more:`)}
<p style="margin:6px 0 24px"><a href="${SITE}/resources/" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 26px;border-radius:8px">Open the library</a></p>
${P(`I'm a defensive coordinator, and I built these because I was tired of drawing the same sheets by hand every week.`)}
${P(`If you'd rather not fill them in by hand, Juice Box builds the same scout cards, play sheets, install sheets and call sheets on your laptop, with your logo. It's free for 7 days, no card needed: <a href="${SITE}/?signup" style="color:#6d3fe0">start a trial</a>.`)}
${P(`One question, if you have ten seconds: what do you draw your scout cards in right now? Just reply. It comes straight to me.`)}
<p style="margin:0 0 26px;font:14px/1.55 Arial,sans-serif;color:#333">Frankie Sutera<br><span style="color:#777">Defensive Coordinator, Corner Canyon HS &middot; Builder of Juice Box</span></p>
</td></tr></table>
<p style="font:12px/1.5 Arial,sans-serif;color:#888;margin:14px 0 0;max-width:560px">${foot}</p>
</td></tr></table></body></html>`,
    text: `Hey Coach, thanks for grabbing the library. All 11 sheets are here any time you need to print more: ${SITE}/resources/\n\nI'm a defensive coordinator, and I built these because I was tired of drawing the same sheets by hand every week.\n\nIf you'd rather not fill them in by hand, Juice Box builds the same scout cards, play sheets, install sheets and call sheets on your laptop, with your logo. Free for 7 days, no card needed: ${SITE}/?signup\n\nOne question, if you have ten seconds: what do you draw your scout cards in right now? Just reply. It comes straight to me.\n\nFrankie Sutera\nDefensive Coordinator, Corner Canyon HS\n\n${foot}`,
  };
}

Deno.serve(async (_req) => {
  try {
    const now = new Date().toISOString();
    // Oldest 25 that have not had it. Claim them first.
    const due: any[] = await db("jb_leads?welcomed_at=is.null&unsub=is.false&select=email&order=created_at.asc&limit=25");
    let sent = 0; const errors: string[] = [];
    for (const l of due) {
      const got: any[] = await db("jb_leads?email=eq." + encodeURIComponent(l.email) + "&welcomed_at=is.null", { method: "PATCH", body: JSON.stringify({ welcomed_at: now }) });
      if (!got.length) continue; // another run took it
      const m = mail();
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [l.email], reply_to: REPLY_TO, subject: m.subject, html: m.html, text: m.text }),
      });
      if (r.ok) sent++;
      else { errors.push((await r.text()).slice(0, 200)); await db("jb_leads?email=eq." + encodeURIComponent(l.email), { method: "PATCH", body: JSON.stringify({ welcomed_at: null }) }); }
    }
    return json({ due: due.length, sent, errors });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
