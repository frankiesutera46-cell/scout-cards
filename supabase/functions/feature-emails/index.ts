// Juice Box Football: feature emails.
// For now this only sends previews: the owner, signed in, gets all six in his own inbox to see how
// they look in a real mail app. It cannot send to anyone else.
// The email files are read from the repo (emails/*.html) at the branch or commit given as "ref".
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF; the owner's sign-in is checked below.

const REPO = "https://raw.githubusercontent.com/frankiesutera46-cell/scout-cards/";
const FILES = ["1-scout-cards", "2-play-sheets", "3-call-sheets", "4-install-sheets", "5-playbook", "6-scout-packets"];
const FROM = Deno.env.get("WELCOME_FROM") || "Frankie at Juice Box Football <hello@juiceboxfootball.cc>";
const OWNER = "frankiesutera46@gmail.com";
const SITE = "https://juiceboxfootball.cc";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (!body.preview) return json({ error: "Only previews are available." }, 400);
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: key, Authorization: "Bearer " + token } });
    const user = ur.ok ? await ur.json() : null;
    if (!user || String(user.email).toLowerCase() !== OWNER) return json({ error: "Not allowed" }, 403);
    const ref = /^[\w.\-\/]{1,80}$/.test(String(body.ref || "")) ? String(body.ref) : "main";
    const sent: string[] = [], errors: string[] = [];
    for (const f of FILES) {
      const [h, t] = await Promise.all([fetch(REPO + ref + "/emails/" + f + ".html"), fetch(REPO + ref + "/emails/" + f + ".txt")]);
      if (!h.ok) { errors.push(f + ": file not found at " + ref); continue; }
      // Pictures come from the same ref, so a preview works before the site is deployed.
      const fill = (s: string) => s.replaceAll(SITE + "/email/", REPO + ref + "/public/email/").replaceAll("{{UNSUBSCRIBE_URL}}", SITE).replaceAll("{{MAIL_ADDRESS}}", "[mailing address goes here]");
      const html = fill(await h.text()), text = t.ok ? fill(await t.text()) : "";
      const subject = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || f;
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [OWNER], reply_to: OWNER, subject: "[Preview] " + subject.replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&"), html, text }),
      });
      if (r.ok) sent.push(f); else errors.push(f + ": " + (await r.text()).slice(0, 160));
    }
    return json({ preview: true, ref, sent, errors });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
