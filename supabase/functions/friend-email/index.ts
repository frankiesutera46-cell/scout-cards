// Juice Box Football: the email for a friend request, and the invite for a coach with no account.
// The app calls this right after a coach asks another to be friends.
//   { user: "<uuid>" }   a request to a coach who has an account: emails that coach, once.
//   { email: "<addr>" }  an invite kept by jb_friend_request_email for an address with no account:
//                        emails that address, once ever per inviting coach.
// It only acts on a request or invite the signed-in caller made himself in the last 15 minutes that
// has not been emailed yet. The limits (20 requests a day, 5 invites a day) are enforced in the
// database, so this cannot be used to mail anyone else or to mail in bulk.
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF; the caller's sign-in is checked below.

const FROM = Deno.env.get("WELCOME_FROM") || "Juice Box Football <hello@juiceboxfootball.cc>";
const SITE = (Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc").replace(/\/+$/, "");
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: KEY(), Authorization: "Bearer " + KEY(), "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
  return r.json();
}
async function mail(to: string, replyTo: string, subject: string, text: string, html: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: replyTo, subject, text, html }),
  });
  return r.ok;
}
const wrap = (inner: string, foot: string) =>
  `<div style="font:15px/1.55 Arial,sans-serif;color:#1a1a1a;max-width:520px">${inner}<p style="font-size:12px;color:#777">${foot}</p></div>`;
const button = (href: string, label: string) =>
  `<p><a href="${href}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold">${label}</a></p>`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in first." }, 401);
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: KEY(), Authorization: "Bearer " + token } });
    if (!ur.ok) return json({ error: "Sign in first." }, 401);
    const me = await ur.json();
    const myEmail = String(me.email || "").toLowerCase();
    if (!me.id || !myEmail) return json({ error: "Sign in first." }, 401);

    const body = await req.json().catch(() => ({}));
    const since = encodeURIComponent(new Date(Date.now() - 15 * 60e3).toISOString());
    const profs: any[] = await db("coach_profiles?user_id=eq." + me.id + "&select=name,school,role&limit=1");
    const p = profs[0] || {};
    const name = String(p.name || "").trim();
    if (!name) return json({ sent: 0 }); // a coach with no profile cannot ask anyone
    const school = String(p.school || "").trim(), role = String(p.role || "").trim();
    const who = name + (school ? " (" + [role, school].filter(Boolean).join(", ") + ")" : "");

    // 1) A request to a coach who has an account.
    const other = String(body.user || "");
    if (UUID.test(other) && other !== me.id) {
      const a = me.id < other ? me.id : other, b = me.id < other ? other : me.id;
      const claimed: any[] = await db("coach_links?a=eq." + a + "&b=eq." + b + "&status=eq.pending&requested_by=eq." + me.id + "&notify_sent_at=is.null&created_at=gt." + since,
        { method: "PATCH", body: JSON.stringify({ notify_sent_at: new Date().toISOString() }) });
      if (!claimed.length) return json({ sent: 0 });
      const au = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/admin/users/" + other, { headers: { apikey: KEY(), Authorization: "Bearer " + KEY() } });
      const to = au.ok ? String((await au.json()).email || "").toLowerCase() : "";
      if (!to) return json({ sent: 0 });
      const link = SITE + "/?coaches=1";
      const ok = await mail(to, myEmail, name + " wants to connect on Juice Box",
        `${who} sent you a friend request on Juice Box Football.\n\nFriends can send each other plays and messages. Open Juice Box, tap Share, then Coaches, to accept or decline.\n\n${link}\n\nIf you do not know this coach, you can ignore this, or block him from the same screen.`,
        wrap(`<p><b>${esc(who)}</b> sent you a friend request on Juice Box Football.</p><p>Friends can send each other plays and messages. Open Juice Box, tap <b>Share</b>, then <b>Coaches</b>, to accept or decline.</p>${button(link, "Open Juice Box")}`,
          "If you do not know this coach, you can ignore this, or block him from the same screen."));
      if (!ok) await db("coach_links?a=eq." + a + "&b=eq." + b, { method: "PATCH", body: JSON.stringify({ notify_sent_at: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }

    // 2) An invite to an address with no account.
    const email = String(body.email || "").trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email !== myEmail) {
      const claimed: any[] = await db("coach_invites?from_user=eq." + me.id + "&to_email=eq." + encodeURIComponent(email) + "&email_sent_at=is.null&claimed_at=is.null&created_at=gt." + since,
        { method: "PATCH", body: JSON.stringify({ email_sent_at: new Date().toISOString() }) });
      if (!claimed.length) return json({ sent: 0 });
      const ok = await mail(email, myEmail, name + " invited you to Juice Box Football",
        `${who} wants to connect with you on Juice Box Football, where coaches draw scout cards and play sheets and send plays to each other.\n\nSign up at ${SITE} with this email address (7 days free, no card needed) and his friend request will be waiting.\n\nReplying to this email goes to ${myEmail}. This is a one-time invitation from that coach; you will not get another from Juice Box unless you sign up.`,
        wrap(`<p><b>${esc(who)}</b> wants to connect with you on Juice Box Football, where coaches draw scout cards and play sheets and send plays to each other.</p><p>Sign up with this email address (7 days free, no card needed) and his friend request will be waiting.</p>${button(SITE, "See Juice Box")}`,
          `Replying to this email goes to ${esc(myEmail)}. This is a one-time invitation from that coach; you will not get another from Juice Box unless you sign up.`));
      if (!ok) await db("coach_invites?id=eq." + claimed[0].id, { method: "PATCH", body: JSON.stringify({ email_sent_at: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }
    return json({ sent: 0 });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
