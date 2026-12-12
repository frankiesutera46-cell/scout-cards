-- Juice Box Rewards (customer referrals) and Juice Box Ambassadors (affiliates): database core.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
--
-- How it fits together
--   * Every coach can have one customer referral code. Approved ambassadors get their own codes.
--   * A new account is attached to at most one code (jb_referrals.referred_user is unique), so a
--     purchase can never earn both a customer reward and an ambassador commission.
--   * Money only moves on payment events that the stripe-webhook function has verified. It calls
--     jb_rw_payment / jb_rw_refund with the service role; browsers cannot call them.
--   * Every reward is a row in jb_credit_ledger and every commission a row in jb_commissions, each
--     with a unique idempotency key, so a webhook delivered twice changes nothing the second time.
--   * Rewards and commissions start "pending" and are released by jb_rw_release() after the holding
--     period (and, for monthly plans, the second successful payment).
--   * No table here is readable from the browser. The app reads through the jb_rw_* functions.

-- ---------- settings ----------
create table if not exists public.jb_rw_settings (key text primary key, value jsonb not null);
alter table public.jb_rw_settings enable row level security;
insert into public.jb_rw_settings (key, value) values
  ('customer_enabled', 'true'), ('ambassador_enabled', 'true'),
  ('annual_cents', '1500'), ('monthly_cents', '500'),
  ('hold_days', '30'), ('attribution_days', '60'),
  ('commission_rate', '0.25'), ('commission_months', '12'), ('payout_min_cents', '5000'),
  ('terms_version', '"2026-12"')
on conflict (key) do nothing;
create or replace function public.jb_rw_num(k text) returns numeric language sql stable security definer set search_path = public as $$
  select (value #>> '{}')::numeric from public.jb_rw_settings where key = k $$;
create or replace function public.jb_rw_on(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::boolean from public.jb_rw_settings where key = k), false) $$;

-- ---------- admins ----------
create table if not exists public.jb_admins (email text primary key);
alter table public.jb_admins enable row level security;
insert into public.jb_admins (email) values ('frankiesutera46@gmail.com') on conflict do nothing;
create or replace function public.jb_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.jb_admins where email = lower(coalesce(auth.jwt() ->> 'email', ''))) $$;

-- ---------- tables ----------
create table if not exists public.jb_ambassadors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'applied' check (status in ('applied','approved','rejected','suspended')),
  display_name text not null default '', org text not null default '', audience text not null default '', pitch text not null default '',
  payout_method text not null default '',
  commission_rate numeric(5,4), commission_months int,          -- null = program default
  applied_at timestamptz not null default now(), decided_at timestamptz, decided_by text, note text
);
-- Ambassadors are paid by hand each month (Venmo, PayPal, check): payout_method holds where to send it,
-- and w9_on_file must be ticked before the first payout.
alter table public.jb_ambassadors add column if not exists w9_on_file boolean not null default false;
create table if not exists public.jb_ref_codes (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9]{4,20}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('customer','ambassador')),
  ambassador_id uuid references public.jb_ambassadors(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists jb_ref_codes_one_customer on public.jb_ref_codes (user_id) where kind = 'customer';
create table if not exists public.jb_ref_clicks (code text not null, day date not null default current_date, n int not null default 0, primary key (code, day));
create table if not exists public.jb_referrals (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.jb_ref_codes(code),
  kind text not null check (kind in ('customer','ambassador')),
  referrer_user uuid not null references auth.users(id) on delete cascade,
  ambassador_id uuid references public.jb_ambassadors(id),
  referred_user uuid not null unique references auth.users(id) on delete cascade,
  referred_team uuid,
  source text not null default 'link' check (source in ('link','code')),
  clicked_at timestamptz, signup_at timestamptz not null default now(),
  status text not null default 'signed_up' check (status in ('signed_up','paid','rewarded','review','rejected','reversed')),
  plan_interval text, first_paid_at timestamptz, first_invoice text, first_amount_cents int, second_paid_at timestamptz, hold_until timestamptz,
  flags text[] not null default '{}', decided_by text, note text
);
create index if not exists jb_referrals_referrer on public.jb_referrals (referrer_user);
create index if not exists jb_referrals_team on public.jb_referrals (referred_team);
create table if not exists public.jb_credit_ledger (
  id bigint generated always as identity primary key,
  team_id uuid not null, user_id uuid not null,
  referral_id uuid references public.jb_referrals(id),
  kind text not null check (kind in ('reward','reversal','adjustment')),
  amount_cents int not null,                                     -- + is credit for the coach
  state text not null check (state in ('pending','available','applied','reversed')),
  available_at timestamptz, stripe_ref text,
  idem text not null unique, note text, created_at timestamptz not null default now()
);
create index if not exists jb_credit_ledger_user on public.jb_credit_ledger (user_id);
create table if not exists public.jb_payouts (
  id bigint generated always as identity primary key,
  ambassador_id uuid not null references public.jb_ambassadors(id),
  period text not null, amount_cents int not null,
  state text not null default 'pending' check (state in ('pending','paid','void')),
  method text, reference text, created_at timestamptz not null default now(), paid_at timestamptz,
  unique (ambassador_id, period)
);
create table if not exists public.jb_commissions (
  id bigint generated always as identity primary key,
  ambassador_id uuid not null references public.jb_ambassadors(id),
  referral_id uuid not null references public.jb_referrals(id),
  invoice_id text not null, revenue_cents int not null, rate numeric(5,4) not null, amount_cents int not null,
  state text not null default 'pending' check (state in ('pending','approved','paid','reversed')),
  hold_until timestamptz not null, payout_id bigint references public.jb_payouts(id),
  idem text not null unique, created_at timestamptz not null default now(), reversed_at timestamptz, note text
);
create table if not exists public.jb_rw_cards (team_id uuid not null, fingerprint text not null, primary key (team_id, fingerprint));
create table if not exists public.jb_rw_events (id text primary key, type text, at timestamptz not null default now());
create table if not exists public.jb_rw_audit (id bigint generated always as identity primary key, at timestamptz not null default now(), actor text, action text not null, target text, detail jsonb);
alter table public.jb_ambassadors enable row level security;
alter table public.jb_ref_codes enable row level security;
alter table public.jb_ref_clicks enable row level security;
alter table public.jb_referrals enable row level security;
alter table public.jb_credit_ledger enable row level security;
alter table public.jb_payouts enable row level security;
alter table public.jb_commissions enable row level security;
alter table public.jb_rw_cards enable row level security;
alter table public.jb_rw_events enable row level security;
alter table public.jb_rw_audit enable row level security;

-- Testing: a team marked test_mode is billed with Stripe's test keys and is the only kind of team the
-- test webhook may touch. rw_credit_cents mirrors the credit left on the coach's Stripe balance.
alter table public.teams add column if not exists test_mode boolean not null default false;
alter table public.teams add column if not exists rw_credit_cents int not null default 0;

-- ---------- helpers ----------
-- One person, one address: gmail ignores dots and anything after a plus.
create or replace function public.jb_norm_email(e text) returns text language sql immutable as $$
  select case when split_part(lower(trim(e)), '@', 2) in ('gmail.com','googlemail.com')
    then replace(split_part(split_part(lower(trim(e)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(trim(e)), '@', 1), '+', 1) || '@' || split_part(lower(trim(e)), '@', 2) end $$;
create or replace function public.jb_rw_log(p_action text, p_target text, p_detail jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.jb_rw_audit (actor, action, target, detail) values (coalesce(auth.jwt() ->> 'email', 'system'), p_action, p_target, p_detail) $$;

-- ---------- a coach's own code ----------
create or replace function public.jb_rw_my_code() returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text; base text; i int := 0;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select code into c from public.jb_ref_codes where user_id = uid and kind = 'customer';
  if c is not null then return c; end if;
  select upper(regexp_replace(coalesce(nullif((select name from public.teams where owner = uid), ''), split_part(coalesce(auth.jwt() ->> 'email', 'COACH'), '@', 1)), '[^A-Za-z0-9]', '', 'g')) into base;
  base := left(coalesce(nullif(base, ''), 'COACH'), 10);
  if length(base) < 3 then base := base || 'COACH'; end if;
  loop
    c := base || lpad((floor(random() * 900) + 100)::int::text, 3, '0');
    begin
      insert into public.jb_ref_codes (code, user_id, kind) values (c, uid, 'customer');
      return c;
    exception when unique_violation then
      select code into c from public.jb_ref_codes where user_id = uid and kind = 'customer';
      if c is not null then return c; end if;
      i := i + 1; if i > 20 then raise exception 'Could not make a code'; end if;
    end;
  end loop;
end $$;

-- A visit through a referral link. Counts only: no address, no device, nothing about the visitor.
create or replace function public.jb_rw_click(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_code, '')));
begin
  if not exists (select 1 from public.jb_ref_codes where code = c and active) then return false; end if;
  insert into public.jb_ref_clicks (code, day, n) values (c, current_date, 1)
    on conflict (code, day) do update set n = public.jb_ref_clicks.n + 1;
  return true;
end $$;

-- Attach the signed-in NEW account to a code. Called once, right after registration.
create or replace function public.jb_rw_attach(p_code text, p_source text default 'link', p_clicked_at timestamptz default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  c public.jb_ref_codes; me auth.users; rem text; mine public.teams; fl text[] := '{}'; pub text[] := array['gmail.com','googlemail.com','yahoo.com','hotmail.com','outlook.com','icloud.com','aol.com','live.com','msn.com','me.com','comcast.net','proton.me','protonmail.com'];
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.jb_referrals where referred_user = uid) then return json_build_object('ok', true, 'already', true); end if;
  select * into c from public.jb_ref_codes where code = upper(trim(coalesce(p_code, ''))) and active;
  if c.code is null then return json_build_object('ok', false, 'reason', 'That code was not found.'); end if;
  if c.kind = 'customer' and not public.jb_rw_on('customer_enabled') then return json_build_object('ok', false, 'reason', 'Referrals are paused.'); end if;
  if c.kind = 'ambassador' and (not public.jb_rw_on('ambassador_enabled') or not exists (select 1 from public.jb_ambassadors a where a.id = c.ambassador_id and a.status = 'approved')) then
    return json_build_object('ok', false, 'reason', 'That code is not active.'); end if;
  select * into me from auth.users where id = uid;
  select email into rem from auth.users where id = c.user_id;
  if c.user_id = uid or public.jb_norm_email(em) = public.jb_norm_email(coalesce(rem, '')) then return json_build_object('ok', false, 'reason', 'You cannot use your own code.'); end if;
  -- new accounts only: registered in the last 7 days and never subscribed
  select * into mine from public.teams where owner = uid;
  if me.created_at < now() - interval '7 days' or mine.stripe_subscription_id is not null or coalesce(mine.status, 'trialing') not in ('trialing') then
    return json_build_object('ok', false, 'reason', 'Referral codes are for new accounts.'); end if;
  -- a coach already on the referrer's staff is a seat, not a new customer
  if exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id where t.owner = c.user_id and (m.user_id = uid or lower(m.email) = em)) then
    return json_build_object('ok', false, 'reason', 'You are already on that coach''s staff.'); end if;
  if p_clicked_at is not null and (p_clicked_at > now() + interval '1 day' or p_clicked_at < me.created_at - make_interval(days => public.jb_rw_num('attribution_days')::int)) then
    return json_build_object('ok', false, 'reason', 'That referral link has expired.'); end if;
  if split_part(em, '@', 2) = split_part(lower(coalesce(rem, '')), '@', 2) and not (split_part(em, '@', 2) = any (pub)) then fl := array_append(fl, 'same_domain'); end if;
  if (select count(*) from public.jb_referrals where referrer_user = c.user_id and signup_at > now() - interval '1 day') >= 10 then fl := array_append(fl, 'burst'); end if;
  insert into public.jb_referrals (code, kind, referrer_user, ambassador_id, referred_user, referred_team, source, clicked_at, flags)
    values (c.code, c.kind, c.user_id, c.ambassador_id, uid, mine.id, case when p_source = 'code' then 'code' else 'link' end, p_clicked_at, fl)
    on conflict (referred_user) do nothing;
  return json_build_object('ok', true, 'kind', c.kind, 'annual_cents', public.jb_rw_num('annual_cents'), 'monthly_cents', public.jb_rw_num('monthly_cents'));
end $$;

-- What the checkout should take off a first payment for this team (0 when none). Service role.
create or replace function public.jb_rw_discount(p_team uuid, p_interval text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select case when p_interval = 'month' then public.jb_rw_num('monthly_cents') else public.jb_rw_num('annual_cents') end::int
    from public.jb_referrals r join public.teams t on t.id = p_team
    where (r.referred_team = p_team or r.referred_user = t.owner) and r.first_paid_at is null and r.status in ('signed_up','review')
      and t.stripe_subscription_id is null limit 1), 0) $$;

-- ---------- payment events (called by the stripe-webhook function, service role only) ----------
-- p_amount_cents: what was actually collected for the subscription on this invoice, after discounts,
-- before tax. p_event: the Stripe event id, used so a repeated delivery does nothing.
create or replace function public.jb_rw_payment(p_event text, p_team uuid, p_invoice text, p_amount_cents int, p_interval text, p_paid_at timestamptz default now(), p_card_fp text default null) returns text
language plpgsql security definer set search_path = public as $$
declare r public.jb_referrals; t public.teams; ref_team public.teams; amb public.jb_ambassadors; hold int := public.jb_rw_num('hold_days')::int; rate numeric; months int; first boolean := false;
begin
  insert into public.jb_rw_events (id, type) values (p_event, 'payment') on conflict do nothing;
  if not found then return 'duplicate'; end if;
  select * into t from public.teams where id = p_team;
  if t.id is null then return 'no_team'; end if;
  if p_card_fp is not null then insert into public.jb_rw_cards (team_id, fingerprint) values (p_team, p_card_fp) on conflict do nothing; end if;
  select * into r from public.jb_referrals where referred_team = p_team or referred_user = t.owner order by signup_at limit 1;
  if r.id is null then return 'no_referral'; end if;
  if r.status in ('rejected','reversed') or coalesce(p_amount_cents, 0) <= 0 then return 'skipped'; end if;
  select * into ref_team from public.teams where owner = r.referrer_user;
  if r.first_paid_at is null then
    first := true;
    update public.jb_referrals set first_paid_at = p_paid_at, first_invoice = p_invoice, first_amount_cents = p_amount_cents, plan_interval = p_interval, referred_team = p_team,
      hold_until = p_paid_at + make_interval(days => hold), status = case when status = 'review' then 'review' else 'paid' end where id = r.id returning * into r;
    -- the same card paying for both accounts is one person, not a referral
    if p_card_fp is not null and ref_team.id is not null and exists (select 1 from public.jb_rw_cards where team_id = ref_team.id and fingerprint = p_card_fp) then
      update public.jb_referrals set status = 'review', flags = array_append(flags, 'same_card') where id = r.id and not ('same_card' = any (flags)) returning * into r;
    end if;
    if r.kind = 'customer' and ref_team.id is not null then
      insert into public.jb_credit_ledger (team_id, user_id, referral_id, kind, amount_cents, state, available_at, idem, note)
        values (ref_team.id, r.referrer_user, r.id, 'reward', case when p_interval = 'month' then public.jb_rw_num('monthly_cents') else public.jb_rw_num('annual_cents') end::int,
          'pending', r.hold_until, 'reward:' || r.id, 'Referral reward') on conflict (idem) do nothing;
    end if;
  elsif r.second_paid_at is null and p_invoice is distinct from r.first_invoice then
    update public.jb_referrals set second_paid_at = p_paid_at where id = r.id returning * into r;
  end if;
  if r.kind = 'ambassador' and r.ambassador_id is not null then
    select * into amb from public.jb_ambassadors where id = r.ambassador_id;
    rate := coalesce(amb.commission_rate, public.jb_rw_num('commission_rate')); months := coalesce(amb.commission_months, public.jb_rw_num('commission_months')::int);
    if p_paid_at < r.first_paid_at + make_interval(months => months) then
      insert into public.jb_commissions (ambassador_id, referral_id, invoice_id, revenue_cents, rate, amount_cents, hold_until, idem)
        values (amb.id, r.id, p_invoice, p_amount_cents, rate, round(p_amount_cents * rate)::int, p_paid_at + make_interval(days => hold), 'comm:' || p_invoice) on conflict (idem) do nothing;
    end if;
  end if;
  return case when first then 'first_payment' else 'payment' end;
end $$;

-- A refund or a chargeback on an invoice. p_refund_cents is the total refunded so far on that invoice.
create or replace function public.jb_rw_refund(p_event text, p_invoice text, p_refund_cents int, p_reason text default 'refund') returns text
language plpgsql security definer set search_path = public as $$
declare r public.jb_referrals; cm public.jb_commissions; l public.jb_credit_ledger; left_cents int;
begin
  insert into public.jb_rw_events (id, type) values (p_event, p_reason) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  select * into cm from public.jb_commissions where invoice_id = p_invoice;
  if cm.id is not null and cm.state <> 'reversed' then
    left_cents := greatest(0, cm.revenue_cents - coalesce(p_refund_cents, 0));
    if left_cents = 0 or p_reason = 'dispute' then
      update public.jb_commissions set state = 'reversed', reversed_at = now(), note = coalesce(note || '; ', '') || p_reason || case when cm.state = 'paid' then ' after payout: recover from next payout' else '' end where id = cm.id;
    elsif cm.state in ('pending','approved') then
      update public.jb_commissions set amount_cents = round(left_cents * rate)::int, note = coalesce(note || '; ', '') || 'partial ' || p_reason where id = cm.id;
    end if;
    -- a payout that has not been sent yet shrinks with it (and is voided if nothing is left)
    if cm.payout_id is not null then
      update public.jb_payouts p set amount_cents = coalesce((select sum(c2.amount_cents) from public.jb_commissions c2 where c2.payout_id = p.id and c2.state = 'approved'), 0)::int where p.id = cm.payout_id and p.state = 'pending';
      update public.jb_payouts set state = 'void' where id = cm.payout_id and state = 'pending' and amount_cents <= 0;
    end if;
    perform public.jb_rw_log('commission_' || p_reason, cm.id::text, json_build_object('invoice', p_invoice, 'refund_cents', p_refund_cents)::jsonb);
  end if;
  select * into r from public.jb_referrals where first_invoice = p_invoice;
  -- the referral itself falls only when the first payment is fully refunded or charged back
  if r.id is not null and r.status <> 'reversed' and (p_reason = 'dispute' or coalesce(p_refund_cents, 0) >= coalesce(r.first_amount_cents, 0)) then
    update public.jb_referrals set status = 'reversed', note = coalesce(note || '; ', '') || p_reason where id = r.id;
    select * into l from public.jb_credit_ledger where idem = 'reward:' || r.id;
    if l.id is not null then
      if l.state in ('pending','available') then update public.jb_credit_ledger set state = 'reversed', note = coalesce(note || '; ', '') || p_reason where id = l.id;
      elsif l.state = 'applied' then
        insert into public.jb_credit_ledger (team_id, user_id, referral_id, kind, amount_cents, state, idem, note)
          values (l.team_id, l.user_id, r.id, 'reversal', -l.amount_cents, 'available', 'reversal:' || r.id, 'Reward reversed: ' || p_reason) on conflict (idem) do nothing;
      end if;
    end if;
    perform public.jb_rw_log('reward_' || p_reason, r.id::text, json_build_object('invoice', p_invoice)::jsonb);
    return 'reversed';
  end if;
  return case when cm.id is not null then 'commission_adjusted' else 'nothing' end;
end $$;

-- Daily: release what has cleared its holding period.
create or replace function public.jb_rw_release(p_now timestamptz default now()) returns json
language plpgsql security definer set search_path = public as $$
declare n_r int; n_c int;
begin
  with ok as (
    select l.id, l.referral_id from public.jb_credit_ledger l join public.jb_referrals r on r.id = l.referral_id
      join public.teams t on t.id = r.referred_team
    where l.kind = 'reward' and l.state = 'pending' and l.available_at <= p_now and r.status = 'paid'
      and (r.plan_interval = 'year' or r.second_paid_at is not null) and t.status in ('active','past_due')
  ), up as (update public.jb_credit_ledger l set state = 'available' from ok where l.id = ok.id returning ok.referral_id)
  update public.jb_referrals r set status = 'rewarded' from up where r.id = up.referral_id;
  get diagnostics n_r = row_count;
  update public.jb_commissions c set state = 'approved' from public.jb_referrals r, public.jb_ambassadors a
    where c.state = 'pending' and c.hold_until <= p_now and r.id = c.referral_id and r.status in ('paid','rewarded') and a.id = c.ambassador_id and a.status = 'approved';
  get diagnostics n_c = row_count;
  return json_build_object('rewards_released', n_r, 'commissions_approved', n_c);
end $$;

-- Mark a released credit as sent to the billing provider (its balance transaction id).
create or replace function public.jb_rw_applied(p_ledger bigint, p_stripe_ref text) returns void
language sql security definer set search_path = public as $$
  update public.jb_credit_ledger set state = 'applied', stripe_ref = p_stripe_ref where id = p_ledger and state = 'available' $$;

-- Released credits (and reversals) waiting to be sent to the billing provider. A coach with no billing
-- account yet keeps the credit here until they have one.
create or replace function public.jb_rw_to_apply() returns table (ledger_id bigint, amount_cents int, customer text, team_id uuid, test_mode boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.amount_cents, t.stripe_customer_id, t.id, t.test_mode from public.jb_credit_ledger l join public.teams t on t.id = l.team_id
  where l.state = 'available' and t.stripe_customer_id is not null order by l.id $$;
create or replace function public.jb_rw_set_balance(p_team uuid, p_cents int) returns void
language sql security definer set search_path = public as $$
  update public.teams set rw_credit_cents = greatest(0, coalesce(p_cents, 0)) where id = p_team $$;

-- Monthly: one payout per ambassador who is owed at least the minimum.
create or replace function public.jb_rw_payouts_build(p_period text) returns int
language plpgsql security definer set search_path = public as $$
declare a record; pid bigint; n int := 0; minc int := public.jb_rw_num('payout_min_cents')::int;
begin
  for a in select ambassador_id, sum(amount_cents)::int as owed from public.jb_commissions where state = 'approved' and payout_id is null group by ambassador_id having sum(amount_cents) >= minc loop
    insert into public.jb_payouts (ambassador_id, period, amount_cents) values (a.ambassador_id, p_period, a.owed) on conflict (ambassador_id, period) do nothing returning id into pid;
    if pid is not null then update public.jb_commissions set payout_id = pid where ambassador_id = a.ambassador_id and state = 'approved' and payout_id is null; n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ---------- what a coach sees ----------
-- Preview: while a program is switched off, the admin and accounts marked as test can still use it.
create or replace function public.jb_rw_preview() returns boolean language sql stable security definer set search_path = public as $$
  select public.jb_is_admin() or coalesce((select test_mode from public.teams where owner = auth.uid()), false) $$;
create or replace function public.jb_rw_dashboard() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text; paid int; live boolean := public.jb_rw_on('customer_enabled'); pv boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  -- While the program is switched off, the admin and accounts marked as test can still open the page
  -- to look at it ("preview"). Nobody else sees it, and codes are still refused at signup.
  pv := not live and (public.jb_is_admin() or coalesce((select test_mode from public.teams where owner = uid), false));
  if not live and not pv then return json_build_object('enabled', false); end if;
  c := public.jb_rw_my_code();
  select count(*) into paid from public.jb_referrals where referrer_user = uid and kind = 'customer' and status in ('paid','rewarded');
  return json_build_object(
    'enabled', true, 'preview', pv, 'admin', public.jb_is_admin(), 'code', c,
    'annual_cents', public.jb_rw_num('annual_cents'), 'monthly_cents', public.jb_rw_num('monthly_cents'), 'hold_days', public.jb_rw_num('hold_days'), 'terms_version', (select value from public.jb_rw_settings where key = 'terms_version'),
    'clicks', coalesce((select sum(n) from public.jb_ref_clicks where code = c), 0),
    'signups', (select count(*) from public.jb_referrals where referrer_user = uid and kind = 'customer'),
    'paid', paid,
    'pending_cents', coalesce((select sum(amount_cents) from public.jb_credit_ledger where user_id = uid and kind = 'reward' and state = 'pending'), 0),
    -- credit not yet sent to billing, plus what is left of the credit already there
    'available_cents', greatest(0, coalesce((select sum(amount_cents) from public.jb_credit_ledger where user_id = uid and state = 'available'), 0) + coalesce((select rw_credit_cents from public.teams where owner = uid), 0)),
    'lifetime_cents', coalesce((select sum(amount_cents) from public.jb_credit_ledger where user_id = uid and kind = 'reward' and state in ('available','applied')), 0),
    'milestones', json_build_array(1, 3, 5, 10),
    -- referred coaches are never named: a number, a month and a status only
    'history', coalesce((select json_agg(h order by h.at desc) from (
      select r.signup_at as at, 'Coach ' || row_number() over (order by r.signup_at) as who,
        case r.status when 'signed_up' then 'On trial' when 'paid' then 'Paid, reward pending' when 'rewarded' then 'Reward earned' when 'review' then 'Under review' when 'reversed' then 'Refunded' else 'Not eligible' end as status,
        coalesce((select l.amount_cents from public.jb_credit_ledger l where l.idem = 'reward:' || r.id and l.state <> 'reversed'), 0) as cents
      from public.jb_referrals r where r.referrer_user = uid and r.kind = 'customer') h), '[]'::json));
end $$;

-- ---------- ambassadors ----------
create or replace function public.jb_amb_apply(p_name text, p_org text, p_audience text, p_pitch text, p_payout text default '') returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not public.jb_rw_on('ambassador_enabled') and not public.jb_rw_preview() then raise exception 'Applications are closed right now'; end if;
  insert into public.jb_ambassadors (user_id, display_name, org, audience, pitch, payout_method) values (uid, left(coalesce(p_name, ''), 80), left(coalesce(p_org, ''), 120), left(coalesce(p_audience, ''), 300), left(coalesce(p_pitch, ''), 1000), left(coalesce(p_payout, ''), 120))
    on conflict (user_id) do update set display_name = excluded.display_name, org = excluded.org, audience = excluded.audience, pitch = excluded.pitch, payout_method = excluded.payout_method, status = 'applied', applied_at = now()
      where public.jb_ambassadors.status in ('applied','rejected');
  return (select json_build_object('status', status) from public.jb_ambassadors where user_id = uid);
end $$;
create or replace function public.jb_amb_dashboard() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); a public.jb_ambassadors;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into a from public.jb_ambassadors where user_id = uid;
  if a.id is null then return json_build_object('status', 'none', 'open', public.jb_rw_on('ambassador_enabled') or public.jb_rw_preview(), 'preview', not public.jb_rw_on('ambassador_enabled'),
    'rate', public.jb_rw_num('commission_rate'), 'months', public.jb_rw_num('commission_months'), 'payout_min_cents', public.jb_rw_num('payout_min_cents')); end if;
  if a.status <> 'approved' then return json_build_object('status', a.status, 'name', a.display_name, 'org', a.org, 'audience', a.audience, 'pitch', a.pitch, 'payout_method', a.payout_method,
    'rate', public.jb_rw_num('commission_rate'), 'months', public.jb_rw_num('commission_months'), 'payout_min_cents', public.jb_rw_num('payout_min_cents')); end if;
  return json_build_object('status', 'approved', 'name', a.display_name, 'payout_method', a.payout_method, 'w9', a.w9_on_file, 'hold_days', public.jb_rw_num('hold_days'),
    'preview', not public.jb_rw_on('ambassador_enabled'),
    'recent', coalesce((select json_agg(x order by x.at desc) from (select cm.created_at as at, cm.amount_cents as cents, cm.revenue_cents as revenue, cm.state from public.jb_commissions cm where cm.ambassador_id = a.id order by cm.created_at desc limit 12) x), '[]'::json),
    'rate', coalesce(a.commission_rate, public.jb_rw_num('commission_rate')), 'months', coalesce(a.commission_months, public.jb_rw_num('commission_months')), 'payout_min_cents', public.jb_rw_num('payout_min_cents'),
    'codes', coalesce((select json_agg(json_build_object('code', code, 'active', active, 'clicks', coalesce((select sum(n) from public.jb_ref_clicks k where k.code = jb_ref_codes.code), 0))) from public.jb_ref_codes where ambassador_id = a.id), '[]'::json),
    'signups', (select count(*) from public.jb_referrals where ambassador_id = a.id),
    'customers', (select count(*) from public.jb_referrals where ambassador_id = a.id and first_paid_at is not null and status <> 'reversed'),
    'pending_cents', coalesce((select sum(amount_cents) from public.jb_commissions where ambassador_id = a.id and state = 'pending'), 0),
    'approved_cents', coalesce((select sum(amount_cents) from public.jb_commissions where ambassador_id = a.id and state = 'approved'), 0),
    'paid_cents', coalesce((select sum(amount_cents) from public.jb_commissions where ambassador_id = a.id and state = 'paid'), 0),
    'reversed_cents', coalesce((select sum(amount_cents) from public.jb_commissions where ambassador_id = a.id and state = 'reversed'), 0),
    'payouts', coalesce((select json_agg(json_build_object('period', period, 'cents', amount_cents, 'state', state, 'paid_at', paid_at) order by created_at desc) from public.jb_payouts where ambassador_id = a.id), '[]'::json));
end $$;

-- ---------- who may call what ----------
revoke all on function public.jb_rw_payment(text, uuid, text, int, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.jb_rw_refund(text, text, int, text) from public, anon, authenticated;
revoke all on function public.jb_rw_release(timestamptz) from public, anon, authenticated;
revoke all on function public.jb_rw_applied(bigint, text) from public, anon, authenticated;
revoke all on function public.jb_rw_payouts_build(text) from public, anon, authenticated;
revoke all on function public.jb_rw_discount(uuid, text) from public, anon, authenticated;
revoke all on function public.jb_rw_log(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.jb_rw_to_apply(), public.jb_rw_set_balance(uuid, int) from public, anon, authenticated;
grant execute on function public.jb_rw_to_apply(), public.jb_rw_set_balance(uuid, int) to service_role;
grant execute on function public.jb_rw_payment(text, uuid, text, int, text, timestamptz, text), public.jb_rw_refund(text, text, int, text), public.jb_rw_release(timestamptz), public.jb_rw_applied(bigint, text), public.jb_rw_payouts_build(text), public.jb_rw_discount(uuid, text) to service_role;
revoke all on function public.jb_rw_my_code(), public.jb_rw_attach(text, text, timestamptz), public.jb_rw_dashboard(), public.jb_amb_apply(text, text, text, text, text), public.jb_amb_dashboard() from public, anon;
grant execute on function public.jb_rw_my_code(), public.jb_rw_attach(text, text, timestamptz), public.jb_rw_dashboard(), public.jb_amb_apply(text, text, text, text, text), public.jb_amb_dashboard() to authenticated;
grant execute on function public.jb_rw_click(text) to anon, authenticated;

-- ---------- ambassadors: their own settings ----------
create or replace function public.jb_amb_set_payout(p_method text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  update public.jb_ambassadors set payout_method = left(trim(coalesce(p_method, '')), 120) where user_id = uid;
  if not found then raise exception 'No ambassador application found'; end if;
  return json_build_object('ok', true);
end $$;

-- ---------- admin (jb_admins only) ----------
-- Payouts are made by hand (Venmo, PayPal, check). These functions keep the list of who is owed what,
-- and record that a payout was sent. Nothing here moves money.
create or replace function public.jb_admin_ambassadors() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select json_agg(x order by (x.status = 'applied') desc, x.applied_at desc) from (
    select a.id, a.status, a.display_name as name, u.email, a.org, a.audience, a.pitch, a.payout_method, a.w9_on_file as w9, a.applied_at, a.decided_at, a.note,
      coalesce(a.commission_rate, public.jb_rw_num('commission_rate')) as rate,
      coalesce((select json_agg(json_build_object('code', c.code, 'active', c.active)) from public.jb_ref_codes c where c.ambassador_id = a.id), '[]'::json) as codes,
      (select count(*) from public.jb_referrals r where r.ambassador_id = a.id) as signups,
      (select count(*) from public.jb_referrals r where r.ambassador_id = a.id and r.first_paid_at is not null and r.status <> 'reversed') as customers,
      coalesce((select sum(amount_cents) from public.jb_commissions cm where cm.ambassador_id = a.id and cm.state = 'pending'), 0) as pending_cents,
      coalesce((select sum(amount_cents) from public.jb_commissions cm where cm.ambassador_id = a.id and cm.state = 'approved'), 0) as approved_cents,
      coalesce((select sum(amount_cents) from public.jb_commissions cm where cm.ambassador_id = a.id and cm.state = 'paid'), 0) as paid_cents
    from public.jb_ambassadors a join auth.users u on u.id = a.user_id) x), '[]'::json);
end $$;

-- approve | reject | suspend. Approving makes the ambassador's code (once) and switches it on;
-- suspending switches their codes off. Commissions already earned are not touched.
create or replace function public.jb_admin_amb_decide(p_id uuid, p_action text, p_note text default null) returns json
language plpgsql security definer set search_path = public as $$
declare a public.jb_ambassadors; base text; c text; i int := 0; st text;
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  select * into a from public.jb_ambassadors where id = p_id;
  if a.id is null then raise exception 'Ambassador not found'; end if;
  st := case p_action when 'approve' then 'approved' when 'reject' then 'rejected' when 'suspend' then 'suspended' else null end;
  if st is null then raise exception 'Unknown action'; end if;
  if st = 'approved' then
    update public.jb_ref_codes set active = true where ambassador_id = p_id;
    if not exists (select 1 from public.jb_ref_codes where ambassador_id = p_id) then
      base := left(upper(regexp_replace(coalesce(nullif(a.display_name, ''), 'AMB'), '[^A-Za-z0-9]', '', 'g')), 10);
      if length(base) < 3 then base := base || 'AMB'; end if;
      loop
        c := base || lpad((floor(random() * 90) + 10)::int::text, 2, '0');
        begin
          insert into public.jb_ref_codes (code, user_id, kind, ambassador_id) values (c, a.user_id, 'ambassador', p_id);
          exit;
        exception when unique_violation then i := i + 1; if i > 30 then raise exception 'Could not make a code'; end if;
        end;
      end loop;
    end if;
  else
    update public.jb_ref_codes set active = false where ambassador_id = p_id;
  end if;
  -- after the code exists, so the approval email can carry it
  update public.jb_ambassadors set status = st, decided_at = now(), decided_by = lower(auth.jwt() ->> 'email'), note = coalesce(nullif(trim(coalesce(p_note, '')), ''), note) where id = p_id;
  perform public.jb_rw_log('ambassador_' || p_action, p_id::text, json_build_object('note', p_note)::jsonb);
  return json_build_object('status', st);
end $$;

create or replace function public.jb_admin_amb_w9(p_id uuid, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  update public.jb_ambassadors set w9_on_file = coalesce(p_on, false) where id = p_id;
  if not found then raise exception 'Ambassador not found'; end if;
  perform public.jb_rw_log('ambassador_w9', p_id::text, json_build_object('on', coalesce(p_on, false))::jsonb);
  return json_build_object('w9', coalesce(p_on, false));
end $$;

-- What is owed. "payouts" are the monthly amounts already put on the list; "building" is approved
-- commission not on the list yet (it joins the list once it reaches the minimum).
create or replace function public.jb_admin_payouts() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  return json_build_object('min_cents', public.jb_rw_num('payout_min_cents'),
    'payouts', coalesce((select json_agg(x order by (x.state = 'pending') desc, x.created_at desc) from (
      select p.id, p.period, p.amount_cents as cents, p.state, p.method, p.reference, p.created_at, p.paid_at, a.id as ambassador_id, a.display_name as name, u.email, a.payout_method, a.w9_on_file as w9
      from public.jb_payouts p join public.jb_ambassadors a on a.id = p.ambassador_id join auth.users u on u.id = a.user_id) x), '[]'::json),
    'building', coalesce((select json_agg(y order by y.cents desc) from (
      select a.id as ambassador_id, a.display_name as name, sum(cm.amount_cents)::int as cents
      from public.jb_commissions cm join public.jb_ambassadors a on a.id = cm.ambassador_id where cm.state = 'approved' and cm.payout_id is null group by a.id, a.display_name) y), '[]'::json),
    -- commission that was refunded or charged back after it had already been paid out: take it off their next payout
    'recover', coalesce((select json_agg(z) from (
      select a.id as ambassador_id, a.display_name as name, sum(cm.amount_cents)::int as cents
      from public.jb_commissions cm join public.jb_payouts p on p.id = cm.payout_id and p.state = 'paid' join public.jb_ambassadors a on a.id = cm.ambassador_id where cm.state = 'reversed' and cm.reversed_at > p.paid_at group by a.id, a.display_name) z), '[]'::json));
end $$;

-- Put approved commission on the payout list now, without waiting for the 1st of the month.
create or replace function public.jb_admin_payouts_build() returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  n := public.jb_rw_payouts_build(to_char(now(), 'YYYY-MM'));
  perform public.jb_rw_log('payouts_build', to_char(now(), 'YYYY-MM'), json_build_object('made', n)::jsonb);
  return json_build_object('made', n);
end $$;

-- Record that a payout was sent by hand. Refused until the ambassador's W-9 is on file.
create or replace function public.jb_admin_payout_paid(p_id bigint, p_method text, p_reference text default null) returns json
language plpgsql security definer set search_path = public as $$
declare p public.jb_payouts; a public.jb_ambassadors;
begin
  if not public.jb_is_admin() then raise exception 'Admins only'; end if;
  select * into p from public.jb_payouts where id = p_id for update;
  if p.id is null then raise exception 'Payout not found'; end if;
  if p.state = 'paid' then return json_build_object('ok', true, 'already', true); end if;
  if p.state <> 'pending' then raise exception 'This payout was voided'; end if;
  select * into a from public.jb_ambassadors where id = p.ambassador_id;
  if not a.w9_on_file then raise exception 'Get a W-9 from this ambassador first, then tick W-9 on file'; end if;
  if nullif(trim(coalesce(p_method, '')), '') is null then raise exception 'Say how it was paid (Venmo, PayPal, check)'; end if;
  update public.jb_payouts set state = 'paid', paid_at = now(), method = left(trim(p_method), 40), reference = left(nullif(trim(coalesce(p_reference, '')), ''), 120) where id = p_id;
  update public.jb_commissions set state = 'paid' where payout_id = p_id and state = 'approved';
  perform public.jb_rw_log('payout_paid', p_id::text, json_build_object('cents', p.amount_cents, 'method', p_method, 'reference', p_reference)::jsonb);
  return json_build_object('ok', true);
end $$;

revoke all on function public.jb_rw_preview(), public.jb_amb_set_payout(text), public.jb_admin_ambassadors(), public.jb_admin_amb_decide(uuid, text, text), public.jb_admin_amb_w9(uuid, boolean), public.jb_admin_payouts(), public.jb_admin_payouts_build(), public.jb_admin_payout_paid(bigint, text, text) from public, anon;
grant execute on function public.jb_rw_preview(), public.jb_amb_set_payout(text), public.jb_admin_ambassadors(), public.jb_admin_amb_decide(uuid, text, text), public.jb_admin_amb_w9(uuid, boolean), public.jb_admin_payouts(), public.jb_admin_payouts_build(), public.jb_admin_payout_paid(bigint, text, text) to authenticated;

-- ---------- emails ----------
-- Nothing here sends anything. Events put a row in jb_rw_outbox; the rewards-emails function sends
-- the rows and marks them. Switched off until the setting emails_enabled is true: while it is off,
-- nothing is queued, so turning it on later never sends a backlog.
insert into public.jb_rw_settings (key, value) values ('emails_enabled', 'false') on conflict (key) do nothing;
create table if not exists public.jb_rw_outbox (
  id bigint generated always as identity primary key,
  user_id uuid, to_email text,                                   -- one or the other
  kind text not null, data jsonb not null default '{}',
  idem text not null unique, created_at timestamptz not null default now(), sent_at timestamptz, error text
);
alter table public.jb_rw_outbox enable row level security;
create or replace function public.jb_rw_mail(p_user uuid, p_email text, p_kind text, p_data jsonb, p_idem text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.jb_rw_on('emails_enabled') then return; end if;
  insert into public.jb_rw_outbox (user_id, to_email, kind, data, idem) values (p_user, p_email, p_kind, coalesce(p_data, '{}'), p_idem) on conflict (idem) do nothing;
exception when others then null;                                 -- an email must never break a payment or a payout
end $$;

create or replace function public.jb_rw_mail_ledger() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.kind <> 'reward' then return new; end if;
  if tg_op = 'INSERT' and new.state = 'pending' then
    perform public.jb_rw_mail(new.user_id, null, 'reward_pending', jsonb_build_object('cents', new.amount_cents, 'available_at', new.available_at), 'reward_pending:' || new.id);
  elsif tg_op = 'UPDATE' and old.state = 'pending' and new.state = 'available' then
    select count(*) into n from public.jb_credit_ledger where user_id = new.user_id and kind = 'reward' and state in ('available','applied');
    perform public.jb_rw_mail(new.user_id, null, 'reward_earned', jsonb_build_object('cents', new.amount_cents, 'count', n, 'milestone', n in (1, 3, 5, 10)), 'reward_earned:' || new.id);
  elsif tg_op = 'UPDATE' and old.state in ('pending','available') and new.state = 'reversed' then
    perform public.jb_rw_mail(new.user_id, null, 'reward_reversed', jsonb_build_object('cents', new.amount_cents), 'reward_reversed:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists jb_rw_mail_ledger on public.jb_credit_ledger;
create trigger jb_rw_mail_ledger after insert or update of state on public.jb_credit_ledger for each row execute function public.jb_rw_mail_ledger();

create or replace function public.jb_rw_mail_amb() returns trigger language plpgsql security definer set search_path = public as $$
declare ad record; stamp text := to_char(now(), 'YYYYMMDDHH24MISS');
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.status = 'rejected' and new.status = 'applied') then
    perform public.jb_rw_mail(new.user_id, null, 'amb_applied', jsonb_build_object('name', new.display_name), 'amb_applied:' || new.id || ':' || stamp);
    for ad in select email from public.jb_admins loop
      perform public.jb_rw_mail(null, ad.email, 'admin_new_application', jsonb_build_object('name', new.display_name, 'org', new.org, 'audience', new.audience), 'admin_app:' || new.id || ':' || ad.email || ':' || stamp);
    end loop;
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status and new.status in ('approved','rejected') then
    perform public.jb_rw_mail(new.user_id, null, 'amb_' || new.status,
      jsonb_build_object('name', new.display_name, 'code', (select code from public.jb_ref_codes where ambassador_id = new.id order by created_at limit 1)), 'amb_' || new.status || ':' || new.id || ':' || stamp);
  end if;
  return new;
end $$;
drop trigger if exists jb_rw_mail_amb on public.jb_ambassadors;
create trigger jb_rw_mail_amb after insert or update of status on public.jb_ambassadors for each row execute function public.jb_rw_mail_amb();

create or replace function public.jb_rw_mail_payout() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.state = 'pending' and new.state = 'paid' then
    perform public.jb_rw_mail((select user_id from public.jb_ambassadors where id = new.ambassador_id), null, 'payout_sent',
      jsonb_build_object('cents', new.amount_cents, 'method', new.method, 'period', new.period), 'payout_sent:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists jb_rw_mail_payout on public.jb_payouts;
create trigger jb_rw_mail_payout after update of state on public.jb_payouts for each row execute function public.jb_rw_mail_payout();

-- For the rewards-emails function (service role): what to send, and marking it sent. Rows older
-- than three days are left alone, so a long outage never ends in a burst of stale emails.
create or replace function public.jb_rw_outbox_next() returns table (id bigint, email text, kind text, data jsonb)
language sql stable security definer set search_path = public as $$
  select o.id, coalesce(o.to_email, u.email::text), o.kind, o.data from public.jb_rw_outbox o left join auth.users u on u.id = o.user_id
  where o.sent_at is null and o.error is null and o.created_at > now() - interval '3 days' and coalesce(o.to_email, u.email::text) is not null order by o.id limit 50 $$;
create or replace function public.jb_rw_outbox_done(p_id bigint, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update public.jb_rw_outbox set sent_at = case when p_error is null then now() end, error = p_error where id = p_id and sent_at is null $$;
revoke all on function public.jb_rw_mail(uuid, text, text, jsonb, text), public.jb_rw_mail_ledger(), public.jb_rw_mail_amb(), public.jb_rw_mail_payout(), public.jb_rw_outbox_next(), public.jb_rw_outbox_done(bigint, text) from public, anon, authenticated;
grant execute on function public.jb_rw_outbox_next(), public.jb_rw_outbox_done(bigint, text) to service_role;

-- ---------- the daily job ----------
-- Every day at 09:10 UTC: release what has cleared, send credits to billing, build payouts on the 1st.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule('jb-rewards') where exists (select 1 from cron.job where jobname = 'jb-rewards');
    perform cron.schedule('jb-rewards', '10 9 * * *', $job$
      select net.http_post(url := 'https://lstjgirrhyweokamvcid.supabase.co/functions/v1/rewards-cron',
        headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb);
    $job$);
  end if;
end $$;
