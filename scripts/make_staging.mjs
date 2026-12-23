// Turns dist/ (a normal build) into the TEST site. The app code stays identical to live; only the
// built copy changes. Run by `npm run build:staging`. Fails the build rather than ship a test site
// that could reach the live database.
import fs from 'node:fs';
import path from 'node:path';

const LIVE_REF = 'lstjgirrhyweokamvcid';
const LIVE_KEY = /sb_publishable_lsUuOyO87RSJB87zQuQP5w_0NJ0W99v/g;
const root = process.argv[2] || 'dist';
const cfg = JSON.parse(fs.readFileSync('staging.json', 'utf8'));
const stop = (m) => { console.error('STAGING BUILD STOPPED: ' + m); process.exit(1); };

if (!/^https:\/\/[a-z]{20}\.supabase\.co$/.test(cfg.supabaseUrl)) stop('staging.json has no test database address.');
if (cfg.supabaseUrl.includes(LIVE_REF)) stop('staging.json points at the LIVE database.');
if (!/^sb_publishable_/.test(cfg.supabaseKey)) stop('staging.json needs the test database publishable key (never a secret key).');
if (LIVE_KEY.test(cfg.supabaseKey)) stop('staging.json has the LIVE key.');
LIVE_KEY.lastIndex = 0;

const BANNER = `<style>#jbTest{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#f5c518;color:#161614;font:700 12px/1 Arial,sans-serif;letter-spacing:.08em;padding:7px 12px;border-radius:6px;white-space:nowrap}@media print{#jbTest{display:none}}</style>
<script>(function(){function add(){if(document.body&&!document.getElementById('jbTest')){var d=document.createElement('div');d.id='jbTest';d.textContent='TEST SITE: not live';document.body.appendChild(d)}}
document.addEventListener('DOMContentLoaded',add);setInterval(add,1500)})()</script>`;

const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p); else if (/\.(html|js|json|xml|txt|css)$/.test(f.name)) files.push(p);
  }
})(root);

for (const p of files) {
  const was = fs.readFileSync(p, 'utf8');
  let s = was.replaceAll(`https://${LIVE_REF}.supabase.co`, cfg.supabaseUrl).replace(LIVE_KEY, cfg.supabaseKey);
  if (p.endsWith('.js')) s = s.replaceAll("'https://juiceboxfootball.cc?share='", "location.origin+'/?share='");
  if (p.endsWith('.html')) {
    s = s.replace(/window\.JB_POSTHOG_KEY='[^']*'/g, "window.JB_POSTHOG_KEY=''");
    s = s.replace(/<meta name="robots"[^>]*>/g, '');
    s = s.replace(/<head>/i, `<head>\n<meta name="robots" content="noindex,nofollow"/>`);
    s = s.replace(/<title>/i, '<title>TEST: ');
    s = s.replace(/<\/head>/i, BANNER + '\n</head>');
    // design tests: only the test site gets these files
    if (fs.existsSync('staging/look2.css')) s = s.replace(/<\/head>/i, '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&display=swap"><link rel="stylesheet" href="/staging-look2.css">\n<script src="/staging-look2.js"></script>\n</head>');
  }
  if (p.endsWith('manifest.json')) {
    const m = JSON.parse(s); m.name = 'TEST Juice Box'; m.short_name = 'JB TEST'; s = JSON.stringify(m, null, 2);
  }
  if (s !== was) fs.writeFileSync(p, s);
}
for (const f of ['look2.css','look2.js']) if (fs.existsSync('staging/'+f)) fs.copyFileSync('staging/'+f, path.join(root, 'staging-'+f));
fs.writeFileSync(path.join(root, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
fs.rmSync(path.join(root, 'sitemap.xml'), { force: true });

for (const p of files) {
  if (!fs.existsSync(p)) continue;
  const s = fs.readFileSync(p, 'utf8');
  if (s.includes(LIVE_REF) || s.search(LIVE_KEY) >= 0) stop('live database still referenced in ' + p);
  if (/juiceboxfootball\.cc\?share=/.test(s)) stop('live share link still in ' + p);
}
console.log('Test site built against ' + cfg.supabaseUrl);
