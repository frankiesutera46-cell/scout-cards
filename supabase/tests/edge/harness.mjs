import crypto from 'node:crypto';
export const calls = [];
export const state = { env: { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'srv', STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_TEST_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_live', STRIPE_TEST_WEBHOOK_SECRET: 'whsec_test' }, routes: [] };
let handler = null;
globalThis.Deno = { env: { get: (k) => state.env[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const method = init.method || 'GET';
  const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : (typeof init.body === 'string' ? JSON.parse(init.body) : null);
  const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || '';
  const call = { url, method, body, auth, headers: init.headers || {} }; calls.push(call);
  for (const [test, fn] of state.routes) if (test(call)) { const r = fn(call); return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), { status: r.status || 200 }); }
  return new Response(JSON.stringify({ error: { message: 'unmocked ' + method + ' ' + url } }), { status: 599 });
};
export const route = (test, fn) => state.routes.unshift([typeof test === 'string' ? (c) => c.url.includes(test) : test, fn]);
export const reset = () => { calls.length = 0; state.routes.length = 0; };
export const load = async (file) => { await import(file); return (req) => handler(req); };
export const sign = (raw, secret) => { const t = Math.floor(Date.now() / 1000); return 't=' + t + ',v1=' + crypto.createHmac('sha256', secret).update(t + '.' + raw).digest('hex'); };
let fails = 0;
export const ok = (cond, what, detail) => { console.log((cond ? 'PASS ' : 'FAIL ') + what + (cond || detail === undefined ? '' : ' -> ' + JSON.stringify(detail))); if (!cond) fails++; };
export const done = () => { console.log(fails ? 'FAILS ' + fails : 'ALL PASSED'); };
export const stripeCalls = () => calls.filter((c) => c.url.includes('api.stripe.com'));
