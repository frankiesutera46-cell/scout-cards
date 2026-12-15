// Juice Box Football: every email one coach's action sends to another coach, in one place and one look.
//   { kind: "share",    ids: [uuid] }   plays sent to a coach (rows made by jb_share_send)
//   { kind: "request",  user: uuid }    a friend request to a coach who has an account
//   { kind: "invite",   email }         a one-time invite to an address with no account
//   { kind: "accepted", user: uuid }    the caller accepted that coach's friend request
//   { kind: "message",  id: number }    a message to a friend (at most one email an hour per pair)
//   { kind: "staff",    email }         the caller (a head coach) added that email to his staff
//   { kind: "pushkey" }                 the public key a device needs to turn notifications on
// share, request, accepted and message also send a push notification to the other coach's devices
// (supabase/coach_push.sql), each once, whether or not he takes the email.
// Each one only acts on something the signed-in caller did himself in the last 15 minutes that has
// not been emailed yet, and is sent once. A coach with an account can turn each kind off for
// himself (coach_email_prefs); that is checked here. The limits on how much a coach can send are
// enforced in the database, so this cannot be used to mail anyone else or to mail in bulk.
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
const esc = (t: string) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const F = "Arial,Helvetica,sans-serif";

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/rest/v1/" + path, {
    ...init,
    headers: { apikey: KEY(), Authorization: "Bearer " + KEY(), "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error("Database error " + r.status + " " + (await r.text()));
  return r.json();
}
async function emailOf(id: string): Promise<string> {
  const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/admin/users/" + id, { headers: { apikey: KEY(), Authorization: "Bearer " + KEY() } });
  return r.ok ? String((await r.json()).email || "").toLowerCase() : "";
}
// Has this coach turned this kind of email off? No row means everything is on.
async function wants(userId: string | null, kind: "shares" | "requests" | "messages" | "accepted"): Promise<boolean> {
  if (!userId) return true;
  const rows: any[] = await db("coach_email_prefs?user_id=eq." + userId + "&select=" + kind + "&limit=1").catch(() => []);
  return !rows.length || rows[0][kind] !== false;
}
const initials = (n: string) => { const p = n.trim().split(/\s+/).filter(Boolean); return ((p[0] || "?").charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase(); };

type Mail = { label: string; title: string; who: string; whoLine: string; color: string; lead: string; quote?: string; steps?: string; cta: string; link: string; foot: string; preheader: string };
// One look for all of them: dark header with the Juice Box mark, purple rule, who it is from, one button.
function layout(m: Mail): string {
  const color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#3a3a38";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f3ef">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f4f3ef">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3ef"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e3e1dc">
<tr><td style="background:#161614;padding:18px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
  <td style="vertical-align:middle;width:44px"><img src="${SITE}/icon-192.png" width="40" height="40" alt="" style="display:block;border-radius:9px"></td>
  <td style="vertical-align:middle;padding-left:12px;font:700 18px ${F};color:#ffffff;letter-spacing:-.2px">Juice Box Football</td>
  <td style="vertical-align:middle;text-align:right;font:700 11px ${F};color:#b69cfb;letter-spacing:1.5px;text-transform:uppercase">${esc(m.label)}</td></tr></table>
</td></tr>
<tr><td style="background:#161614;padding:4px 28px 26px"><h1 style="margin:0;font:700 26px/1.2 ${F};color:#ffffff;letter-spacing:-.5px">${esc(m.title)}</h1></td></tr>
<tr><td style="border-top:4px solid #8b5cf6;padding:26px 28px 8px">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>
    <td style="vertical-align:middle;width:48px"><div style="width:44px;height:44px;border-radius:22px;background:${color};color:#ffffff;font:700 16px/44px ${F};text-align:center">${esc(initials(m.who))}</div></td>
    <td style="vertical-align:middle;padding-left:12px;font:15px/1.35 ${F};color:#111111"><b>${esc(m.who)}</b>${m.whoLine ? `<br><span style="font-size:13px;color:#777777">${esc(m.whoLine)}</span>` : ""}</td>
  </tr></table>
  <p style="margin:0 0 18px;font:16px/1.55 ${F};color:#333333">${m.lead}</p>
  ${m.quote ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 18px"><tr><td style="border-left:3px solid #8b5cf6;background:#faf9f6;padding:12px 14px;font:15px/1.5 ${F};color:#333333">${esc(m.quote).replace(/\n/g, "<br>")}</td></tr></table>` : ""}
  ${m.steps ? `<p style="margin:0 0 18px;font:15px/1.55 ${F};color:#333333">${m.steps}</p>` : ""}
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 26px"><tr><td style="background:#8b5cf6;border-radius:8px"><a href="${m.link}" style="display:inline-block;padding:14px 28px;font:700 15px ${F};color:#ffffff;text-decoration:none">${esc(m.cta)}</a></td></tr></table>
</td></tr>
<tr><td style="background:#faf9f6;border-top:1px solid #e3e1dc;padding:16px 28px;font:12px/1.5 ${F};color:#888888">${m.foot}</td></tr></table>
</td></tr></table></body></html>`;
}
const strip = (h: string) => h.replace(/<br\s*\/?>/g, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&middot;/g, "-").replace(/&rarr;/g, ">");
function plain(m: Mail): string {
  return `${m.title}\n\nFrom ${m.who}${m.whoLine ? " (" + m.whoLine + ")" : ""}\n\n${strip(m.lead)}\n\n${m.quote ? '"' + m.quote + '"\n\n' : ""}${m.steps ? strip(m.steps) + "\n\n" : ""}${m.cta}: ${m.link}\n\n${strip(m.foot)}`;
}
// These read as mail from the coach, not from a network: his name on the From line (always marked
// as coming through Juice Box, and always from the Juice Box address), and subjects a coach would write.
const ADDR = (/<([^>]+)>/.exec(FROM) || [])[1] || "hello@juiceboxfootball.cc";
function fromLine(who: string): string {
  const n = who.replace(/["<>,;:\\@\r\n\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
  return n ? `"${n} (Juice Box)" <${ADDR}>` : FROM;
}
// What a share is, in words: "3 plays", "2 playbook calls", or the thing from Create ("an install sheet").
const SHEETS: Record<string, [string, string]> = { install: ["an install sheet", "Install sheet"], callsheet: ["a call sheet", "Call sheet"], playsheet: ["a play sheet", "Play sheet"], wristband: ["wristband cards", "Wristband cards"], teaching: ["a Teaching Card", "Teaching Card"] };
function whatIs(s: any): string {
  const n = Number(s.items) || 0;
  if (s.kind === "sheet") return (SHEETS[String(s.tool || "")] || ["a sheet", "sheet"])[0];
  return s.kind === "calls" ? n + " playbook call" + (n === 1 ? "" : "s") : n + " play" + (n === 1 ? "" : "s");
}
const clip = (t: string, n: number) => { const x = t.replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1).trimEnd() + "…" : x; };
async function send(to: string, replyTo: string, subject: string, m: Mail): Promise<boolean> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromLine(m.who), to: [to], reply_to: replyTo, subject: clip(subject, 120), html: layout(m), text: plain(m) }),
  });
  return r.ok;
}
const prefsFoot = (sender: string, phone = "") =>
  `Replying to this email goes to ${esc(sender)}. You can choose which of these emails you get under <a href="${SITE}/?coaches=me" style="color:#6d3fe0">Coaches &rarr; Friends &rarr; My profile</a> in Juice Box.${phone}`;
// One line for a coach with no phone set up yet: how to get these as notifications. Empty once he has.
async function phoneLine(userId: string | null): Promise<string> {
  if (!userId) return "";
  const subs: any[] = await db("push_subs?user_id=eq." + userId + "&select=id&limit=1").catch(() => [{}]);
  return subs.length ? "" : " Want these on your phone? Open juiceboxfootball.cc on your iPhone, add it to your Home Screen, and turn on notifications.";
}
const strangerFoot = (sender: string) =>
  `Replying to this email goes to ${esc(sender)}. If you do not know this coach you can ignore it; Juice Box will not email you again about it.`;

// ---------- Push notifications (supabase/coach_push.sql) ----------
// Sent next to the email for the same thing, to every device the coach turned notifications on for.
// Standard Web Push: the message is encrypted for that one device (RFC 8291) and signed with this
// site's key pair (VAPID, RFC 8292). The key pair is made here the first time it is needed and kept
// in push_keys, which only the service role can read.
const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (t: string) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const utf8 = (t: string) => new TextEncoder().encode(t);
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
// The encrypted body for one device (aes128gcm, one record).
export async function pushEncrypt(p256dh: string, auth: string, text: string): Promise<Uint8Array> {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const mine = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, mine.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(utf8("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(utf8(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, body);
}
// "I am juiceboxfootball.cc", signed, for the push service named in the address.
export async function vapidAuth(endpoint: string, pub: string, priv: JsonWebKey): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:" + ADDR })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(head + "." + claims));
  return "vapid t=" + head + "." + claims + "." + b64u(sig) + ", k=" + pub;
}
async function pushKeys(): Promise<{ pub: string; priv: JsonWebKey }> {
  let rows: any[] = await db("push_keys?id=eq.1&select=pub,priv");
  if (!rows.length) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const pub = b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    await db("push_keys", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ id: 1, pub, priv }) }).catch(() => {});
    rows = await db("push_keys?id=eq.1&select=pub,priv");
  }
  if (!rows.length) throw new Error("no push key");
  return rows[0];
}
// One notification to every device of one coach. Never throws: a notification must not stop an email.
async function push(userId: string | null, n: { title: string; body: string; url: string; tag: string }): Promise<number> {
  try {
    if (!userId) return 0;
    const subs: any[] = await db("push_subs?user_id=eq." + userId + "&select=id,endpoint,p256dh,auth,fails&order=seen_at.desc&limit=8");
    if (!subs.length) return 0;
    const keys = await pushKeys();
    const text = JSON.stringify({ title: clip(n.title, 80), body: clip(n.body, 180), url: n.url, tag: n.tag });
    let ok = 0;
    for (const s of subs) {
      try {
        if (!PUSH_HOST.test(String(s.endpoint))) continue;
        const r = await fetch(s.endpoint, {
          method: "POST",
          headers: { Authorization: await vapidAuth(s.endpoint, keys.pub, keys.priv), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
          body: await pushEncrypt(s.p256dh, s.auth, text),
        });
        if (r.status >= 200 && r.status < 300) ok++;
        else if (r.status === 404 || r.status === 410 || (Number(s.fails) || 0) >= 5) await db("push_subs?id=eq." + s.id, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
        else await db("push_subs?id=eq." + s.id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ fails: (Number(s.fails) || 0) + 1 }) }).catch(() => {});
      } catch (_) { /* next device */ }
    }
    return ok;
  } catch (_) { return 0; }
}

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
    const kind = String(body.kind || "");
    const now = () => new Date().toISOString();
    const since = encodeURIComponent(new Date(Date.now() - 15 * 60e3).toISOString());

    // Who the email is from: profile if he has one, otherwise team name and email.
    const [profs, teams]: any[][] = await Promise.all([
      db("coach_profiles?user_id=eq." + me.id + "&select=name,school,role,color&limit=1").catch(() => []),
      db("teams?owner=eq." + me.id + "&select=name&limit=1").catch(() => []),
    ]);
    const p = profs[0] || {};
    const team = String((teams[0] && teams[0].name) || "").trim();
    const who = String(p.name || "").trim() || team || myEmail;
    const whoLine = [String(p.role || "").trim(), String(p.school || "").trim() || (p.name ? team : "")].filter(Boolean).join(" · ") || (who === myEmail ? "" : myEmail);
    const color = String(p.color || "");
    const base = { who, whoLine, color };
    const school = String(p.school || "").trim() || team;
    const whoAt = who + (school && who !== school ? " at " + school : "");

    // The public half of the notification key, for a device that is turning notifications on.
    if (kind === "pushkey") return json({ key: (await pushKeys()).pub });

    if (kind === "share") {
      // Notifications first, each claimed once, so nothing below can hold them up.
      try {
        const pids: string[] = (Array.isArray(body.ids) ? body.ids : []).map((x: unknown) => String(x)).filter((x: string) => UUID.test(x)).slice(0, 10);
        if (pids.length) {
          const got: any[] = await db("coach_shares?id=in.(" + pids.join(",") + ")&from_user=eq." + me.id + "&push_sent_at=is.null&to_user=not.is.null&revoked_at=is.null&removed_at=is.null&created_at=gt." + since + "&select=id,to_user,kind,title,note,items,tool:payload->>tool", { method: "PATCH", body: JSON.stringify({ push_sent_at: now() }) });
          for (const s of got) {
            const what = whatIs(s), title = String(s.title || "").trim();
            await push(s.to_user, { title: who + " sent you " + what, body: title || String(s.note || "").trim() || "Open Juice Box to see them.", url: SITE + "/?shared=1", tag: "share-" + s.id });
          }
        }
      } catch (_) { /* the email below still goes */ }
      const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map((x: unknown) => String(x)).filter((x: string) => UUID.test(x)).slice(0, 10);
      if (!ids.length) return json({ sent: 0, off: 0 });
      const rows: any[] = await db("coach_shares?id=in.(" + ids.join(",") + ")&from_user=eq." + me.id + "&email_sent_at=is.null&revoked_at=is.null&removed_at=is.null&created_at=gt." + since + "&select=id,to_email,to_user,kind,title,note,items,tool:payload->>tool");
      let sent = 0, off = 0;
      for (const s of rows) {
        const claimed: any[] = await db("coach_shares?id=eq." + s.id + "&email_sent_at=is.null", { method: "PATCH", body: JSON.stringify({ email_sent_at: now() }) });
        if (!claimed.length) continue;
        if (!(await wants(s.to_user, "shares"))) { off++; continue; }
        const title = String(s.title || "").trim(), has = !!s.to_user, what = whatIs(s);
        const sheet = s.kind === "sheet", tool = String(s.tool || ""), mine = sheet ? (SHEETS[tool] || ["", "sheet"])[1] : "";
        const ok = await send(s.to_email, myEmail, (title ? title + ": " : "") + what + " from " + who, {
          ...base, label: sheet ? "For you" : "Plays for you", title: title ? title : (sheet ? "Something for you" : "Plays for you"), preheader: String(s.note || "").trim() || what + " from " + whoAt + ".",
          lead: sheet ? `sent you <b>${what}</b>${title ? ": <b>" + esc(title) + "</b>" : ""}.` : `sent you <b>${what}</b>${title ? " in <b>" + esc(title) + "</b>" : ""}.`, quote: String(s.note || "").trim() || undefined,
          steps: sheet
            ? (tool === "teaching"
              ? (has ? "It is under <b>Shared with me</b> in your Juice Box. Save it to your phone, iPad or computer from there." : "Sign up with this email address (7 days free, no card needed) and it will be waiting under <b>Shared with me</b>, ready to save.")
              : (has ? `It is under <b>Shared with me</b> in your Juice Box. Open it in your own ${mine} to change it or print it.` : `Sign up with this email address (7 days free, no card needed) and it will be waiting under <b>Shared with me</b>. Open it in your own ${mine} to change it or print it.`))
            : has ? "They are under <b>Shared with me</b> in your Juice Box. Add them to your own library or playbook and they are yours to edit and export."
            : "Sign up with this email address (7 days free, no card needed) and they will be waiting under <b>Shared with me</b>. Add them to your own library or playbook and they are yours to edit and export.",
          cta: has ? (sheet ? "Open it in Juice Box" : "Open the plays") : "See Juice Box", link: has ? SITE + "/?shared=1" : SITE + "/?ref=shared-plays",
          foot: has ? prefsFoot(myEmail, await phoneLine(s.to_user)) : strangerFoot(myEmail),
        });
        if (ok) sent++; else await db("coach_shares?id=eq." + s.id, { method: "PATCH", body: JSON.stringify({ email_sent_at: null }) }).catch(() => {});
      }
      return json({ sent, off });
    }

    if (kind === "request" || kind === "accepted") {
      const other = String(body.user || "");
      if (!UUID.test(other) || other === me.id) return json({ sent: 0 });
      const a = me.id < other ? me.id : other, b = me.id < other ? other : me.id;
      const col = kind === "request" ? "notify_sent_at" : "accept_notified_at";
      const pfilter = kind === "request"
        ? "&status=eq.pending&requested_by=eq." + me.id + "&created_at=gt." + since
        : "&status=eq.accepted&requested_by=eq." + other + "&accepted_at=gt." + since;
      try {
        const pcol = kind === "request" ? "push_req_at" : "push_acc_at";
        const got: any[] = await db("coach_links?a=eq." + a + "&b=eq." + b + pfilter + "&" + pcol + "=is.null", { method: "PATCH", body: JSON.stringify({ [pcol]: now() }) });
        if (got.length) await push(other, kind === "request"
          ? { title: whoAt + " wants to trade plays", body: "Say yes and you can send each other plays and notes.", url: SITE + "/?coaches=1", tag: "req-" + me.id }
          : { title: who + " said yes", body: "You can trade plays and message each other now.", url: SITE + "/?coaches=1", tag: "acc-" + me.id });
      } catch (_) { /* the email below still goes */ }
      const filter = kind === "request"
        ? "&status=eq.pending&requested_by=eq." + me.id + "&created_at=gt." + since
        : "&status=eq.accepted&requested_by=eq." + other + "&accepted_at=gt." + since;
      const claimed: any[] = await db("coach_links?a=eq." + a + "&b=eq." + b + filter + "&" + col + "=is.null", { method: "PATCH", body: JSON.stringify({ [col]: now() }) });
      if (!claimed.length) return json({ sent: 0 });
      if (kind === "request" && !String(p.name || "").trim()) return json({ sent: 0 });
      if (!(await wants(other, kind === "request" ? "requests" : "accepted"))) return json({ sent: 0, off: 1 });
      const to = await emailOf(other);
      const phone = await phoneLine(other);
      if (!to) return json({ sent: 0 });
      const ok = kind === "request"
        ? await send(to, myEmail, whoAt + " wants to trade plays with you", {
          ...base, label: "Coaches", title: "A coach wants to trade plays", preheader: "Say yes and you can send each other plays and notes.",
          lead: "wants to add you to his coaches in Juice Box, so the two of you can trade plays and notes.", steps: "Say yes or no under <b>Coaches &rarr; Friends</b>. If you do not know him, you can block him from the same screen.",
          cta: "Answer him", link: SITE + "/?coaches=1", foot: prefsFoot(myEmail, phone),
        })
        : await send(to, myEmail, who + " said yes: you can trade plays now", {
          ...base, label: "Coaches", title: "You can trade plays now", preheader: who + " added you back.",
          lead: "said yes. You are on each other&#39;s coaches list.", steps: "He now shows by name when you send plays, and you can write to each other under <b>Coaches &rarr; Messages</b>.",
          cta: "Open Juice Box", link: SITE + "/?coaches=1", foot: prefsFoot(myEmail, phone),
        });
      if (!ok) await db("coach_links?a=eq." + a + "&b=eq." + b, { method: "PATCH", body: JSON.stringify({ [col]: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }

    if (kind === "invite") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!EMAIL.test(email) || email === myEmail || !String(p.name || "").trim()) return json({ sent: 0 });
      const claimed: any[] = await db("coach_invites?from_user=eq." + me.id + "&to_email=eq." + encodeURIComponent(email) + "&email_sent_at=is.null&claimed_at=is.null&created_at=gt." + since, { method: "PATCH", body: JSON.stringify({ email_sent_at: now() }) });
      if (!claimed.length) return json({ sent: 0 });
      const ok = await send(email, myEmail, whoAt + " wants to trade plays with you", {
        ...base, label: "From a coach", title: "A coach wants to trade plays", preheader: "He draws his scout cards and play sheets in Juice Box Football.",
        lead: "wants to trade plays with you. He draws his scout cards and play sheets in Juice Box Football, where coaches send plays to each other.",
        steps: "Sign up with this email address (7 days free, no card needed) and his request will be waiting for you.",
        cta: "See Juice Box", link: SITE + "/?ref=coach-invite",
        foot: `Replying to this email goes to ${esc(myEmail)}. This is a one-time invitation from that coach; you will not get another from Juice Box unless you sign up.`,
      });
      if (!ok) await db("coach_invites?id=eq." + claimed[0].id, { method: "PATCH", body: JSON.stringify({ email_sent_at: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }

    if (kind === "message") {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) return json({ sent: 0 });
      try {
        const got: any[] = await db("coach_messages?id=eq." + id + "&from_user=eq." + me.id + "&pushed_at=is.null&read_at=is.null&created_at=gt." + since, { method: "PATCH", body: JSON.stringify({ pushed_at: now() }) });
        if (got.length) await push(got[0].to_user, { title: who, body: String(got[0].body || ""), url: SITE + "/?messages=1", tag: "msg-" + me.id });
      } catch (_) { /* the email below still goes */ }
      const rows: any[] = await db("coach_messages?id=eq." + id + "&from_user=eq." + me.id + "&emailed_at=is.null&read_at=is.null&created_at=gt." + since + "&select=id,to_user,body");
      const msg = rows[0];
      if (!msg) return json({ sent: 0 });
      // One email an hour per pair: later messages in that hour wait for him in the app.
      const hour = encodeURIComponent(new Date(Date.now() - 60 * 60e3).toISOString());
      const recent: any[] = await db("coach_messages?from_user=eq." + me.id + "&to_user=eq." + msg.to_user + "&emailed_at=gt." + hour + "&select=id&limit=1");
      if (recent.length) return json({ sent: 0, quiet: 1 });
      if (!(await wants(msg.to_user, "messages"))) return json({ sent: 0, off: 1 });
      const claimed: any[] = await db("coach_messages?id=eq." + id + "&emailed_at=is.null", { method: "PATCH", body: JSON.stringify({ emailed_at: now() }) });
      if (!claimed.length) return json({ sent: 0 });
      const to = await emailOf(msg.to_user);
      if (!to) return json({ sent: 0 });
      const text = String(msg.body || ""), cut = text.length > 400 ? text.slice(0, 400).trimEnd() + "…" : text;
      const ok = await send(to, myEmail, who + ": " + clip(text, 70), {
        ...base, label: "Note", title: "Note from " + who, preheader: cut.replace(/\s+/g, " ").slice(0, 110),
        lead: "wrote:", quote: cut, steps: "Write back under <b>Coaches &rarr; Messages</b>. If he writes more in the next hour it will be waiting there; you will not get an email for each one.",
        cta: "Reply in Juice Box", link: SITE + "/?messages=1", foot: prefsFoot(myEmail, await phoneLine(msg.to_user)),
      });
      if (!ok) await db("coach_messages?id=eq." + id, { method: "PATCH", body: JSON.stringify({ emailed_at: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }

    if (kind === "staff") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!EMAIL.test(email) || email === myEmail) return json({ sent: 0 });
      const own: any[] = await db("teams?owner=eq." + me.id + "&select=id,name&limit=1");
      if (!own.length) return json({ sent: 0 });
      const claimed: any[] = await db("team_members?team_id=eq." + own[0].id + "&email=eq." + encodeURIComponent(email) + "&invite_emailed_at=is.null&invited_at=gt." + since, { method: "PATCH", body: JSON.stringify({ invite_emailed_at: now() }) });
      if (!claimed.length) return json({ sent: 0 });
      const joined = !!claimed[0].user_id, tn = String(own[0].name || "").trim();
      const ok = await send(email, myEmail, who + " added you to " + (tn ? "the " + tn + " staff" : "his staff"), {
        ...base, label: "Staff", title: tn ? "You are on the " + tn + " staff" : "You were added to a staff", preheader: who + " added you to his staff on Juice Box Football.",
        lead: `added you to ${tn ? "the <b>" + esc(tn) + "</b> staff" : "his staff"} on Juice Box Football. Your seat is covered by his plan.`,
        steps: joined ? "Open Juice Box and you are on the staff. If he shared his plays with you, they are under <b>Library &rarr; Team plays</b>."
          : "Sign in at juiceboxfootball.cc with this email address and you are on the staff: no trial and no card. You keep your own cards and playbook.",
        cta: joined ? "Open Juice Box" : "Sign in to Juice Box", link: SITE + "/?ref=staff-invite",
        foot: `Replying to this email goes to ${esc(myEmail)}. If you do not know this coach you can ignore it.`,
      });
      if (!ok) await db("team_members?team_id=eq." + own[0].id + "&email=eq." + encodeURIComponent(email), { method: "PATCH", body: JSON.stringify({ invite_emailed_at: null }) }).catch(() => {});
      return json({ sent: ok ? 1 : 0 });
    }
    return json({ sent: 0 });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
