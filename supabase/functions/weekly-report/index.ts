// Juice Box Football: the weekly numbers, emailed to Frankie every Monday morning.
// Last 7 days against the 7 before: new trials, how many built a card, paying staffs, trials about to
// end, library sign-ups and support messages. Everything comes from this database, so it runs with
// no computer on. A copy of each report is kept in jb_reports.
// Runs from a Supabase cron job. It will not send twice inside 6 days, so calling it again is harmless.
// The owner can send himself one any time with {"preview": true} (does not count as the weekly one).
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF.

const SITE = Deno.env.get("SITE_URL") || "https://juiceboxfootball.cc";
const FROM = Deno.env.get("WELCOME_FROM") || "Juice Box Football <hello@juiceboxfootball.cc>";
const TO = "frankiesutera46@gmail.com";
const DAY = 864e5;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const KEY = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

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
  if (!r.ok) return "(unknown)";
  return (await r.json()).email || "(unknown)";
}
// Cards a coach has named himself, per owner. The sample card does not count.
async function builtBy(owners: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < owners.length; i += 20) {
    const part = owners.slice(i, i + 20);
    const rows: any[] = await db("cards?user_id=in.(" + part.join(",") + ")&select=user_id,cards_data");
    for (const row of rows) {
      let n = 0;
      for (const g of (row.cards_data?.games || [])) for (const c of (g.cards || [])) {
        const name = String(c?.play || "").trim();
        if (name && !/^sample:/i.test(name)) n++;
      }
      out[row.user_id] = n;
    }
  }
  return out;
}

export async function build(now = new Date()) {
  const t = now.getTime(), inW = (iso: string, a: number, b: number) => { const x = Date.parse(iso); return x >= a && x < b; };
  const w1: [number, number] = [t - 7 * DAY, t], w0: [number, number] = [t - 14 * DAY, t - 7 * DAY];
  const teams: any[] = await db("teams?select=id,owner,status,seats,trial_ends,created_at,billing_interval&limit=5000");
  const real = teams.filter((x) => x.status !== "comped");
  const newNow = real.filter((x) => inW(x.created_at, ...w1)), newPrev = real.filter((x) => inW(x.created_at, ...w0));
  const ending = real.filter((x) => x.status === "trialing" && inW(x.trial_ends, t, t + 7 * DAY));
  const lapsed = real.filter((x) => x.status === "trialing" && inW(x.trial_ends, ...w1));
  const paying = real.filter((x) => x.status === "active" || x.status === "past_due");
  const need = [...new Set([...newNow, ...newPrev, ...ending].map((x) => x.owner))].slice(0, 200);
  const built = need.length ? await builtBy(need) : {};
  const act = (list: any[]) => list.filter((x) => (built[x.owner] || 0) > 0).length;
  const endingRows = [];
  for (const x of ending.slice(0, 25)) endingRows.push({ email: await emailOf(x.owner), ends: x.trial_ends, cards: built[x.owner] || 0 });
  const since = encodeURIComponent(new Date(w0[0]).toISOString());
  const leads: any[] = await db("jb_leads?created_at=gte." + since + "&select=email,school,role,created_at&order=created_at.desc&limit=1000");
  const support: any[] = await db("jb_support?created_at=gte." + since + "&select=email,message,created_at&order=created_at.desc&limit=200");
  const leadsNow = leads.filter((x) => inW(x.created_at, ...w1)), leadsPrev = leads.filter((x) => inW(x.created_at, ...w0));
  const supNow = support.filter((x) => inW(x.created_at, ...w1));
  const last: any[] = await db("jb_reports?select=sent_at,body&order=sent_at.desc&limit=1");
  const prevPaying = last[0]?.body?.paying ?? null;
  const roles: Record<string, number> = {};
  for (const l of leadsNow) roles[l.role || "No role given"] = (roles[l.role || "No role given"] || 0) + 1;
  return {
    from: new Date(w1[0]).toISOString(), to: now.toISOString(),
    trials: newNow.length, trialsPrev: newPrev.length,
    activated: act(newNow), activatedPrev: act(newPrev),
    paying: paying.length, payingSeats: paying.reduce((a, x) => a + (x.seats || 1), 0), payingPrev: prevPaying,
    lapsed: lapsed.length, ending: endingRows, endingMore: Math.max(0, ending.length - endingRows.length),
    leads: leadsNow.length, leadsPrev: leadsPrev.length, leadRoles: roles,
    leadList: leadsNow.slice(0, 15).map((l) => ({ email: l.email, school: l.school || "", role: l.role || "" })),
    support: supNow.length, supportList: supNow.slice(0, 10).map((s) => ({ email: s.email, first: String(s.message).replace(/\s+/g, " ").slice(0, 140) })),
    freeForever: teams.length - real.length,
    lastReport: last[0]?.sent_at || null,
  };
}

function fmt(d: string) { return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Denver" }); }
function render(b: any) {
  const row = (label: string, now: unknown, prev: unknown, note = "") =>
    `<tr><td style="padding:9px 10px;border-bottom:1px solid #eee;font:14px Arial,sans-serif;color:#333">${label}${note ? `<br><span style="font-size:12px;color:#888">${note}</span>` : ""}</td><td style="padding:9px 10px;border-bottom:1px solid #eee;font:700 18px Arial,sans-serif;color:#111;text-align:right">${now}</td><td style="padding:9px 10px;border-bottom:1px solid #eee;font:13px Arial,sans-serif;color:#888;text-align:right">${prev === null || prev === undefined ? "" : "was " + prev}</td></tr>`;
  const todo: string[] = [];
  const cold = b.ending.filter((x: any) => x.cards === 0);
  if (cold.length) todo.push(`${cold.length} trial${cold.length === 1 ? " ends" : "s end"} this week with no card built. A personal note now is the best shot at keeping ${cold.length === 1 ? "it" : "them"}.`);
  const warm = b.ending.filter((x: any) => x.cards > 0);
  if (warm.length) todo.push(`${warm.length} active trial${warm.length === 1 ? " ends" : "s end"} this week. Ask ${warm.length === 1 ? "that coach" : "them"} what would make it a yes.`);
  if (b.support) todo.push(`${b.support} support message${b.support === 1 ? "" : "s"} came in. Check that each got an answer.`);
  if (b.trials === 0 && b.leads === 0) todo.push("No new trials or library sign-ups. Nothing reached coaches this week.");
  if (!todo.length) todo.push("Nothing urgent. Talk to one coach who used it this week.");
  const list = (title: string, items: string[]) => items.length ? `<h3 style="margin:22px 0 8px;font:700 14px Arial,sans-serif;color:#111">${title}</h3><ul style="margin:0;padding-left:18px;font:13px/1.6 Arial,sans-serif;color:#333">${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "";
  const roles = Object.entries(b.leadRoles).map(([k, v]) => `${v} ${esc(k).toLowerCase()}`).join(", ");
  const html = `<!doctype html><html><body style="margin:0;background:#f4f3ef;padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #e3e1dc;border-radius:12px"><tr><td style="padding:26px">
<h1 style="margin:0 0 4px;font:700 21px Arial,sans-serif;color:#111">Juice Box weekly numbers</h1>
<p style="margin:0 0 16px;font:13px Arial,sans-serif;color:#888">${fmt(b.from)} to ${fmt(b.to)}, against the week before</p>
<div style="background:#f3efff;border:1px solid #d9ccff;border-radius:8px;padding:12px 14px;margin:0 0 18px"><b style="font:700 13px Arial,sans-serif;color:#4c2bb0">This week</b><ul style="margin:6px 0 0;padding-left:18px;font:14px/1.5 Arial,sans-serif;color:#222">${todo.map((x) => `<li>${x}</li>`).join("")}</ul></div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${row("New trials", b.trials, b.trialsPrev)}
${row("Of those, built a card", b.activated, b.activatedPrev, "Named at least one card of their own")}
${row("Paying staffs", b.paying, b.payingPrev, b.payingSeats + " seat" + (b.payingSeats === 1 ? "" : "s"))}
${row("Trials that ended without paying", b.lapsed, null)}
${row("Library sign-ups", b.leads, b.leadsPrev, roles)}
${row("Support messages", b.support, null)}
</table>
${list("Trials ending in the next 7 days", b.ending.map((x: any) => `${esc(x.email)}: ends ${fmt(x.ends)}, ${x.cards} card${x.cards === 1 ? "" : "s"} built`).concat(b.endingMore ? [`and ${b.endingMore} more`] : []))}
${list("New library sign-ups", b.leadList.map((l: any) => `${esc(l.email)}${l.role ? ", " + esc(l.role) : ""}${l.school ? ", " + esc(l.school) : ""}`))}
${list("Support messages", b.supportList.map((s: any) => `${esc(s.email)}: ${esc(s.first)}`))}
<p style="margin:22px 0 0;font:12px/1.5 Arial,sans-serif;color:#888">Not counted here: ${b.freeForever} free-forever account${b.freeForever === 1 ? "" : "s"}, and exports or page visits, which live in PostHog. <a href="${SITE}" style="color:#6d3fe0">Open Juice Box</a></p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `Juice Box weekly numbers, ${fmt(b.from)} to ${fmt(b.to)}\n\nThis week:\n${todo.map((x) => "- " + x).join("\n")}\n\nNew trials: ${b.trials} (was ${b.trialsPrev})\nBuilt a card: ${b.activated} (was ${b.activatedPrev})\nPaying staffs: ${b.paying}${b.payingPrev === null ? "" : " (was " + b.payingPrev + ")"}, ${b.payingSeats} seats\nTrials ended without paying: ${b.lapsed}\nLibrary sign-ups: ${b.leads} (was ${b.leadsPrev})\nSupport messages: ${b.support}\n\nTrials ending in the next 7 days:\n${b.ending.map((x: any) => `- ${x.email}: ends ${fmt(x.ends)}, ${x.cards} cards`).join("\n") || "- none"}`;
  return { subject: `Juice Box weekly: ${b.trials} trial${b.trials === 1 ? "" : "s"}, ${b.paying} paying, ${b.leads} library sign-up${b.leads === 1 ? "" : "s"}`, html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    let preview = false;
    if (body && body.preview) {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: KEY(), Authorization: "Bearer " + token } });
      const user = ur.ok ? await ur.json() : null;
      if (!user || String(user.email).toLowerCase() !== TO) return json({ error: "Not allowed" }, 403);
      preview = true;
    }
    const b = await build();
    if (!preview && b.lastReport && Date.now() - Date.parse(b.lastReport) < 6 * DAY) return json({ skipped: "already sent this week", lastReport: b.lastReport });
    const m = render(b);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + Deno.env.get("RESEND_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [TO], subject: (preview ? "[Preview] " : "") + m.subject, html: m.html, text: m.text }),
    });
    if (!r.ok) return json({ error: "Email failed: " + (await r.text()).slice(0, 200) }, 502);
    if (!preview) await db("jb_reports", { method: "POST", body: JSON.stringify({ body: b }) });
    return json({ sent: true, preview, numbers: { trials: b.trials, activated: b.activated, paying: b.paying, leads: b.leads, support: b.support } });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
