// Juice Box Football: the in-app "Send a message" box.
// Saves the message to jb_support (the running list of what coaches ask) and emails it to Frankie,
// with Reply-To set to the coach so a reply goes straight back. It only ever emails Frankie, so it
// cannot be used to send mail to anyone else. Capped at 30 messages an hour across the whole site.
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF; a signed-in coach's email is read from his sign-in.

const FROM = Deno.env.get("WELCOME_FROM") || "Juice Box Football <hello@juiceboxfootball.cc>";
const TO = "frankiesutera46@gmail.com";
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
    const body = await req.json().catch(() => ({}));
    const message = String(body.message || "").trim().slice(0, 4000);
    if (message.length < 5) return json({ error: "Write a few words about what you need." }, 400);
    // Who is asking: the signed-in coach if there is one, otherwise the address he typed.
    let email = "", userId: string | null = null;
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (token) {
      const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: KEY(), Authorization: "Bearer " + token } });
      if (ur.ok) { const u = await ur.json(); email = String(u.email || "").toLowerCase(); userId = u.id || null; }
    }
    if (!email) email = String(body.email || "").trim().toLowerCase().slice(0, 254);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return json({ error: "Add an email address so I can write back." }, 400);
    const hourAgo = encodeURIComponent(new Date(Date.now() - 36e5).toISOString());
    const recent: any[] = await db("jb_support?created_at=gt." + hourAgo + "&select=id&limit=31");
    if (recent.length > 30) return json({ error: "Too many messages right now. Email hello@juiceboxfootball.cc instead." }, 429);
    const page = String(body.page || "").slice(0, 120);
    await db("jb_support", { method: "POST", body: JSON.stringify({ email, user_id: userId, message, page }) });
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM, to: [TO], reply_to: email,
        subject: "Juice Box support: " + message.replace(/\s+/g, " ").slice(0, 60),
        text: `From: ${email}${userId ? " (signed in)" : " (not signed in)"}\nWhere: ${page || "unknown"}\n\n${message}\n\nReply to this email to answer the coach.`,
        html: `<p style="font:13px Arial,sans-serif;color:#666">From <b>${esc(email)}</b>${userId ? " (signed in)" : " (not signed in)"} &middot; ${esc(page || "unknown")}</p><p style="font:15px/1.55 Arial,sans-serif;color:#111;white-space:pre-wrap">${esc(message)}</p><p style="font:13px Arial,sans-serif;color:#666">Reply to this email to answer the coach.</p>`,
      }),
    });
    // The message is saved either way; say so honestly if the email to Frankie failed.
    return json({ saved: true, emailed: r.ok });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
