// Juice Box Football: the email a coach gets when another coach sends him plays.
// The app calls this right after jb_share_send with the ids it just made. It only emails the
// address each share was sent to, only for shares the signed-in caller sent himself in the last
// 15 minutes, and only once per share. The limits on sending (10 a send, 40 a day) are enforced
// by jb_share_send in the database, so this cannot be used to mail anyone else or to mail in bulk.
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

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: KEY(), Authorization: "Bearer " + KEY(), "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
  return r.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in first." }, 401);
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: KEY(), Authorization: "Bearer " + token } });
    if (!ur.ok) return json({ error: "Sign in first." }, 401);
    const user = await ur.json();
    const sender = String(user.email || "").toLowerCase();
    if (!user.id || !sender) return json({ error: "Sign in first." }, 401);

    const body = await req.json().catch(() => ({}));
    const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map((x: unknown) => String(x)).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 10);
    if (!ids.length) return json({ sent: 0 });
    const since = encodeURIComponent(new Date(Date.now() - 15 * 60e3).toISOString());
    const rows: any[] = await db("coach_shares?id=in.(" + ids.join(",") + ")&from_user=eq." + user.id + "&email_sent_at=is.null&revoked_at=is.null&created_at=gt." + since + "&select=id,to_email,to_user,kind,title,note,items");
    const teams: any[] = await db("teams?owner=eq." + user.id + "&select=name&limit=1");
    const team = String((teams[0] && teams[0].name) || "").trim();
    const who = team ? team + " (" + sender + ")" : sender;

    let sent = 0;
    for (const s of rows) {
      // Claim it first so a second call can never send the same email twice.
      const claimed: any[] = await db("coach_shares?id=eq." + s.id + "&email_sent_at=is.null", { method: "PATCH", body: JSON.stringify({ email_sent_at: new Date().toISOString() }) });
      if (!claimed.length) continue;
      const n = Number(s.items) || 0;
      const what = s.kind === "calls" ? n + " playbook call" + (n === 1 ? "" : "s") : n + " play card" + (n === 1 ? "" : "s");
      const title = String(s.title || "").trim();
      const note = String(s.note || "").trim();
      const link = SITE + "/?shared=1";
      const has = !!s.to_user;
      const next = has
        ? "Open Juice Box and look under Shared with me. You can add them to your own library or playbook and they are yours to edit and export."
        : "Sign up at juiceboxfootball.cc with this email address (7 days free, no card needed) and they will be waiting under Shared with me. Add them to your own library or playbook and they are yours to edit and export.";
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM, to: [s.to_email], reply_to: sender,
          subject: (team || sender) + " sent you plays on Juice Box",
          text: `${who} sent you ${what} on Juice Box Football${title ? ': "' + title + '"' : ""}.\n\n${note ? "Note from the coach: " + note + "\n\n" : ""}${next}\n\n${link}\n\nReplying to this email goes to ${sender}. If you do not know this coach, you can ignore this message.`,
          html: `<div style="font:15px/1.55 Arial,sans-serif;color:#1a1a1a;max-width:520px">
<p><b>${esc(who)}</b> sent you ${what} on Juice Box Football${title ? ": <b>" + esc(title) + "</b>" : ""}.</p>
${note ? '<p style="border-left:3px solid #8b5cf6;padding:2px 0 2px 12px;color:#444">' + esc(note) + "</p>" : ""}
<p>${esc(next)}</p>
<p><a href="${link}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:bold">Open Juice Box</a></p>
<p style="font-size:12px;color:#777">Replying to this email goes to ${esc(sender)}. If you do not know this coach, you can ignore this message.</p></div>`,
        }),
      });
      if (r.ok) sent++;
      else await db("coach_shares?id=eq." + s.id, { method: "PATCH", body: JSON.stringify({ email_sent_at: null }) }).catch(() => {});
    }
    return json({ sent });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
