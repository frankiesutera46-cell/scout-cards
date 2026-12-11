// Juice Box Football: sends the welcome email once, to a coach whose 7-day trial just started.
// Called by the app right after sign-in. Works for Google and email sign-ups alike.
// Secrets: RESEND_API_KEY. Optional: WELCOME_FROM (default "Frankie at Juice Box Football <hello@juiceboxfootball.cc>").
// Deploy with "Verify JWT" OFF; the coach's sign-in is checked below.

const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const FROM = Deno.env.get("WELCOME_FROM") || "Frankie at Juice Box Football <hello@juiceboxfootball.cc>";
const REPLY_TO = "frankiesutera46@gmail.com";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function db(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status);
  return r.json();
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Denver" });
}

function emailHtml(trialEnds: string) {
  const step = (n: number, title: string, body: string) =>
    `<tr><td style="padding:0 0 18px 0;vertical-align:top;width:34px"><div style="width:26px;height:26px;border-radius:13px;background:#8b5cf6;color:#fff;font:700 13px/26px Arial,sans-serif;text-align:center">${n}</div></td>` +
    `<td style="padding:0 0 18px 10px;font:15px/1.5 Arial,sans-serif;color:#222"><b>${title}</b><br>${body}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f3ef;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:2px solid #1c1c1b;border-radius:12px">
<tr><td style="padding:28px 28px 8px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:20px"><tr><td style="vertical-align:middle"><img src="${SITE}/icon-192.png" alt="Juice Box Football" width="44" height="44" style="display:block;border-radius:10px"></td><td style="padding-left:11px;vertical-align:middle"><div style="font:800 22px/1 Arial,sans-serif;letter-spacing:-.5px;color:#161614">Juice Box</div><div style="font:700 9px/1 Arial,sans-serif;letter-spacing:3px;color:#8a857f;margin-top:5px">FOOTBALL</div></td></tr></table>
  <h1 style="margin:0 0 10px;font:700 24px/1.25 Arial,sans-serif;color:#111">Welcome to Juice Box Football</h1>
  <p style="margin:0 0 18px;font:15px/1.55 Arial,sans-serif;color:#333">Your free trial is on. You have every feature until <b>${fmtDate(trialEnds)}</b>, with no card needed. Here's the fastest way to get your money's worth out of the next 7 days:</p>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
    ${step(1, "Build your first scout card", "Pick a formation, tap a player to give him a route, drop in a defensive front. Most coaches have their first card done in under 5 minutes.")}
    ${step(2, "Load your playbook", "Open <b>Playbook</b> and import your calls from a CSV, or add them one at a time. Then find any call in 3 taps: pressure, front, coverage.")}
    ${step(3, "Make it yours", "In <b>Account &rarr; Team branding</b>, upload your logo and set your team color. Every Play sheet and export gets your branding.")}
    ${step(4, "Print a Play sheet", "<b>Create &rarr; Play sheet</b> turns any card into a playbook page with your coaching points, ready to print or add straight to your Playbook.")}
    ${step(5, "Bring your staff", "In <b>Account</b>, invite up to 4 more coaches by email. They get full access on your trial.")}
  </table>
  <p style="margin:4px 0 22px;text-align:center"><a href="${SITE}" style="display:inline-block;background:#8b5cf6;color:#fff;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 26px;border-radius:8px;border:2px solid #1c1c1b">Open Juice Box</a></p>
  <p style="margin:0 0 8px;font:14px/1.55 Arial,sans-serif;color:#333"><b>After the trial:</b> $150 per coach per year, or $15 a month. Staffs pay less per coach: $135 each for 2 to 4 coaches, $120 for 5 to 9, $105 for 10 or more. Pick a plan anytime in <b>Account</b>.</p>
  <p style="margin:0 0 22px;font:14px/1.55 Arial,sans-serif;color:#333">Works on iPad, Chromebook, Mac or PC. On an iPad, tap Share &rarr; Add to Home Screen and it opens like an app.</p>
  <p style="margin:0 0 4px;font:14px/1.55 Arial,sans-serif;color:#333">Questions, ideas, something broken? Just reply to this email. It comes straight to me.</p>
  <p style="margin:0 0 26px;font:14px/1.55 Arial,sans-serif;color:#333">Frankie Sutera<br><span style="color:#777">Defensive Coordinator, Corner Canyon HS (2026 Utah 6A champions) &middot; Builder of Juice Box</span></p>
</td></tr></table>
<p style="font:12px/1.5 Arial,sans-serif;color:#888;margin:14px 0 0">You're getting this because you started a Juice Box Football trial at juiceboxfootball.cc.</p>
</td></tr></table></body></html>`;
}

function emailText(trialEnds: string) {
  return `Welcome to Juice Box Football

Your free trial is on. You have every feature until ${fmtDate(trialEnds)}, no card needed.

1. Build your first scout card: pick a formation, tap a player to give him a route, drop in a defensive front.
2. Load your playbook: open Playbook and import your calls from a CSV. Find any call in 3 taps.
3. Make it yours: Account > Team branding, upload your logo and set your team color.
4. Print a Play sheet: Create > Play sheet turns any card into a playbook page.
5. Bring your staff: in Account, invite up to 4 more coaches by email.

Open Juice Box: ${SITE}

After the trial: $150 per coach per year, or $15 a month. Staffs pay less per coach: $135 each for 2-4 coaches, $120 for 5-9, $105 for 10+.

Questions? Just reply to this email.

Frankie Sutera
Defensive Coordinator, Corner Canyon HS (2026 Utah 6A champions)`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, Authorization: "Bearer " + token },
    });
    if (!ur.ok) return json({ error: "Sign in first" }, 401);
    const user = await ur.json();
    // Preview: the owner (Frankie) can send himself a copy anytime. Touches nothing in the database.
    const body = await req.json().catch(() => ({}));
    if (body && body.preview && String(user.email).toLowerCase() === REPLY_TO) {
      const ends = new Date(Date.now() + 7 * 864e5).toISOString();
      const p = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM, to: [user.email], reply_to: REPLY_TO,
          subject: "[Preview] Your Juice Box Football trial is on",
          html: emailHtml(ends), text: emailText(ends),
        }),
      });
      return p.ok ? json({ sent: true, preview: true }) : json({ sent: false, error: await p.text() }, 502);
    }
    // Claim the email first (welcomed_at was empty), so two tabs can never send it twice.
    const claimed = await db(
      "teams?owner=eq." + user.id + "&status=eq.trialing&welcomed_at=is.null",
      { method: "PATCH", body: JSON.stringify({ welcomed_at: new Date().toISOString() }) },
    );
    if (!claimed.length) return json({ sent: false, reason: "not new" });
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM, to: [user.email], reply_to: REPLY_TO,
        subject: "Your Juice Box Football trial is on",
        html: emailHtml(claimed[0].trial_ends), text: emailText(claimed[0].trial_ends),
      }),
    });
    if (!r.ok) {
      // Let it try again next sign-in.
      await db("teams?id=eq." + claimed[0].id, { method: "PATCH", body: JSON.stringify({ welcomed_at: null }) });
      return json({ sent: false, error: await r.text() }, 502);
    }
    return json({ sent: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
