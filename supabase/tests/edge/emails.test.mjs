import { calls, state, route, reset, load, ok, done } from './harness.mjs';
state.env.RESEND_API_KEY = 're_x';
const run = await load('../../functions/rewards-emails/index.ts');
const go = async () => (await run(new Request('https://fn.test/rewards-emails', { method: 'POST' }))).json();
const rows = [
  { id: 1, email: 'ref@school.org', kind: 'reward_pending', data: { cents: 1500, available_at: '2027-01-11T22:04:49+00:00' } },
  { id: 2, email: 'ref@school.org', kind: 'reward_earned', data: { cents: 1500, count: 3, milestone: true } },
  { id: 3, email: 'ref@school.org', kind: 'reward_reversed', data: { cents: 500 } },
  { id: 4, email: 'amb@camps.com', kind: 'amb_applied', data: { name: 'Coach <b>Rivera</b>' } },
  { id: 5, email: 'amb@camps.com', kind: 'amb_approved', data: { name: 'Coach Rivera', code: 'COACHRIVER42' } },
  { id: 6, email: 'amb@camps.com', kind: 'amb_rejected', data: { name: 'Coach Rivera' } },
  { id: 7, email: 'amb@camps.com', kind: 'payout_sent', data: { cents: 6250, method: 'Venmo', period: '2026-12' } },
  { id: 8, email: 'boss@juice.test', kind: 'admin_new_application', data: { name: 'Coach Rivera', org: 'Rivera QB Camps', audience: 'X 4k' } },
  { id: 9, email: 'x@y.org', kind: 'mystery', data: {} },
  { id: 10, email: 'bounce@y.org', kind: 'reward_pending', data: { cents: 1500 } },
];
reset();
route('/rpc/jb_rw_outbox_next', () => ({ body: rows }));
route('/rpc/jb_rw_outbox_done', () => ({ body: '' }));
route('api.resend.com', (c) => (c.body.to[0] === 'bounce@y.org' ? { status: 500, body: { message: 'down' } } : { body: { id: 'em_1' } }));
const r = await go();
const mails = calls.filter((c) => c.url.includes('api.resend.com'));
const by = (to, i = 0) => mails.filter((m) => m.body.to[0] === to)[i].body;
const doneCalls = calls.filter((c) => c.url.endsWith('/rpc/jb_rw_outbox_done')).map((c) => c.body);
ok(r.sent === 8 && JSON.stringify(r.failed) === '[9,10]', 'eight sent; the unknown kind and the failed send are reported', r);
ok(mails.every((m) => m.auth === 'Bearer re_x' && m.headers['Idempotency-Key'].startsWith('jb-rewards-mail-') && m.body.reply_to && m.body.text && m.body.html), 'every email has a text version, a reply address and an idempotency key');
ok(by('ref@school.org').subject === 'A coach you referred just subscribed' && by('ref@school.org').text.includes('$15 credit is pending until January 11'), 'reward pending: amount and the date it clears', by('ref@school.org').text.slice(0, 160));
ok(by('ref@school.org', 1).subject === 'You earned $15 in Juice Box credit' && by('ref@school.org', 1).text.includes('3 paid referrals'), 'reward earned: amount and the milestone');
ok(by('ref@school.org', 2).text.includes('$5 reward') && by('ref@school.org', 2).text.includes('refunded'), 'reward reversed says why');
ok(!by('amb@camps.com').html.includes('<b>Rivera</b>') && by('amb@camps.com').html.includes('&lt;b&gt;Rivera'), 'names are escaped in the HTML');
ok(by('amb@camps.com', 1).text.includes('COACHRIVER42') && by('amb@camps.com', 1).text.includes('/?ref=COACHRIVER42') && by('amb@camps.com', 1).text.includes('W-9') && by('amb@camps.com', 1).text.includes('commission'), 'approval: code, link, W-9 ask, disclosure reminder');
ok(by('amb@camps.com', 2).text.includes('apply again'), 'rejection is polite and leaves a door open');
ok(by('amb@camps.com', 3).subject.includes('$62.50') && by('amb@camps.com', 3).text.includes('by Venmo for 2026-12'), 'payout sent: amount, method, month');
ok(by('boss@juice.test').subject === 'New ambassador application: Coach Rivera' && by('boss@juice.test').text.includes('X 4k'), 'admin hears about a new application');
ok(mails.every((m) => !/school\.org|camps\.com|y\.org/.test(m.body.text + m.body.html)), 'no email body contains anyone’s address');
ok(mails.every((m) => m.body.html.includes('/rewards-terms/') && /You're getting this because/.test(m.body.text)), 'every email says why it was sent and links the terms');
ok(doneCalls.filter((d) => !d.p_error).length === 8 && doneCalls.some((d) => d.p_id === 9 && d.p_error === 'unknown kind') && !doneCalls.some((d) => d.p_id === 10), 'sent rows are marked; a failed send is left to retry; an unknown kind is parked', doneCalls.length);
reset(); delete state.env.RESEND_API_KEY;
const r2 = await go();
ok(r2.sent === 0 && r2.skipped && calls.length === 0, 'no mail key: does nothing at all', r2);
done();
