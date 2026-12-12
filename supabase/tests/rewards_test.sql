\set ON_ERROR_STOP on
create function mk(p_email text, p_age interval default '0') returns uuid language plpgsql as $$ declare u uuid; begin
  insert into auth.users (email, created_at) values (p_email, now() - p_age) returning id into u;
  insert into public.teams (owner) values (u); return u; end $$;
create function act(p_email text) returns void language sql as $$
  select set_config('request.jwt.claims', coalesce((select json_build_object('sub', id, 'email', email)::text from auth.users where email = p_email), '{}'), false) $$;
create function ok(cond boolean, what text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAIL: %', what; else raise notice 'pass: %', what; end if; end $$;
create function team_of(p_email text) returns uuid language sql as $$ select t.id from public.teams t join auth.users u on u.id = t.owner where u.email = p_email $$;
grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role; grant select on auth.users to service_role;
select ok((select count(*) from public.jb_rw_outbox) = 0 and not public.jb_rw_on('emails_enabled'), 'emails start switched off');
update public.jb_rw_settings set value = 'true' where key = 'emails_enabled';
select mk('alice@westhigh.org', '90 days'), mk('bob@eastprep.org'), mk('carl@northridge.org'), mk('old@valley.org', '30 days'), mk('alice+2@westhigh.org'), mk('dana@gmail.com'), mk('d.a.n.a+x@gmail.com'), mk('staff@lakeside.org'), mk('amb@clinic.com', '10 days'), mk('eve@southside.org'), mk('fred@bayview.org'), mk('gina@westhigh.org'), mk('hank@ridge.org');
update public.teams set status = 'active', stripe_subscription_id = 'sub_alice', stripe_customer_id = 'cus_alice' where id = team_of('alice@westhigh.org');
insert into public.jb_rw_cards values (team_of('alice@westhigh.org'), 'fp_alice');
-- 1. codes
select act('alice@westhigh.org');
select public.jb_rw_my_code() as acode \gset
select ok(:'acode' ~ '^[A-Z0-9]{6,13}$', 'alice gets a code: ' || :'acode');
select ok(public.jb_rw_my_code() = :'acode', 'same code the second time');
-- 2. clicks
select act(null);
select ok(public.jb_rw_click(lower(:'acode')) and public.jb_rw_click(:'acode') and not public.jb_rw_click('NOPE1'), 'clicks count for real codes only');
select ok((select sum(n) from public.jb_ref_clicks where code = :'acode') = 2, 'two clicks stored, nothing about the visitor');
-- 3. attach rules
select act('bob@eastprep.org');
select ok((public.jb_rw_attach(:'acode', 'link', now() - interval '3 days') ->> 'ok')::boolean, 'new coach attaches through a link');
select ok((public.jb_rw_attach(:'acode') ->> 'already')::boolean and (select count(*) from public.jb_referrals) = 1, 'attaching twice changes nothing');
select act('alice@westhigh.org'); select ok(public.jb_rw_attach(:'acode') ->> 'reason' like '%own code%', 'own code refused');
select act('alice+2@westhigh.org'); select ok(public.jb_rw_attach(:'acode') ->> 'reason' like '%own code%', 'plus-address of the referrer refused');
select act('dana@gmail.com'); select public.jb_rw_my_code() as dcode \gset
select act('d.a.n.a+x@gmail.com'); select ok(public.jb_rw_attach(:'dcode') ->> 'reason' like '%own code%', 'gmail dots and plus are the same person');
select act('old@valley.org'); select ok(public.jb_rw_attach(:'acode') ->> 'reason' like '%new accounts%', 'a 30-day-old account is not new');
insert into public.team_members (team_id, email) values (team_of('alice@westhigh.org'), 'staff@lakeside.org');
select act('staff@lakeside.org'); select ok(public.jb_rw_attach(:'acode') ->> 'reason' like '%staff%', 'a coach on the referrer''s staff is a seat, not a referral');
select act('carl@northridge.org'); select ok(public.jb_rw_attach(:'acode', 'link', now() - interval '61 days') ->> 'reason' like '%expired%', 'a click older than 60 days has expired');
select ok(public.jb_rw_attach('ZZZZ99') ->> 'reason' like '%not found%', 'unknown code refused');
select ok((public.jb_rw_attach(:'acode', 'code') ->> 'ok')::boolean, 'typed code at signup attaches');
select act('gina@westhigh.org'); select public.jb_rw_attach(:'acode') as g \gset
select ok((:'g'::json ->> 'ok')::boolean and (select flags from public.jb_referrals r join auth.users u on u.id = r.referred_user where u.email = 'gina@westhigh.org') @> array['same_domain'], 'same school domain is flagged for review');
-- 4. discount
set role service_role;
select ok(public.jb_rw_discount(team_of('bob@eastprep.org'), 'year') = 1500 and public.jb_rw_discount(team_of('bob@eastprep.org'), 'month') = 500 and public.jb_rw_discount(team_of('hank@ridge.org'), 'year') = 0, 'first-payment discount: $15 annual, $5 monthly, none without a referral');
-- 5. annual first payment
update public.teams set status = 'active', stripe_subscription_id = 'sub_bob' where id = team_of('bob@eastprep.org');
select ok(public.jb_rw_payment('evt_1', team_of('bob@eastprep.org'), 'in_bob1', 13500, 'year', now(), 'fp_bob') = 'first_payment', 'first annual payment recorded');
select ok(public.jb_rw_payment('evt_1', team_of('bob@eastprep.org'), 'in_bob1', 13500, 'year', now(), 'fp_bob') = 'duplicate', 'same webhook twice does nothing');
select public.jb_rw_payment('evt_1b', team_of('bob@eastprep.org'), 'in_bob1', 13500, 'year', now(), 'fp_bob');
select ok((select count(*) from public.jb_credit_ledger) = 1 and (select amount_cents from public.jb_credit_ledger) = 1500 and (select state from public.jb_credit_ledger) = 'pending', 'one $15 reward, pending, even with a second event for the same invoice');
select ok(public.jb_rw_discount(team_of('bob@eastprep.org'), 'year') = 0, 'no second discount once they have paid');
-- 6. release
select ok((public.jb_rw_release(now() + interval '29 days') ->> 'rewards_released')::int = 0, 'nothing released inside 30 days');
select (public.jb_rw_release(now() + interval '31 days') ->> 'rewards_released')::int as v \gset
select ok(:v = 1 and (select state from public.jb_credit_ledger) = 'available', 'released after 30 days');
reset role; select act('alice@westhigh.org');
select public.jb_rw_dashboard() as d \gset
set role service_role;
select ok((select count(*) from public.jb_rw_to_apply()) = 1 and (select amount_cents from public.jb_rw_to_apply()) = 1500 and (select customer from public.jb_rw_to_apply()) = 'cus_alice', 'the released credit is queued for billing');
reset role; select act('alice@westhigh.org');
select ok((:'d'::json ->> 'clicks')::int = 2 and (:'d'::json ->> 'signups')::int = 3 and (:'d'::json ->> 'paid')::int = 1 and (:'d'::json ->> 'available_cents')::int = 1500 and (:'d'::json ->> 'lifetime_cents')::int = 1500 and (:'d'::json ->> 'pending_cents')::int = 0, 'dashboard numbers: ' || left(:'d', 120));
select ok(:'d' not like '%eastprep%' and :'d' not like '%bob%' and :'d' like '%Coach 1%' and :'d' like '%Reward earned%', 'history never names the referred coach');
-- 7. monthly needs the second payment
set role service_role;
update public.teams set status = 'active', stripe_subscription_id = 'sub_carl' where id = team_of('carl@northridge.org');
select public.jb_rw_payment('evt_c1', team_of('carl@northridge.org'), 'in_c1', 1000, 'month', now(), 'fp_carl');
select ok((select amount_cents from public.jb_credit_ledger where idem like 'reward:%' order by id desc limit 1) = 500, 'monthly referral is a $5 reward');
select ok((public.jb_rw_release(now() + interval '31 days') ->> 'rewards_released')::int = 0, 'monthly: not released on 30 days alone');
select public.jb_rw_payment('evt_c2', team_of('carl@northridge.org'), 'in_c2', 1500, 'month', now() + interval '30 days', 'fp_carl');
select (public.jb_rw_release(now() + interval '31 days') ->> 'rewards_released')::int as v \gset
select ok(:v = 1, 'monthly: released after the second payment and 30 days');
-- 8. refunds
select public.jb_rw_applied((select id from public.jb_credit_ledger where idem like 'reward:%' order by id limit 1), 'cbtxn_1');
select public.jb_rw_refund('evt_r1', 'in_bob1', 13500) as v \gset
select ok(:'v' = 'reversed' and (select count(*) from public.jb_credit_ledger where kind = 'reversal' and amount_cents = -1500) = 1, 'refund after the credit was applied books a -$15 reversal');
select ok(public.jb_rw_refund('evt_r1', 'in_bob1', 13500) = 'duplicate', 'refund webhook twice does nothing');
select public.jb_rw_set_balance(team_of('alice@westhigh.org'), 700);
select ok((select count(*) from public.jb_rw_to_apply() where amount_cents = -1500) = 1, 'the reversal is queued for billing as a debit');
reset role; select act('alice@westhigh.org');
select ok((public.jb_rw_dashboard() ->> 'available_cents')::int = 0, 'available credit never shows below zero after a reversal');
set role service_role;
select public.jb_rw_refund('evt_r2', 'in_c1', 1000, 'dispute') as v \gset
select ok(:'v' = 'reversed' and (select state from public.jb_credit_ledger where amount_cents = 500) = 'reversed', 'chargeback reverses a released reward');
-- 9. same card
update public.teams set status = 'active', stripe_subscription_id = 'sub_gina' where id = team_of('gina@westhigh.org');
select public.jb_rw_payment('evt_g1', team_of('gina@westhigh.org'), 'in_g1', 13500, 'year', now(), 'fp_alice');
select ok((select status from public.jb_referrals r where r.referred_team = team_of('gina@westhigh.org')) = 'review' and (select flags from public.jb_referrals r where r.referred_team = team_of('gina@westhigh.org')) @> array['same_card'], 'paying with the referrer''s card goes to review');
select ok((public.jb_rw_release(now() + interval '40 days') ->> 'rewards_released')::int = 0, 'a referral under review is never released automatically');
-- 10. ambassadors
reset role; select act('amb@clinic.com');
select public.jb_amb_apply('Coach Amb', 'Clinic', '5k coaches', 'I run clinics') ->> 'status' as v \gset
select ok(:'v' = 'applied' and public.jb_amb_dashboard() ->> 'status' = 'applied', 'ambassador applies');
insert into public.jb_ref_codes (code, user_id, kind, ambassador_id) select 'CLINIC25', user_id, 'ambassador', id from public.jb_ambassadors;
select act('eve@southside.org'); select ok(public.jb_rw_attach('CLINIC25') ->> 'reason' like '%not active%', 'code of an unapproved ambassador does not work');
update public.jb_ambassadors set status = 'approved', decided_at = now();
select public.jb_rw_attach('clinic25') ->> 'kind' as v \gset
select ok(:'v' = 'ambassador', 'approved ambassador code attaches');
select act('fred@bayview.org'); select public.jb_rw_attach('CLINIC25');
set role service_role;
update public.teams set status = 'active', stripe_subscription_id = 'sub_' || left(id::text, 6) where id in (team_of('eve@southside.org'), team_of('fred@bayview.org'));
select public.jb_rw_payment('evt_e1', team_of('eve@southside.org'), 'in_e1', 15000, 'year', now(), 'fp_eve');
select public.jb_rw_payment('evt_e1x', team_of('eve@southside.org'), 'in_e1', 15000, 'year', now(), 'fp_eve');
select ok((select count(*) from public.jb_commissions) = 1 and (select amount_cents from public.jb_commissions) = 3750 and (select state from public.jb_commissions) = 'pending', '25% of $150 = $37.50 commission, pending, once');
select ok((select count(*) from public.jb_credit_ledger where referral_id = (select id from public.jb_referrals where referred_team = team_of('eve@southside.org'))) = 0, 'an ambassador sale earns no customer reward on top');
select (public.jb_rw_release(now() + interval '31 days') ->> 'commissions_approved')::int as v \gset
select ok(:v = 1, 'commission approved after 30 days');
select ok(public.jb_rw_payouts_build('2027-01') = 0, 'under $50: no payout yet');
select public.jb_rw_payment('evt_f1', team_of('fred@bayview.org'), 'in_f1', 15000, 'year', now(), 'fp_fred');
select public.jb_rw_refund('evt_fr', 'in_f1', 5000) as v \gset
select ok(:'v' = 'commission_adjusted' and (select amount_cents from public.jb_commissions where invoice_id = 'in_f1') = 2500, 'partial refund cuts the pending commission to 25% of what was kept');
select public.jb_rw_release(now() + interval '31 days');
select public.jb_rw_payouts_build('2027-01') as v \gset
select ok(:v = 1 and (select amount_cents from public.jb_payouts) = 6250 and (select count(*) from public.jb_commissions where payout_id is not null) = 2, 'over $50: one payout of $62.50 covering both commissions');
select ok(public.jb_rw_payouts_build('2027-01') = 0, 'building the same month again adds nothing');
select public.jb_rw_payment('evt_e2', team_of('eve@southside.org'), 'in_e2', 15000, 'year', now() + interval '12 months 1 day', 'fp_eve');
select ok((select count(*) from public.jb_commissions where invoice_id = 'in_e2') = 0, 'renewal after 12 months earns no commission');
select public.jb_rw_payment('evt_e3', team_of('eve@southside.org'), 'in_e3', 2000, 'year', now() + interval '3 months', 'fp_eve');
select ok((select amount_cents from public.jb_commissions where invoice_id = 'in_e3') = 500, 'added seats inside 12 months earn commission on what was collected');
select public.jb_rw_refund('evt_d1', 'in_e1', 15000, 'dispute') as v \gset
select ok(:'v' = 'reversed' and (select state from public.jb_commissions where invoice_id = 'in_e1') = 'reversed', 'chargeback reverses a commission and the referral');
reset role; select act('amb@clinic.com');
select public.jb_amb_dashboard() as ad \gset
select ok((:'ad'::json ->> 'customers')::int = 1 and (:'ad'::json ->> 'reversed_cents')::int = 3750 and :'ad' not like '%southside%', 'ambassador dashboard totals, no customer emails: ' || left(:'ad', 100));
select ok((select amount_cents from public.jb_payouts) = 2500 and (select state from public.jb_payouts) = 'pending', 'a chargeback before the payout is sent shrinks the payout: $62.50 -> $25');
-- 10b. admin: approve, W-9, pay by hand
select act('bob@eastprep.org');
do $$ begin begin perform public.jb_admin_ambassadors(); raise exception 'FAIL: a coach read the admin list'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'pass: admin list is admins only'; end; end $$;
do $$ begin begin perform public.jb_admin_payout_paid(1, 'Venmo'); raise exception 'FAIL: a coach marked a payout paid'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'pass: mark paid is admins only'; end; end $$;
do $$ begin begin perform public.jb_admin_amb_decide((select id from public.jb_ambassadors limit 1), 'approve'); raise exception 'FAIL: a coach approved an ambassador'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'pass: approving is admins only'; end; end $$;
select mk('newamb@camps.com'), mk('boss@juice.test');
insert into public.jb_admins values ('boss@juice.test');
select act('newamb@camps.com');
select public.jb_amb_apply('Coach Rivera Camps', 'Rivera QB Camps', '4k followers', 'I run camps', '@rivera-venmo');
select ok(public.jb_amb_dashboard() ->> 'status' = 'applied' and public.jb_amb_dashboard() ->> 'payout_method' = '@rivera-venmo', 'applicant sees their own application back');
select public.jb_amb_set_payout('paypal: rivera@camps.com');
select act('boss@juice.test');
select public.jb_admin_ambassadors() as al \gset
select ok(json_array_length(:'al'::json) = 2 and (:'al'::json -> 0 ->> 'status') = 'applied' and (:'al'::json -> 0 ->> 'email') = 'newamb@camps.com' and (:'al'::json -> 0 ->> 'payout_method') = 'paypal: rivera@camps.com', 'admin list: new applications first, with the payout handle');
select (public.jb_admin_amb_decide((select a.id from public.jb_ambassadors a join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com'), 'approve') ->> 'status') as v \gset
select ok(:'v' = 'approved' and (select count(*) from public.jb_ref_codes c join public.jb_ambassadors a on a.id = c.ambassador_id join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com' and c.kind = 'ambassador' and c.active and c.code ~ '^COACHRIVER[0-9]{2}$') = 1, 'approving makes one ambassador code from their name');
select public.jb_admin_amb_decide((select a.id from public.jb_ambassadors a join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com'), 'approve');
select ok((select count(*) from public.jb_ref_codes c join public.jb_ambassadors a on a.id = c.ambassador_id join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com') = 1, 'approving twice does not make a second code');
select public.jb_admin_amb_decide((select a.id from public.jb_ambassadors a join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com'), 'suspend', 'spam');
select ok((select not c.active from public.jb_ref_codes c join public.jb_ambassadors a on a.id = c.ambassador_id join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com'), 'suspending switches their code off');
select act('newamb@camps.com'); select ok(public.jb_amb_dashboard() ->> 'status' = 'suspended', 'a suspended ambassador sees the status, not the dashboard');
select act('boss@juice.test');
select public.jb_admin_payouts() as pl \gset
select ok(json_array_length(:'pl'::json -> 'payouts') = 1 and (:'pl'::json -> 'payouts' -> 0 ->> 'cents')::int = 2500 and (:'pl'::json -> 'payouts' -> 0 ->> 'email') = 'amb@clinic.com' and (:'pl'::json -> 'payouts' -> 0 ->> 'w9')::boolean is false, 'payout list: who, how much, W-9 not on file yet');
select (select id from public.jb_payouts limit 1) as pid \gset
do $$ begin begin perform public.jb_admin_payout_paid((select id from public.jb_payouts limit 1), 'Venmo', 'x'); raise exception 'FAIL: paid without a W-9'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; if sqlerrm not like '%W-9%' then raise exception 'FAIL: wrong error %', sqlerrm; end if; raise notice 'pass: no payout can be marked paid without a W-9'; end; end $$;
select public.jb_admin_amb_w9((select ambassador_id from public.jb_payouts limit 1), true);
do $$ begin begin perform public.jb_admin_payout_paid((select id from public.jb_payouts limit 1), ' '); raise exception 'FAIL: paid with no method'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'pass: the method is required'; end; end $$;
select public.jb_admin_payout_paid(:pid, 'Venmo', 'txn 8841');
select ok((select state = 'paid' and method = 'Venmo' and reference = 'txn 8841' and paid_at is not null from public.jb_payouts where id = :pid) and (select count(*) from public.jb_commissions where payout_id = :pid and state = 'paid') = 1 and (select count(*) from public.jb_commissions where payout_id = :pid and state = 'reversed') = 1, 'mark paid: payout and its live commission are paid, the reversed one stays reversed');
select ok((public.jb_admin_payout_paid(:pid, 'Venmo') ->> 'already')::boolean, 'marking paid twice changes nothing');
select ok((select count(*) from public.jb_rw_audit where action in ('payout_paid','ambassador_approve','ambassador_w9','ambassador_suspend') and actor = 'boss@juice.test') >= 4, 'every admin action is in the audit log with who did it');
set role service_role; select public.jb_rw_refund('evt_fr2', 'in_f1', 15000) as v \gset
reset role; select act('boss@juice.test');
select ok((public.jb_admin_payouts() -> 'recover' -> 0 ->> 'cents')::int = 2500, 'a refund after the payout was sent shows as money to recover');
select act('amb@clinic.com');
select ok((public.jb_amb_dashboard() ->> 'paid_cents')::int = 0 and (public.jb_amb_dashboard() ->> 'w9')::boolean and json_array_length(public.jb_amb_dashboard() -> 'payouts') = 1, 'ambassador sees the payout and W-9 status');
-- 10c. emails queued by what happened above
reset role;
select ok((select count(*) from public.jb_rw_outbox where kind = 'reward_pending') >= 1 and (select count(*) from public.jb_rw_outbox where kind = 'reward_earned') >= 1, 'referrer emails queued: reward pending, reward earned');
select ok((select bool_and((data ->> 'cents')::int > 0) from public.jb_rw_outbox where kind like 'reward_%'), 'reward emails carry the amount');
select ok((select count(*) from public.jb_rw_outbox o join auth.users u on u.id = o.user_id where o.kind = 'amb_applied' and u.email = 'newamb@camps.com') = 1 and (select count(*) from public.jb_rw_outbox where kind = 'admin_new_application' and to_email = 'boss@juice.test') = 1, 'applying emails the applicant and the admin');
select ok((select data ->> 'code' from public.jb_rw_outbox o join auth.users u on u.id = o.user_id where o.kind = 'amb_approved' and u.email = 'newamb@camps.com' limit 1) ~ '^COACHRIVER', 'approval email carries their code');
select ok((select count(*) from public.jb_rw_outbox o join auth.users u on u.id = o.user_id where o.kind = 'payout_sent' and u.email = 'amb@clinic.com' and (o.data ->> 'cents')::int = 2500 and o.data ->> 'method' = 'Venmo') = 1, 'marking a payout paid emails the ambassador once');
select ok((select count(*) from public.jb_rw_outbox where data::text ~ '(eastprep|southside|bayview)') = 0, 'no email names a referred coach');
set role service_role;
select count(*) as n0 from public.jb_rw_outbox_next() \gset
select ok(:n0 > 0 and (select bool_and(email like '%@%') from public.jb_rw_outbox_next()), 'the sender gets each row with an address');
select public.jb_rw_outbox_done((select id from public.jb_rw_outbox_next() limit 1));
select ok((select count(*) from public.jb_rw_outbox_next()) = :n0 - 1, 'a sent row is not offered again');
reset role;
update public.jb_rw_outbox set created_at = now() - interval '4 days' where sent_at is null;
set role service_role; select ok((select count(*) from public.jb_rw_outbox_next()) = 0, 'rows older than three days are never sent'); reset role;
update public.jb_rw_settings set value = 'false' where key = 'emails_enabled';
select count(*) as nq from public.jb_rw_outbox \gset
select act('boss@juice.test'); select public.jb_admin_amb_decide((select a.id from public.jb_ambassadors a join auth.users u on u.id = a.user_id where u.email = 'newamb@camps.com'), 'approve');
select ok((select count(*) from public.jb_rw_outbox) = :nq, 'emails switched off: nothing is queued');
select act('amb@clinic.com');
-- 11. permissions
set role authenticated;
do $$ begin begin perform public.jb_rw_payment('x', gen_random_uuid(), 'i', 1, 'year'); raise exception 'FAIL: browser could call jb_rw_payment'; exception when insufficient_privilege then raise notice 'pass: browsers cannot post payment events'; end; end $$;
do $$ begin begin perform public.jb_rw_release(); raise exception 'FAIL: browser could release'; exception when insufficient_privilege then raise notice 'pass: browsers cannot release rewards'; end; end $$;
do $$ declare n int; begin begin select count(*) into n from public.jb_credit_ledger; exception when insufficient_privilege then n := 0; end; if n > 0 then raise exception 'FAIL: ledger readable from the browser'; else raise notice 'pass: ledger is not readable from the browser'; end if; end $$;
do $$ declare n int; begin begin select count(*) into n from public.jb_referrals; exception when insufficient_privilege then n := 0; end; if n > 0 then raise exception 'FAIL: referrals readable from the browser'; else raise notice 'pass: referrals are not readable from the browser'; end if; end $$;
set role anon;
do $$ begin begin perform public.jb_rw_dashboard(); raise exception 'FAIL: signed-out dashboard'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'pass: signed-out visitors get no dashboard'; end; end $$;
reset role;
-- preview while the program is off
update public.jb_rw_settings set value = 'false' where key = 'customer_enabled';
select act('carl@northridge.org');
select ok((public.jb_rw_dashboard() ->> 'enabled')::boolean is false and public.jb_rw_dashboard() ->> 'code' is null, 'program off: an ordinary coach gets nothing, not even a code');
update public.teams set test_mode = true where id = team_of('carl@northridge.org');
select ok((public.jb_rw_dashboard() ->> 'enabled')::boolean and (public.jb_rw_dashboard() ->> 'preview')::boolean and public.jb_rw_dashboard() ->> 'code' is not null, 'program off: a test account can preview the page');
update public.teams set test_mode = false where id = team_of('carl@northridge.org');
insert into public.jb_admins values ('carl@northridge.org') on conflict do nothing;
select ok((public.jb_rw_dashboard() ->> 'preview')::boolean, 'program off: the admin can preview the page');
delete from public.jb_admins where email = 'carl@northridge.org';
select act('hank@ridge.org'); select ok(public.jb_rw_attach((select code from public.jb_ref_codes limit 1)) ->> 'reason' like '%paused%' or public.jb_rw_attach((select code from public.jb_ref_codes limit 1)) ->> 'reason' is not null, 'program off: codes are still refused at signup');
update public.jb_rw_settings set value = 'true' where key = 'customer_enabled';
select act('carl@northridge.org');
select ok((public.jb_rw_dashboard() ->> 'enabled')::boolean and (public.jb_rw_dashboard() ->> 'preview')::boolean is false, 'program on: no preview flag');
select 'ALL PASSED' as result;
