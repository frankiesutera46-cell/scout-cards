-- TEST DATABASE ONLY. Made by scripts/make_test_schema.py. Never run this on live (it stops itself if it finds Juice Box there).
do $$ begin if exists (select 1 from pg_class where relname='cards' and relnamespace='public'::regnamespace) then raise exception 'This database already has Juice Box in it. Stopping.'; end if; end $$;
-- TEST database only: the tables and buckets that were made by hand on live before the setup files existed.
-- Copied from the live structure 2026-12-19 (no rows).
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cards_data jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.cards enable row level security;
create policy "Users can view own cards" on public.cards for select using (auth.uid() = user_id);
create policy "Users can insert own cards" on public.cards for insert with check (auth.uid() = user_id);
create policy "Users can update own cards" on public.cards for update using (auth.uid() = user_id);
create policy "Users can delete own cards" on public.cards for delete using (auth.uid() = user_id);

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  game_name text,
  data jsonb not null,
  created_at timestamptz default now()
);
alter table public.shares enable row level security;
create policy "Anyone can read shares" on public.shares for select using (true);
create policy "Auth users can create shares" on public.shares for insert with check (auth.uid() = user_id);
create policy "Auth users can update own shares" on public.shares for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('playbooks', 'playbooks', false, 52428800, array['application/pdf']) on conflict (id) do nothing;
create policy "playbooks_read_own" on storage.objects for select using (bucket_id = 'playbooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "playbooks_insert_own" on storage.objects for insert with check (bucket_id = 'playbooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Auth users can delete own playbooks" on storage.objects for delete using (bucket_id = 'playbooks' and auth.uid()::text = (storage.foldername(name))[1]);

-- ===== playbook.sql =====
-- Juice Box Football: Playbook tab storage.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

-- 1) One playbook document per coach.
create table if not exists public.call_playbooks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{"calls":[]}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.call_playbooks enable row level security;

drop policy if exists "call_playbooks: own row" on public.call_playbooks;
create policy "call_playbooks: own row" on public.call_playbooks
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2) Private bucket for play card pictures. Each coach can only touch the folder named after their user id.
insert into storage.buckets (id, name, public)
values ('playbook-cards', 'playbook-cards', false)
on conflict (id) do nothing;

drop policy if exists "playbook-cards: own folder" on storage.objects;
create policy "playbook-cards: own folder" on storage.objects
  for all to authenticated
  using (bucket_id = 'playbook-cards' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'playbook-cards' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== billing.sql =====
-- Juice Box Football: plans, seats and the 7-day trial.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
--
-- One "team" per paying coach (the owner). The owner buys seats and invites coaches by email.
-- Stripe writes status / seats / renewal date through the stripe-webhook function (service role).
-- The app only reads its access through jb_access(); coaches never write billing fields.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users(id) on delete cascade,
  name text not null default '',
  status text not null default 'trialing',  -- trialing | active | past_due | canceled | comped
  trial_ends timestamptz not null default now() + interval '7 days',
  seats int not null default 1,
  current_period_end timestamptz,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  billing_interval text,  -- year | month
  created_at timestamptz not null default now()
);
alter table public.teams enable row level security;
alter table public.teams add column if not exists billing_interval text;

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  email text not null,
  user_id uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (team_id, email)
);
alter table public.team_members enable row level security;

-- Read-only from the browser: owners see their team and its members, members see their own row.
drop policy if exists "teams: owner or member reads" on public.teams;
drop policy if exists "teams: owner reads" on public.teams;
create policy "teams: owner reads" on public.teams for select to authenticated
  using (owner = auth.uid());  -- coaches on a team get their team's details through jb_access()
drop policy if exists "team_members: owner or self reads" on public.team_members;
create policy "team_members: owner or self reads" on public.team_members for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.teams t where t.id = team_members.team_id and t.owner = auth.uid()));

-- Free-forever list (by email). Add someone with:  
create table if not exists public.jb_comps (email text primary key, note text, created_at timestamptz not null default now());
alter table public.jb_comps enable row level security;  -- no browser access; only jb_access() reads it

-- Is a team allowed to edit right now? 7 days of grace when a renewal payment fails.
create or replace function public.jb_team_active(t public.teams) returns boolean
language sql stable as $$
  select case t.status
    when 'comped' then true
    when 'active' then true
    when 'trialing' then t.trial_ends > now()
    when 'past_due' then coalesce(t.current_period_end, now()) + interval '7 days' > now()
    else false end
$$;

-- Everything the app needs about the signed-in coach's plan, in one call.
-- First call for a new coach starts their 7-day trial. A coach who was invited by email is
-- linked to that team the first time they sign in.
create or replace function public.jb_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  own public.teams; mem public.teams; t public.teams; role text; used int;
begin
  if uid is null then return json_build_object('signedIn', false); end if;
  update public.team_members set user_id = uid, joined_at = coalesce(joined_at, now())
    where email = em and user_id is null;
  select * into mem from public.teams where status <> 'comped'
    and id in (select team_id from public.team_members where user_id = uid)
    order by public.jb_team_active(teams) desc, created_at limit 1;
  select * into own from public.teams where owner = uid;
  if own.id is null and (mem.id is null or not public.jb_team_active(mem)) then
    insert into public.teams (owner) values (uid) on conflict (owner) do nothing;
    select * into own from public.teams where owner = uid;
  end if;
  -- Free-forever list: anyone Frankie added by email gets a free account, now or whenever they sign up.
  if own.id is not null and own.status = 'trialing' and em <> '' and exists (select 1 from public.jb_comps c where c.email = em) then
    update public.teams set status = 'comped' where id = own.id returning * into own;
  end if;
  if mem.id is not null and public.jb_team_active(mem) and not (own.id is not null and public.jb_team_active(own) and own.status in ('active','comped')) then
    t := mem; role := 'coach';
  else
    t := own; role := 'owner';
  end if;
  select count(*) into used from public.team_members where team_id = t.id;
  return json_build_object(
    'signedIn', true, 'role', role, 'teamId', t.id, 'teamName', t.name,
    'status', t.status, 'active', public.jb_team_active(t),
    'trialEnds', t.trial_ends, 'periodEnd', t.current_period_end,
    'seats', t.seats, 'interval', t.billing_interval, 'used', used + 1, 'hasBilling', t.stripe_customer_id is not null,
    'ownerEmail', (select email from auth.users where id = t.owner),
    'members', case when role = 'owner' then coalesce((select json_agg(json_build_object('email', m.email, 'joined', m.joined_at is not null) order by m.invited_at) from public.team_members m where m.team_id = t.id), '[]'::json) else '[]'::json end
  );
end $$;

-- Owner invites a coach by email. Uses a seat; the trial allows up to 5 coaches so a staff can try it together.
create or replace function public.jb_invite(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; e text := lower(trim(p_email)); used int; cap int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  if t.status = 'comped' then raise exception 'Free forever covers just your account. Coaches you share Juice Box with get their own 7-day free trial.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'That is you'; end if;
  select count(*) into used from public.team_members where team_id = t.id;
  cap := case when t.status = 'trialing' then 5 else t.seats end;
  if used + 1 >= cap then raise exception 'All % seats are in use. Add seats to invite more coaches.', cap; end if;
  insert into public.team_members (team_id, email) values (t.id, e) on conflict do nothing;
  return public.jb_access();
end $$;

create or replace function public.jb_remove_member(p_email text) returns json
language plpgsql security definer set search_path = public as $$
begin
  delete from public.team_members where email = lower(trim(p_email))
    and team_id = (select id from public.teams where owner = auth.uid());
  return public.jb_access();
end $$;

create or replace function public.jb_set_team_name(p_name text) returns json
language plpgsql security definer set search_path = public as $$
begin
  update public.teams set name = left(trim(p_name), 80) where owner = auth.uid();
  return public.jb_access();
end $$;

revoke all on function public.jb_access(), public.jb_invite(text), public.jb_remove_member(text), public.jb_set_team_name(text) from public, anon;
grant execute on function public.jb_access(), public.jb_invite(text), public.jb_remove_member(text), public.jb_set_team_name(text) to authenticated;

-- Everyone who signed up before plans were switched on is free forever (Frankie included).
-- This runs only the first time (it leaves a marker), so running this file again never turns a
-- paying or trial account into a free one. Accounts created after the first run get the 7-day trial.
create table if not exists public.jb_launch (done_at timestamptz not null default now());
alter table public.jb_launch enable row level security;
do $$
begin
  if not exists (select 1 from public.jb_launch) then
    insert into public.teams (owner, status, seats)
      select id, 'comped', 1000 from auth.users
    on conflict (owner) do update set status = 'comped', seats = 1000;
    insert into public.jb_launch default values;
  end if;
end $$;
update public.teams set name = 'Corner Canyon'
  where name = '' and owner in (select id from auth.users where lower(email) = 'frankiesutera46@gmail.com');

-- ===== welcome.sql =====
-- Juice Box Football: welcome email bookkeeping. Run once after billing.sql. Safe to run again.
-- The welcome-email function sets welcomed_at so each new trial account gets the email once.
alter table public.teams add column if not exists welcomed_at timestamptz;
-- Early members (free forever) never get the trial welcome email.
update public.teams set welcomed_at = coalesce(welcomed_at, now()) where status = 'comped';

-- ===== comped_invites.sql =====
-- Free forever covers only the early member. Coaches they share Juice Box with get their own 7-day trial.
-- 1) Free-forever teams can't add staff.
create or replace function public.jb_invite(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; e text := lower(trim(p_email)); used int; cap int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  if t.status = 'comped' then raise exception 'Free forever covers just your account. Coaches you share Juice Box with get their own 7-day free trial.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'That is you'; end if;
  select count(*) into used from public.team_members where team_id = t.id;
  cap := case when t.status = 'trialing' then 5 else t.seats end;
  if used + 1 >= cap then raise exception 'All % seats are in use. Add seats to invite more coaches.', cap; end if;
  insert into public.team_members (team_id, email) values (t.id, e) on conflict do nothing;
  return public.jb_access();
end $$;

-- 2) Being listed on a free-forever team never gives access (belt and braces).
create or replace function public.jb_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  own public.teams; mem public.teams; t public.teams; role text; used int;
begin
  if uid is null then return json_build_object('signedIn', false); end if;
  update public.team_members set user_id = uid, joined_at = coalesce(joined_at, now())
    where email = em and user_id is null;
  select * into mem from public.teams where status <> 'comped'
    and id in (select team_id from public.team_members where user_id = uid)
    order by public.jb_team_active(teams) desc, created_at limit 1;
  select * into own from public.teams where owner = uid;
  if own.id is null and (mem.id is null or not public.jb_team_active(mem)) then
    insert into public.teams (owner) values (uid) on conflict (owner) do nothing;
    select * into own from public.teams where owner = uid;
  end if;
  if mem.id is not null and public.jb_team_active(mem) and not (own.id is not null and public.jb_team_active(own) and own.status in ('active','comped')) then
    t := mem; role := 'coach';
  else
    t := own; role := 'owner';
  end if;
  select count(*) into used from public.team_members where team_id = t.id;
  return json_build_object(
    'signedIn', true, 'role', role, 'teamId', t.id, 'teamName', t.name,
    'status', t.status, 'active', public.jb_team_active(t),
    'trialEnds', t.trial_ends, 'periodEnd', t.current_period_end,
    'seats', t.seats, 'used', used + 1, 'hasBilling', t.stripe_customer_id is not null,
    'ownerEmail', (select email from auth.users where id = t.owner),
    'members', case when role = 'owner' then coalesce((select json_agg(json_build_object('email', m.email, 'joined', m.joined_at is not null) order by m.invited_at) from public.team_members m where m.team_id = t.id), '[]'::json) else '[]'::json end
  );
end $$;

-- ===== plan_price.sql =====
-- Show what a coach pays on the Account tab: remember yearly vs monthly.
alter table public.teams add column if not exists billing_interval text;  -- year | month

create or replace function public.jb_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  own public.teams; mem public.teams; t public.teams; role text; used int;
begin
  if uid is null then return json_build_object('signedIn', false); end if;
  update public.team_members set user_id = uid, joined_at = coalesce(joined_at, now())
    where email = em and user_id is null;
  select * into mem from public.teams where status <> 'comped'
    and id in (select team_id from public.team_members where user_id = uid)
    order by public.jb_team_active(teams) desc, created_at limit 1;
  select * into own from public.teams where owner = uid;
  if own.id is null and (mem.id is null or not public.jb_team_active(mem)) then
    insert into public.teams (owner) values (uid) on conflict (owner) do nothing;
    select * into own from public.teams where owner = uid;
  end if;
  if mem.id is not null and public.jb_team_active(mem) and not (own.id is not null and public.jb_team_active(own) and own.status in ('active','comped')) then
    t := mem; role := 'coach';
  else
    t := own; role := 'owner';
  end if;
  select count(*) into used from public.team_members where team_id = t.id;
  return json_build_object(
    'signedIn', true, 'role', role, 'teamId', t.id, 'teamName', t.name,
    'status', t.status, 'active', public.jb_team_active(t),
    'trialEnds', t.trial_ends, 'periodEnd', t.current_period_end,
    'seats', t.seats, 'interval', t.billing_interval, 'used', used + 1, 'hasBilling', t.stripe_customer_id is not null,
    'ownerEmail', (select email from auth.users where id = t.owner),
    'members', case when role = 'owner' then coalesce((select json_agg(json_build_object('email', m.email, 'joined', m.joined_at is not null) order by m.invited_at) from public.team_members m where m.team_id = t.id), '[]'::json) else '[]'::json end
  );
end $$;

-- ===== trial_emails.sql =====
-- Trial reminder emails: remember who got which email, and run the sender every hour.
alter table public.teams add column if not exists reminder_sent_at timestamptz;
alter table public.teams add column if not exists ended_sent_at timestamptz;
-- Trials that already ended before this existed don't get a late "trial ended" email.
update public.teams set ended_sent_at = now() where status = 'trialing' and trial_ends < now() - interval '3 days' and ended_sent_at is null;






-- ===== comps.sql =====
-- Free-forever list (by email). Add someone with:  
create table if not exists public.jb_comps (email text primary key, note text, created_at timestamptz not null default now());
alter table public.jb_comps enable row level security;  -- no browser access; only jb_access() reads it

create or replace function public.jb_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  own public.teams; mem public.teams; t public.teams; role text; used int;
begin
  if uid is null then return json_build_object('signedIn', false); end if;
  update public.team_members set user_id = uid, joined_at = coalesce(joined_at, now())
    where email = em and user_id is null;
  select * into mem from public.teams where status <> 'comped'
    and id in (select team_id from public.team_members where user_id = uid)
    order by public.jb_team_active(teams) desc, created_at limit 1;
  select * into own from public.teams where owner = uid;
  if own.id is null and (mem.id is null or not public.jb_team_active(mem)) then
    insert into public.teams (owner) values (uid) on conflict (owner) do nothing;
    select * into own from public.teams where owner = uid;
  end if;
  -- Free-forever list: anyone Frankie added by email gets a free account, now or whenever they sign up.
  if own.id is not null and own.status = 'trialing' and em <> '' and exists (select 1 from public.jb_comps c where c.email = em) then
    update public.teams set status = 'comped' where id = own.id returning * into own;
  end if;
  if mem.id is not null and public.jb_team_active(mem) and not (own.id is not null and public.jb_team_active(own) and own.status in ('active','comped')) then
    t := mem; role := 'coach';
  else
    t := own; role := 'owner';
  end if;
  select count(*) into used from public.team_members where team_id = t.id;
  return json_build_object(
    'signedIn', true, 'role', role, 'teamId', t.id, 'teamName', t.name,
    'status', t.status, 'active', public.jb_team_active(t),
    'trialEnds', t.trial_ends, 'periodEnd', t.current_period_end,
    'seats', t.seats, 'interval', t.billing_interval, 'used', used + 1, 'hasBilling', t.stripe_customer_id is not null,
    'ownerEmail', (select email from auth.users where id = t.owner),
    'members', case when role = 'owner' then coalesce((select json_agg(json_build_object('email', m.email, 'joined', m.joined_at is not null) order by m.invited_at) from public.team_members m where m.team_id = t.id), '[]'::json) else '[]'::json end
  );
end $$;


-- If they already have an account, switch it now.
update public.teams t set status = 'comped' from auth.users u where t.owner = u.id and lower(u.email) in (select email from public.jb_comps) and t.status = 'trialing';

-- ===== leads.sql =====
-- Emails collected by the free resource library (juiceboxfootball.cc/resources/).
-- The browser may only add a row. Nobody can read, change or delete rows from the browser.
create table if not exists public.jb_leads (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' and length(email) <= 254),
  school text check (school is null or length(school) <= 120),
  role text check (role is null or role in ('Head coach','Defensive coordinator','Offensive coordinator','Position coach','Other')),
  source text not null default 'resources' check (length(source) <= 40),
  created_at timestamptz not null default now()
);
alter table public.jb_leads enable row level security;
drop policy if exists jb_leads_insert on public.jb_leads;
create policy jb_leads_insert on public.jb_leads for insert to anon, authenticated with check (true);
grant insert on public.jb_leads to anon, authenticated;
-- See the list:  select * from public.jb_leads order by created_at desc;

-- ===== processes.sql =====
-- Juice Box Football: weekly report, follow-up emails and the support inbox. Safe to run again.
-- Run once, after deploying the functions lead-emails, weekly-report and support (and redeploying trial-emails).

-- Day-3 check-in email: remember who got it.
alter table public.teams add column if not exists nudge_sent_at timestamptz;

-- Library sign-ups: remember who got the follow-up, and who asked to stop.
alter table public.jb_leads add column if not exists welcomed_at timestamptz;
alter table public.jb_leads add column if not exists unsub boolean not null default false;
-- Anyone who signed up before this existed does not get a late email.
update public.jb_leads set welcomed_at = now() where welcomed_at is null and created_at < now() - interval '1 hour';
-- To stop emailing someone:  update public.jb_leads set unsub = true where email = 'coach@school.org';

-- Support messages from the in-app box. Only the support function (service role) reads or writes this.
create table if not exists public.jb_support (
  id bigint generated always as identity primary key,
  email text not null, user_id uuid, message text not null, page text,
  created_at timestamptz not null default now()
);
alter table public.jb_support enable row level security;
-- See the list:  select created_at, email, message from public.jb_support order by created_at desc;

-- One row per weekly report sent, with the numbers in it.
create table if not exists public.jb_reports (
  id bigint generated always as identity primary key,
  sent_at timestamptz not null default now(), body jsonb not null
);
alter table public.jb_reports enable row level security;



-- Library follow-up: every hour at :41.


-- Weekly report: Mondays 13:43 UTC (6:43 am Mountain in winter, 7:43 am in summer).



-- ===== cards_history.sql =====
-- Daily history of each coach's library, kept for a week, so an overwritten library can be restored.
-- The copy saved is the row as it was BEFORE an update: the first update of a (UTC) day stores that
-- day's starting point, and any update that drops more than half the cards stores what it replaced.
create table if not exists public.cards_history (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  day date not null default current_date,
  kind text not null default 'daily',   -- 'daily' or 'drop-HH24MISS'
  cards int,
  cards_data jsonb not null,
  saved_at timestamptz not null default now(),
  unique (user_id, day, kind)
);
alter table public.cards_history enable row level security;
drop policy if exists "own history" on public.cards_history;
create policy "own history" on public.cards_history for select using (auth.uid() = user_id);

create or replace function public.jb_card_count(d jsonb) returns int language sql immutable as $$
  select coalesce(sum(case when jsonb_typeof(g->'cards')='array' then jsonb_array_length(g->'cards') else 0 end
                    + case when jsonb_typeof(g->'playDesigns')='array' then jsonb_array_length(g->'playDesigns') else 0 end),0)::int
  from jsonb_array_elements(case when jsonb_typeof(d->'games')='array' then d->'games' else '[]'::jsonb end) g
$$;

create or replace function public.jb_cards_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare oldn int; newn int;
begin
  if OLD.cards_data is null or OLD.cards_data::jsonb = NEW.cards_data::jsonb then return NEW; end if;
  oldn := public.jb_card_count(OLD.cards_data::jsonb);
  if not exists (select 1 from public.cards_history where user_id = OLD.user_id and day = current_date and kind = 'daily') then
    insert into public.cards_history (user_id, kind, cards, cards_data) values (OLD.user_id, 'daily', oldn, OLD.cards_data::jsonb) on conflict do nothing;
    delete from public.cards_history where user_id = OLD.user_id and day < current_date - 7;
  end if;
  if oldn >= 10 then
    newn := public.jb_card_count(NEW.cards_data::jsonb);
    if newn < oldn * 0.5 then
      insert into public.cards_history (user_id, kind, cards, cards_data) values (OLD.user_id, 'drop-' || to_char(now(), 'HH24MISS'), oldn, OLD.cards_data::jsonb) on conflict do nothing;
    end if;
  end if;
  return NEW;
exception when others then
  return NEW;  -- history must never block a save
end $$;

drop trigger if exists jb_cards_history on public.cards;
create trigger jb_cards_history before update on public.cards for each row execute function public.jb_cards_history();

-- Start the history with every library as it stands today.
insert into public.cards_history (user_id, kind, cards, cards_data)
  select distinct on (user_id) user_id, 'daily', public.jb_card_count(cards_data::jsonb), cards_data::jsonb from public.cards where cards_data is not null order by user_id, updated_at desc
  on conflict do nothing;

-- ===== rewards.sql =====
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
    
    null;
  end if;
end $$;

-- ===== plan_lock.sql =====
-- Server-side lock for ended plans. The app already stops saving when a plan has ended; this makes
-- the database refuse it too, so the lock does not depend on the browser.
-- Reading and exporting are untouched: an ended plan can still open and export everything.
-- Built to fail open: if anything here is unsure or errors, the save goes through.

-- Can this coach save right now? True when they own or belong to an active team, and true when
-- they have no team at all yet (a brand-new account whose trial has not been started).
create or replace function public.jb_user_can_save(uid uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare has_team boolean; ok boolean;
begin
  if uid is null then return true; end if;
  select exists (select 1 from public.teams t where t.owner = uid)
      or exists (select 1 from public.team_members m where m.user_id = uid) into has_team;
  if not has_team then return true; end if;
  select exists (select 1 from public.teams t where t.owner = uid and public.jb_team_active(t))
      or exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id
                 where m.user_id = uid and public.jb_team_active(t)) into ok;
  return coalesce(ok, true);
exception when others then
  return true;
end $$;
revoke all on function public.jb_user_can_save(uuid) from public, anon, authenticated;

create or replace function public.jb_cards_plan_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare blocked boolean := false;
begin
  begin
    -- Only a signed-in coach changing their library is checked. Dashboard, cron and service-role
    -- writes have no signed-in user and pass straight through.
    if auth.uid() is not null
       and OLD.cards_data::jsonb is distinct from NEW.cards_data::jsonb
       and not public.jb_user_can_save(OLD.user_id) then
      blocked := true;
    end if;
  exception when others then
    blocked := false;
  end;
  if blocked then
    raise exception 'JB_PLAN_ENDED' using hint = 'This plan has ended. Files can be opened and exported, but changes are not saved.';
  end if;
  return NEW;
end $$;

drop trigger if exists jb_cards_plan_lock on public.cards;
create trigger jb_cards_plan_lock before update on public.cards for each row execute function public.jb_cards_plan_lock();

-- ===== team_roles.sql =====
-- Juice Box Football: staff roles on the head coach's plays.
--
-- Until now every coach on a plan kept separate cards and could only be shown the head coach's
-- through a view-only link. This lets the head coach (the team owner) give a staff coach:
--   none    - his own plays only (how it has always worked; the default)
--   viewer  - can open the head coach's files and cards, read only
--   creator - viewer, plus make sheets and exports from them
-- Nobody but the owner ever writes the owner's library: a staff coach reads it through
-- jb_team_library(), which only returns data. Everything here is new; no existing function,
-- table rule or policy is changed.

alter table public.team_members add column if not exists role text not null default 'none';
alter table public.team_members drop constraint if exists team_members_role_ok;
alter table public.team_members add constraint team_members_role_ok check (role in ('none','viewer','creator'));

-- The owner's staff list with each coach's role.
create or replace function public.jb_team_roles() returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('email', m.email, 'role', m.role, 'joined', m.joined_at is not null) order by m.invited_at)
    from public.team_members m where m.team_id = t.id), '[]'::json);
end $$;

-- The owner sets one coach's role.
create or replace function public.jb_set_member_role(p_email text, p_role text) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; n int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  if p_role is null or p_role not in ('none','viewer','creator') then raise exception 'That is not a role'; end if;
  update public.team_members set role = p_role where team_id = t.id and email = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No coach with that email on your staff'; end if;
  return public.jb_team_roles();
end $$;

-- For a staff coach: the head coach's files and cards, if the head coach has let him see them.
-- p_meta = true returns only who and what role (no cards), so the app can offer the switch.
-- A coach must have signed in with the invited email (joined), hold viewer or creator, and the
-- team's plan must be active. Returns the cards only: never the owner's settings or branding.
create or replace function public.jb_team_library(p_meta boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); tid uuid; t public.teams; r text; g json; ts timestamptz;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select te.id, tm.role into tid, r
    from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = uid and tm.joined_at is not null and tm.role in ('viewer','creator')
      and te.status <> 'comped' and te.owner <> uid and public.jb_team_active(te)
    order by te.created_at limit 1;
  if tid is null then return json_build_object('ok', false); end if;
  select * into t from public.teams where id = tid;
  if p_meta then
    return json_build_object('ok', true, 'role', r, 'teamName', t.name, 'ownerEmail', (select email from auth.users where id = t.owner));
  end if;
  select (c.cards_data::json) -> 'games', c.updated_at into g, ts from public.cards c where c.user_id = t.owner order by c.updated_at desc nulls last limit 1;
  return json_build_object('ok', true, 'role', r, 'teamName', t.name, 'ownerEmail', (select email from auth.users where id = t.owner),
    'games', coalesce(g, '[]'::json), 'updatedAt', ts);
end $$;

revoke all on function public.jb_team_roles(), public.jb_set_member_role(text, text), public.jb_team_library(boolean) from public, anon;
grant execute on function public.jb_team_roles(), public.jb_set_member_role(text, text), public.jb_team_library(boolean) to authenticated;

-- ===== comp_staff.sql =====
-- Juice Box Football: staff seats on a free-forever account.
--
-- Free forever has always covered one coach: no staff list, and being listed on a free-forever
-- team gave nothing. This adds teams.staff_seats (0 for everyone, so nothing changes by itself).
-- A free-forever team with staff_seats above 0 can invite that many staff coaches; they are
-- covered by that account, and staff roles (team_roles.sql) work for them.
-- Turn it on for one account, by hand, in the SQL editor:
--   update public.teams set staff_seats = 10 where owner = (select id from auth.users where lower(email) = 'coach@school.org');
-- Three functions are replaced, each from the version that is live (jb_access from comps.sql,
-- jb_invite from comped_invites.sql, jb_team_library from team_roles.sql). The only changes are
-- the staff_seats checks and 'staffSeats' in what jb_access returns.

alter table public.teams add column if not exists staff_seats integer not null default 0;
alter table public.teams drop constraint if exists teams_staff_seats_ok;
alter table public.teams add constraint teams_staff_seats_ok check (staff_seats between 0 and 200);

create or replace function public.jb_access() returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  em text := lower(coalesce(auth.jwt() ->> 'email', ''));
  own public.teams; mem public.teams; t public.teams; role text; used int;
begin
  if uid is null then return json_build_object('signedIn', false); end if;
  update public.team_members set user_id = uid, joined_at = coalesce(joined_at, now())
    where email = em and user_id is null;
  select * into mem from public.teams where (status <> 'comped' or staff_seats > 0)
    and id in (select team_id from public.team_members where user_id = uid)
    order by public.jb_team_active(teams) desc, created_at limit 1;
  select * into own from public.teams where owner = uid;
  if own.id is null and (mem.id is null or not public.jb_team_active(mem)) then
    insert into public.teams (owner) values (uid) on conflict (owner) do nothing;
    select * into own from public.teams where owner = uid;
  end if;
  -- Free-forever list: anyone Frankie added by email gets a free account, now or whenever they sign up.
  if own.id is not null and own.status = 'trialing' and em <> '' and exists (select 1 from public.jb_comps c where c.email = em) then
    update public.teams set status = 'comped' where id = own.id returning * into own;
  end if;
  if mem.id is not null and public.jb_team_active(mem) and not (own.id is not null and public.jb_team_active(own) and own.status in ('active','comped')) then
    t := mem; role := 'coach';
  else
    t := own; role := 'owner';
  end if;
  select count(*) into used from public.team_members where team_id = t.id;
  return json_build_object(
    'signedIn', true, 'role', role, 'teamId', t.id, 'teamName', t.name,
    'status', t.status, 'active', public.jb_team_active(t),
    'trialEnds', t.trial_ends, 'periodEnd', t.current_period_end,
    'seats', t.seats, 'staffSeats', t.staff_seats, 'interval', t.billing_interval, 'used', used + 1, 'hasBilling', t.stripe_customer_id is not null,
    'ownerEmail', (select email from auth.users where id = t.owner),
    'members', case when role = 'owner' then coalesce((select json_agg(json_build_object('email', m.email, 'joined', m.joined_at is not null) order by m.invited_at) from public.team_members m where m.team_id = t.id), '[]'::json) else '[]'::json end
  );
end $$;

create or replace function public.jb_invite(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; e text := lower(trim(p_email)); used int; cap int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  if t.status = 'comped' and t.staff_seats <= 0 then raise exception 'Free forever covers just your account. Coaches you share Juice Box with get their own 7-day free trial.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'That is you'; end if;
  select count(*) into used from public.team_members where team_id = t.id;
  cap := case when t.status = 'trialing' then 5 when t.status = 'comped' then t.staff_seats + 1 else t.seats end;
  if used + 1 >= cap then
    if t.status = 'comped' then raise exception 'All % staff seats are in use.', t.staff_seats; end if;
    raise exception 'All % seats are in use. Add seats to invite more coaches.', cap;
  end if;
  insert into public.team_members (team_id, email) values (t.id, e) on conflict do nothing;
  return public.jb_access();
end $$;

create or replace function public.jb_team_library(p_meta boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); tid uuid; t public.teams; r text; g json; ts timestamptz;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select te.id, tm.role into tid, r
    from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = uid and tm.joined_at is not null and tm.role in ('viewer','creator')
      and (te.status <> 'comped' or te.staff_seats > 0) and te.owner <> uid and public.jb_team_active(te)
    order by te.created_at limit 1;
  if tid is null then return json_build_object('ok', false); end if;
  select * into t from public.teams where id = tid;
  if p_meta then
    return json_build_object('ok', true, 'role', r, 'teamName', t.name, 'ownerEmail', (select email from auth.users where id = t.owner));
  end if;
  select (c.cards_data::json) -> 'games', c.updated_at into g, ts from public.cards c where c.user_id = t.owner order by c.updated_at desc nulls last limit 1;
  return json_build_object('ok', true, 'role', r, 'teamName', t.name, 'ownerEmail', (select email from auth.users where id = t.owner),
    'games', coalesce(g, '[]'::json), 'updatedAt', ts);
end $$;

-- ===== team_playbook.sql =====
-- Juice Box Football: staff can look at the head coach's Playbook (read only).
--
-- team_roles.sql opened the head coach's files and cards to staff with a role. The Playbook is kept
-- somewhere else (call_playbooks, pictures in the playbook-cards bucket), so it needs its own door.
-- Everything here only reads. Nothing lets a staff coach change the head coach's playbook or pictures.
-- Needs team_roles.sql and comp_staff.sql first. No existing function or policy is changed.

-- Whose plays may this coach look at? The head coach's user id, or null. Same rule as
-- jb_team_library(): signed in with the invited email, role viewer or creator, plan active.
create or replace function public.jb_team_head() returns uuid
language sql stable security definer set search_path = public as $$
  select te.owner
    from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = auth.uid() and tm.joined_at is not null and tm.role in ('viewer','creator')
      and (te.status <> 'comped' or te.staff_seats > 0) and te.owner <> auth.uid() and public.jb_team_active(te)
    order by te.created_at limit 1
$$;

-- The head coach's playbook: calls on both sides. His share link id is left out.
create or replace function public.jb_team_playbook() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); h uuid; t public.teams; r text; d jsonb; ts timestamptz;
begin
  if uid is null then return json_build_object('ok', false); end if;
  h := public.jb_team_head();
  if h is null then return json_build_object('ok', false); end if;
  select * into t from public.teams where owner = h;
  select tm.role into r from public.team_members tm where tm.team_id = t.id and tm.user_id = uid;
  select (p.data::jsonb) - 'shareId', p.updated_at into d, ts from public.call_playbooks p where p.user_id = h;
  return json_build_object('ok', true, 'role', r, 'teamName', t.name,
    'ownerEmail', (select email from auth.users where id = h),
    'data', coalesce(d, '{"calls":[]}'::jsonb), 'updatedAt', ts);
end $$;

revoke all on function public.jb_team_head(), public.jb_team_playbook() from public, anon;
grant execute on function public.jb_team_head(), public.jb_team_playbook() to authenticated;

-- Pictures: staff with a role may read (never write or delete) the head coach's folder.
-- The existing "own folder" rule is untouched; this adds a second, read-only one beside it.
drop policy if exists "playbook-cards: staff read head coach" on storage.objects;
create policy "playbook-cards: staff read head coach" on storage.objects
  for select to authenticated
  using (bucket_id = 'playbook-cards' and (storage.foldername(name))[1] = (select public.jb_team_head())::text);

-- ===== coach_shares.sql =====
-- Juice Box Football: send plays to another coach.
--
-- A coach sends cards, a whole file, or playbook calls (with their sheets) to other coaches by
-- email. Each send is a frozen copy: it does not change when the sender edits or deletes his own.
-- The other coach finds it under "Shared with me" and can add it to his own library or playbook.
-- A head coach can stop his staff from sending outside the staff (teams.share_outside).
-- Everything here is new. No existing table, function or rule is changed. The table has no direct
-- access for the browser: every read and write goes through the functions below.

alter table public.teams add column if not exists share_outside boolean not null default true;

create table if not exists public.coach_shares (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_email text not null,
  to_user uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('cards','calls')),
  title text not null default '',
  note text not null default '',
  items integer not null default 0,
  payload jsonb not null,
  paths text[] not null default '{}',  -- playbook pictures this share lets the other coach read
  created_at timestamptz not null default now(),
  seen_at timestamptz, added_at timestamptz, removed_at timestamptz, revoked_at timestamptz, email_sent_at timestamptz
);
create index if not exists coach_shares_to_user on public.coach_shares (to_user, created_at desc);
create index if not exists coach_shares_to_email on public.coach_shares (to_email) where to_user is null;
create index if not exists coach_shares_from on public.coach_shares (from_user, created_at desc);
create index if not exists coach_shares_paths on public.coach_shares using gin (paths);
alter table public.coach_shares enable row level security;
revoke all on public.coach_shares from anon, authenticated;

-- The signed-in coach's own confirmed email (lower case), or ''.
create or replace function public.jb_my_email() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null), '')
$$;

-- Everyone on a staff with this coach: his own staff if he is a head coach, and the head coach
-- and other staff of any team he has joined.
create or replace function public.jb_share_staff(uid uuid) returns table (email text)
language sql stable security definer set search_path = public as $$
  select lower(m.email) from public.team_members m join public.teams t on t.id = m.team_id where t.owner = uid
  union
  select lower(m2.email) from public.team_members m join public.team_members m2 on m2.team_id = m.team_id
    where m.user_id = uid and m.joined_at is not null
  union
  select lower(u.email) from public.team_members m join public.teams t on t.id = m.team_id join auth.users u on u.id = t.owner
    where m.user_id = uid and m.joined_at is not null
$$;

-- May this coach send outside his staff? No only when a head coach whose staff he has joined
-- (on a plan that is running) has turned it off. A head coach himself always can.
create or replace function public.jb_share_outside_ok(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.team_members m join public.teams t on t.id = m.team_id
    where m.user_id = uid and m.joined_at is not null and t.owner <> uid
      and (t.status <> 'comped' or t.staff_seats > 0) and public.jb_team_active(t) and not t.share_outside)
$$;

-- What the Send window needs: who is on my staff, whether I may send outside it, and (for a head
-- coach) his own switch.
create or replace function public.jb_share_people() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); own public.teams;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into own from public.teams where owner = uid;
  return json_build_object('ok', true,
    'staff', coalesce((select json_agg(s.email order by s.email) from public.jb_share_staff(uid) s where s.email <> me), '[]'::json),
    'outside', public.jb_share_outside_ok(uid),
    'hasStaff', exists (select 1 from public.team_members m where m.team_id = own.id),
    'shareOutside', coalesce(own.share_outside, true));
end $$;

-- The head coach's switch.
create or replace function public.jb_set_share_outside(p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.teams set share_outside = coalesce(p_on, true) where owner = auth.uid();
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No team'; end if;
  return public.jb_share_people();
end $$;

-- Send. One row per coach it goes to. Limits: 10 coaches a send, 40 a day, about 2 MB, 80 pictures.
create or replace function public.jb_share_send(p_emails text[], p_kind text, p_title text, p_payload jsonb, p_note text default '', p_paths text[] default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); es text[]; e text; bad text; n int; today int; out_ok boolean;
  outsiders text; cnt int; res json; pth text;
begin
  if uid is null or me = '' then raise exception 'Sign in to send plays.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Sending plays needs an active plan.'; end if;
  if p_kind is null or p_kind not in ('cards','calls') then raise exception 'Nothing to send.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Nothing to send.'; end if;
  if p_kind = 'cards' then
    if jsonb_typeof(p_payload -> 'games') <> 'array' or jsonb_array_length(p_payload -> 'games') = 0 then raise exception 'Nothing to send.'; end if;
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(g -> 'cards') = 'array' then g -> 'cards' else '[]'::jsonb end)
      + jsonb_array_length(case when jsonb_typeof(g -> 'playDesigns') = 'array' then g -> 'playDesigns' else '[]'::jsonb end)), 0)
      into cnt from jsonb_array_elements(p_payload -> 'games') g;
  else
    if jsonb_typeof(p_payload -> 'calls') <> 'array' or jsonb_array_length(p_payload -> 'calls') = 0 then raise exception 'Nothing to send.'; end if;
    cnt := jsonb_array_length(p_payload -> 'calls');
  end if;
  if cnt = 0 then raise exception 'Nothing to send.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too much to send at once. Send fewer at a time.'; end if;
  p_paths := coalesce(p_paths, '{}');
  if coalesce(array_length(p_paths, 1), 0) > 80 then raise exception 'That is too many pictures to send at once. Send fewer calls at a time.'; end if;
  foreach pth in array p_paths loop
    if pth is null or position(uid::text || '/' in pth) <> 1 or pth like '%..%' then raise exception 'Those pictures are not yours to send.'; end if;
  end loop;

  select array_agg(distinct x) into es from (select lower(trim(v)) x from unnest(coalesce(p_emails, '{}')) v) q where x <> '' and x <> me;
  n := coalesce(array_length(es, 1), 0);
  if n = 0 then raise exception 'Add at least one coach to send to.'; end if;
  if n > 10 then raise exception 'Send to 10 coaches or fewer at a time.'; end if;
  select x into bad from unnest(es) x where x !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' limit 1;
  if bad is not null then raise exception '% does not look like an email address.', bad; end if;

  select count(*) into today from public.coach_shares where from_user = uid and created_at > now() - interval '24 hours';
  if today + n > 40 then raise exception 'That is the limit for one day (40 sends). Try again tomorrow.'; end if;

  out_ok := public.jb_share_outside_ok(uid);
  if not out_ok then
    select string_agg(x, ', ') into outsiders from unnest(es) x where x not in (select s.email from public.jb_share_staff(uid) s);
    if outsiders is not null then raise exception 'Your head coach has turned off sending outside the staff. Not on your staff: %', outsiders; end if;
  end if;

  with ins as (
    insert into public.coach_shares (from_user, to_email, to_user, kind, title, note, items, payload, paths)
    select uid, x, (select u.id from auth.users u where lower(u.email) = x and u.email_confirmed_at is not null limit 1),
      p_kind, left(trim(coalesce(p_title, '')), 120), left(trim(coalesce(p_note, '')), 500), cnt, p_payload, p_paths
    from unnest(es) x
    returning id, to_email, to_user)
  select json_agg(json_build_object('id', id, 'email', to_email, 'hasAccount', to_user is not null) order by to_email) into res from ins;
  return json_build_object('ok', true, 'sent', res);
end $$;

-- Shared with me: the list, without the plays themselves. Also picks up anything sent to my email
-- before I had an account.
create or replace function public.jb_share_inbox() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  if me <> '' then update public.coach_shares set to_user = uid where to_user is null and to_email = me; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, s.title, s.note, s.items, s.created_at as created, s.seen_at is not null as seen, s.added_at is not null as added,
      (select u.email from auth.users u where u.id = s.from_user) as "from",
      (select t.name from public.teams t where t.owner = s.from_user) as "fromTeam"
    from public.coach_shares s
    where s.to_user = uid and s.removed_at is null and s.revoked_at is null
    order by s.created_at desc limit 100) x), '[]'::json);
end $$;

-- Open one: the plays themselves. Marks it seen.
create or replace function public.jb_share_open(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.coach_shares;
begin
  if uid is null then return json_build_object('ok', false); end if;
  update public.coach_shares set seen_at = coalesce(seen_at, now())
    where id = p_id and to_user = uid and removed_at is null and revoked_at is null returning * into s;
  if s.id is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'id', s.id, 'kind', s.kind, 'title', s.title, 'note', s.note, 'items', s.items,
    'payload', s.payload, 'paths', s.paths, 'from', (select u.email from auth.users u where u.id = s.from_user));
end $$;

-- The coach it was sent to marks it added, or removes it from his list.
create or replace function public.jb_share_mark(p_id uuid, p_what text) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_what = 'added' then update public.coach_shares set added_at = coalesce(added_at, now()) where id = p_id and to_user = auth.uid();
  elsif p_what = 'removed' then update public.coach_shares set removed_at = now() where id = p_id and to_user = auth.uid();
  else raise exception 'Not something that can be done here'; end if;
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- What I have sent, and whether it was opened or added.
create or replace function public.jb_share_sent() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, s.title, s.items, s.to_email as "to", s.created_at as created, s.to_user is not null as "hasAccount",
      s.seen_at is not null as seen, s.added_at is not null as added, s.revoked_at is not null as revoked
    from public.coach_shares s where s.from_user = uid order by s.created_at desc limit 100) x), '[]'::json);
end $$;

-- Take one back: it leaves the other coach's list. Anything he already added to his own library stays his.
create or replace function public.jb_share_revoke(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.coach_shares set revoked_at = coalesce(revoked_at, now()) where id = p_id and from_user = auth.uid();
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Pictures: a coach may read (never change) a playbook picture named in a share sent to him.
create or replace function public.jb_share_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_shares s
    where s.to_user = auth.uid() and s.removed_at is null and s.revoked_at is null and s.paths @> array[p_name])
$$;

revoke all on function public.jb_my_email(), public.jb_share_staff(uuid), public.jb_share_outside_ok(uuid), public.jb_share_people(),
  public.jb_set_share_outside(boolean), public.jb_share_send(text[], text, text, jsonb, text, text[]), public.jb_share_inbox(),
  public.jb_share_open(uuid), public.jb_share_mark(uuid, text), public.jb_share_sent(), public.jb_share_revoke(uuid),
  public.jb_share_can_read(text) from public, anon, authenticated;
grant execute on function public.jb_share_people(), public.jb_set_share_outside(boolean),
  public.jb_share_send(text[], text, text, jsonb, text, text[]), public.jb_share_inbox(), public.jb_share_open(uuid),
  public.jb_share_mark(uuid, text), public.jb_share_sent(), public.jb_share_revoke(uuid), public.jb_share_can_read(text) to authenticated;

drop policy if exists "playbook-cards: read pictures shared with me" on storage.objects;
create policy "playbook-cards: read pictures shared with me" on storage.objects
  for select to authenticated
  using (bucket_id = 'playbook-cards' and public.jb_share_can_read(name));

-- ===== coach_network.sql =====
-- Juice Box Football: coach profiles, friends, and a directory coaches can choose to be in.
--
-- Coaches only. A profile is a name, school, role, state and a small picture (the team logo, or
-- initials). Nobody is listed in the directory unless he turns it on. Coaches become friends by
-- request and accept; friends show by name in the Send window. Any coach can block or report
-- another. The tables have no direct access from the browser: everything goes through the
-- functions below. Needs coach_shares.sql first.
-- Two functions from coach_shares.sql are replaced, each from the version that is live:
--   jb_share_send  - one added step: a share to a coach who blocked the sender is hidden from him
--   jb_share_inbox - two added fields: the sender's profile name and school
-- Nothing else that exists is changed.

create table if not exists public.coach_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  school text not null default '',
  role text not null default '',
  state text not null default '',
  color text not null default '',
  logo text not null default '',      -- small data: picture made in the browser from the team logo
  listed boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists coach_profiles_listed on public.coach_profiles (listed, updated_at desc) where listed;
create table if not exists public.coach_links (
  a uuid not null references auth.users(id) on delete cascade,   -- always the smaller id
  b uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('pending','accepted')),
  requested_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (a, b), check (a < b)
);
create index if not exists coach_links_b on public.coach_links (b);
create table if not exists public.coach_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists coach_blocks_blocked on public.coach_blocks (blocked);
create table if not exists public.coach_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now()
);
alter table public.coach_profiles enable row level security;
alter table public.coach_links enable row level security;
alter table public.coach_blocks enable row level security;
alter table public.coach_reports enable row level security;
revoke all on public.coach_profiles, public.coach_links, public.coach_blocks, public.coach_reports from anon, authenticated;

-- Is there a block between these two, either way?
create or replace function public.jb_blocked(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x))
$$;
-- How the signed-in coach stands with another: friend, sent (I asked), received (he asked), none.
create or replace function public.jb_relation(me uuid, other uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select case when l.status = 'accepted' then 'friend' when l.requested_by = me then 'sent' else 'received' end
    from public.coach_links l where l.a = least(me, other) and l.b = greatest(me, other)), 'none')
$$;
-- One coach as others see him. Never includes his email.
create or replace function public.jb_coach_card(p public.coach_profiles, me uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', p.user_id, 'name', p.name, 'school', p.school, 'role', p.role, 'state', p.state,
    'color', p.color, 'logo', p.logo, 'rel', public.jb_relation(me, p.user_id))
$$;

-- My own profile. Before I have saved one, the school is filled from my team name as a start.
create or replace function public.jb_profile_get() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.coach_profiles;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into p from public.coach_profiles where user_id = uid;
  if p.user_id is null then
    return json_build_object('ok', true, 'saved', false, 'name', '', 'role', '', 'state', '', 'color', '', 'logo', '', 'listed', false,
      'school', coalesce((select t.name from public.teams t where t.owner = uid), ''));
  end if;
  return json_build_object('ok', true, 'saved', true, 'name', p.name, 'school', p.school, 'role', p.role, 'state', p.state,
    'color', p.color, 'logo', p.logo, 'listed', p.listed);
end $$;

create or replace function public.jb_profile_save(p_name text, p_school text, p_role text, p_state text, p_color text, p_logo text, p_listed boolean)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60);
  lg text := coalesce(p_logo, ''); cl text := coalesce(p_color, ''); st text := upper(left(trim(coalesce(p_state, '')), 2));
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in to set up your profile.'; end if;
  if length(nm) < 2 then raise exception 'Add your name so other coaches know who you are.'; end if;
  if nm ~ '[<>]' or coalesce(p_school, '') ~ '[<>]' or coalesce(p_role, '') ~ '[<>]' then raise exception 'Names cannot contain < or >.'; end if;
  if lg <> '' and (length(lg) > 16000 or lg !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$') then lg := ''; end if;
  if cl !~ '^#[0-9a-fA-F]{6}$' then cl := ''; end if;
  if st !~ '^[A-Z]{2}$' then st := ''; end if;
  insert into public.coach_profiles (user_id, name, school, role, state, color, logo, listed, updated_at)
  values (uid, nm, left(trim(coalesce(p_school, '')), 80), left(trim(coalesce(p_role, '')), 40), st, cl, lg, coalesce(p_listed, false), now())
  on conflict (user_id) do update set name = excluded.name, school = excluded.school, role = excluded.role, state = excluded.state,
    color = excluded.color, logo = excluded.logo, listed = excluded.listed, updated_at = now();
  return public.jb_profile_get();
end $$;

-- Browse or search the directory: only coaches who chose to be listed, never me, never anyone
-- blocked either way. Up to 30 at a time. No emails.
create or replace function public.jb_coach_search(p_q text default '', p_state text default '') returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); q text := left(trim(coalesce(p_q, '')), 60); st text := upper(left(trim(coalesce(p_state, '')), 2));
begin
  if uid is null then return '[]'::json; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select json_agg(public.jb_coach_card(x, uid)) from (
    select p.* from public.coach_profiles p
    where p.listed and p.user_id <> uid and not public.jb_blocked(uid, p.user_id)
      and (q = '' or p.name ilike '%' || q || '%' or p.school ilike '%' || q || '%')
      and (st = '' or p.state = st)
    order by case when q = '' then null else lower(p.name) end, p.updated_at desc limit 30) x), '[]'::json);
end $$;

-- Friends, and requests waiting either way. Friends come with their email (that is who plays are sent to).
create or replace function public.jb_friends() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card(p, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json order by lower(p.name))
      from public.coach_links l join public.coach_profiles p on p.user_id = case when l.a = uid then l.b else l.a end join auth.users u on u.id = p.user_id
      where (l.a = uid or l.b = uid) and l.status = 'accepted' and not public.jb_blocked(uid, p.user_id)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card(p, uid) order by l.created_at desc)
      from public.coach_links l join public.coach_profiles p on p.user_id = l.requested_by
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, p.user_id)), '[]'::json),
    'outgoing', coalesce((select json_agg(public.jb_coach_card(p, uid) order by l.created_at desc)
      from public.coach_links l join public.coach_profiles p on p.user_id = case when l.a = uid then l.b else l.a end
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json));
end $$;

-- Ask a coach to be friends. He has to be listed, or to have already asked me (then this accepts).
-- I need a profile of my own first. Limits: 20 requests a day, 50 waiting at once.
create or replace function public.jb_friend_request(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  if public.jb_blocked(uid, p_user) then raise exception 'That coach is not available.'; end if;
  lo := least(uid, p_user); hi := greatest(uid, p_user);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'rel', public.jb_relation(uid, p_user));
  end if;
  if not exists (select 1 from public.coach_profiles where user_id = p_user and listed) then raise exception 'That coach is not available.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'rel', 'sent');
end $$;

-- Accept or decline a request that was sent to me.
create or replace function public.jb_friend_respond(p_user uuid, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if coalesce(p_accept, false) then
    update public.coach_links set status = 'accepted', accepted_at = now()
      where a = least(uid, p_user) and b = greatest(uid, p_user) and status = 'pending' and requested_by = p_user;
  else
    delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user) and status = 'pending' and requested_by = p_user;
  end if;
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Unfriend, or take back a request I sent.
create or replace function public.jb_friend_remove(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user) and (status = 'accepted' or requested_by = uid);
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Block: ends any friendship or request, hides each from the other, and hides anything he sends me.
create or replace function public.jb_coach_block(p_user uuid, p_on boolean default true) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid then raise exception 'That is you.'; end if;
  if coalesce(p_on, true) then
    insert into public.coach_blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
    delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user);
  else
    delete from public.coach_blocks where blocker = uid and blocked = p_user;
  end if;
  return json_build_object('ok', true);
end $$;

-- Report a coach to Juice Box. Kept for review; at most 10 a day from one coach.
create or replace function public.jb_coach_report(p_user uuid, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid or not exists (select 1 from auth.users where id = p_user) then raise exception 'That coach is not available.'; end if;
  select count(*) into n from public.coach_reports where reporter = uid and created_at > now() - interval '24 hours';
  if n >= 10 then raise exception 'That is the limit for one day.'; end if;
  insert into public.coach_reports (reporter, reported, reason) values (uid, p_user, left(trim(coalesce(p_reason, '')), 500));
  return json_build_object('ok', true);
end $$;

-- For the Send window: everyone I would likely send to, by name. Staff, friends, and coaches I have
-- traded plays with in the last 6 months. Never anyone blocked either way.
create or replace function public.jb_share_contacts() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('email', c.email, 'rel', c.rel, 'name', coalesce(p.name, ''), 'school', coalesce(p.school, ''),
      'role', coalesce(p.role, ''), 'color', coalesce(p.color, '')) order by c.ord, lower(coalesce(nullif(p.name, ''), c.email)))
    from (
      select distinct on (x.email) x.email, x.rel, x.ord from (
        select s.email, 'staff' as rel, 1 as ord from public.jb_share_staff(uid) s
        union all
        select lower(u.email), 'friend', 2 from public.coach_links l join auth.users u on u.id = case when l.a = uid then l.b else l.a end
          where (l.a = uid or l.b = uid) and l.status = 'accepted'
        union all
        select s.to_email, 'recent', 3 from public.coach_shares s where s.from_user = uid and s.created_at > now() - interval '180 days'
        union all
        select lower(u.email), 'recent', 3 from public.coach_shares s join auth.users u on u.id = s.from_user
          where s.to_user = uid and s.removed_at is null and s.created_at > now() - interval '180 days'
      ) x where x.email is not null and x.email <> me order by x.email, x.ord) c
    left join auth.users u on lower(u.email) = c.email
    left join public.coach_profiles p on p.user_id = u.id
    where u.id is null or not public.jb_blocked(uid, u.id)), '[]'::json);
end $$;

create or replace function public.jb_share_send(p_emails text[], p_kind text, p_title text, p_payload jsonb, p_note text default '', p_paths text[] default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); es text[]; e text; bad text; n int; today int; out_ok boolean;
  outsiders text; cnt int; res json; pth text;
begin
  if uid is null or me = '' then raise exception 'Sign in to send plays.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Sending plays needs an active plan.'; end if;
  if p_kind is null or p_kind not in ('cards','calls') then raise exception 'Nothing to send.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Nothing to send.'; end if;
  if p_kind = 'cards' then
    if jsonb_typeof(p_payload -> 'games') <> 'array' or jsonb_array_length(p_payload -> 'games') = 0 then raise exception 'Nothing to send.'; end if;
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(g -> 'cards') = 'array' then g -> 'cards' else '[]'::jsonb end)
      + jsonb_array_length(case when jsonb_typeof(g -> 'playDesigns') = 'array' then g -> 'playDesigns' else '[]'::jsonb end)), 0)
      into cnt from jsonb_array_elements(p_payload -> 'games') g;
  else
    if jsonb_typeof(p_payload -> 'calls') <> 'array' or jsonb_array_length(p_payload -> 'calls') = 0 then raise exception 'Nothing to send.'; end if;
    cnt := jsonb_array_length(p_payload -> 'calls');
  end if;
  if cnt = 0 then raise exception 'Nothing to send.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too much to send at once. Send fewer at a time.'; end if;
  p_paths := coalesce(p_paths, '{}');
  if coalesce(array_length(p_paths, 1), 0) > 80 then raise exception 'That is too many pictures to send at once. Send fewer calls at a time.'; end if;
  foreach pth in array p_paths loop
    if pth is null or position(uid::text || '/' in pth) <> 1 or pth like '%..%' then raise exception 'Those pictures are not yours to send.'; end if;
  end loop;

  select array_agg(distinct x) into es from (select lower(trim(v)) x from unnest(coalesce(p_emails, '{}')) v) q where x <> '' and x <> me;
  n := coalesce(array_length(es, 1), 0);
  if n = 0 then raise exception 'Add at least one coach to send to.'; end if;
  if n > 10 then raise exception 'Send to 10 coaches or fewer at a time.'; end if;
  select x into bad from unnest(es) x where x !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' limit 1;
  if bad is not null then raise exception '% does not look like an email address.', bad; end if;

  select count(*) into today from public.coach_shares where from_user = uid and created_at > now() - interval '24 hours';
  if today + n > 40 then raise exception 'That is the limit for one day (40 sends). Try again tomorrow.'; end if;

  out_ok := public.jb_share_outside_ok(uid);
  if not out_ok then
    select string_agg(x, ', ') into outsiders from unnest(es) x where x not in (select s.email from public.jb_share_staff(uid) s);
    if outsiders is not null then raise exception 'Your head coach has turned off sending outside the staff. Not on your staff: %', outsiders; end if;
  end if;

  with ins as (
    insert into public.coach_shares (from_user, to_email, to_user, kind, title, note, items, payload, paths)
    select uid, x, (select u.id from auth.users u where lower(u.email) = x and u.email_confirmed_at is not null limit 1),
      p_kind, left(trim(coalesce(p_title, '')), 120), left(trim(coalesce(p_note, '')), 500), cnt, p_payload, p_paths
    from unnest(es) x
    returning id, to_email, to_user)
  select json_agg(json_build_object('id', id, 'email', to_email, 'hasAccount', to_user is not null) order by to_email) into res from ins;
  -- A coach who has blocked the sender never sees it and gets no email. The sender is not told.
  update public.coach_shares s set removed_at = now(), email_sent_at = now()
    where s.from_user = uid and s.created_at = now() and s.to_user in (select b.blocker from public.coach_blocks b where b.blocked = uid);
  return json_build_object('ok', true, 'sent', res);
end $$;

create or replace function public.jb_share_inbox() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  if me <> '' then update public.coach_shares set to_user = uid where to_user is null and to_email = me; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, s.title, s.note, s.items, s.created_at as created, s.seen_at is not null as seen, s.added_at is not null as added,
      (select u.email from auth.users u where u.id = s.from_user) as "from",
      (select t.name from public.teams t where t.owner = s.from_user) as "fromTeam",
      (select p.name from public.coach_profiles p where p.user_id = s.from_user) as "fromName",
      (select p.school from public.coach_profiles p where p.user_id = s.from_user) as "fromSchool"
    from public.coach_shares s
    where s.to_user = uid and s.removed_at is null and s.revoked_at is null
    order by s.created_at desc limit 100) x), '[]'::json);
end $$;

revoke all on function public.jb_blocked(uuid, uuid), public.jb_relation(uuid, uuid), public.jb_coach_card(public.coach_profiles, uuid),
  public.jb_profile_get(), public.jb_profile_save(text, text, text, text, text, text, boolean), public.jb_coach_search(text, text),
  public.jb_friends(), public.jb_friend_request(uuid), public.jb_friend_respond(uuid, boolean), public.jb_friend_remove(uuid),
  public.jb_coach_block(uuid, boolean), public.jb_coach_report(uuid, text), public.jb_share_contacts() from public, anon, authenticated;
grant execute on function public.jb_profile_get(), public.jb_profile_save(text, text, text, text, text, text, boolean),
  public.jb_coach_search(text, text), public.jb_friends(), public.jb_friend_request(uuid), public.jb_friend_respond(uuid, boolean),
  public.jb_friend_remove(uuid), public.jb_coach_block(uuid, boolean), public.jb_coach_report(uuid, text), public.jb_share_contacts() to authenticated;

-- ===== coach_messages.sql =====
-- Juice Box Football: messages between friends, and adding a friend by email.
--
-- Coaches who are friends (coach_network.sql) can write to each other. Nobody else can: not a
-- stranger, not a coach whose request is still waiting, not anyone blocked. The table has no direct
-- access from the browser. Adding by email lets a coach ask someone who is not in the directory,
-- as long as he already knows that coach's email. Needs coach_network.sql first.
-- One function from coach_network.sql is replaced, from the version that is live:
--   jb_friends - also returns how many unread messages there are, and no longer leaves out a
--                friend who has not set up a profile yet
-- Nothing else that exists is changed.

create table if not exists public.coach_messages (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists coach_messages_pair on public.coach_messages (least(from_user, to_user), greatest(from_user, to_user), id desc);
create index if not exists coach_messages_unread on public.coach_messages (to_user) where read_at is null;
alter table public.coach_messages enable row level security;
revoke all on public.coach_messages from anon, authenticated;

create or replace function public.jb_are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_links l where l.a = least(x, y) and l.b = greatest(x, y) and l.status = 'accepted')
    and not public.jb_blocked(x, y)
$$;

-- One coach as another sees him, whether or not he has saved a profile. No email.
create or replace function public.jb_coach_card_of(other uuid, me uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', other, 'name', coalesce(p.name, ''), 'school', coalesce(p.school, ''), 'role', coalesce(p.role, ''),
    'state', coalesce(p.state, ''), 'color', coalesce(p.color, ''), 'logo', coalesce(p.logo, ''), 'rel', public.jb_relation(me, other))
  from (select 1) one left join public.coach_profiles p on p.user_id = other
$$;

-- Friends, requests waiting either way, and unread messages from friends.
create or replace function public.jb_friends() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json
        order by lower(coalesce(nullif((select p.name from public.coach_profiles p where p.user_id = f.other), ''), u.email)))
      from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
            where (l.a = uid or l.b = uid) and l.status = 'accepted') f join auth.users u on u.id = f.other
      where not public.jb_blocked(uid, f.other)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card_of(l.requested_by, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, l.requested_by)), '[]'::json),
    'outgoing', coalesce((select json_agg(public.jb_coach_card_of(case when l.a = uid then l.b else l.a end, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json),
    'unread', (select count(*) from public.coach_messages m where m.to_user = uid and m.read_at is null and public.jb_are_friends(uid, m.from_user)));
end $$;

-- Ask a coach to be friends by his email. He does not have to be in the directory. If he already
-- asked me, this accepts. Same limits as asking from the directory (20 a day, 50 waiting).
create or replace function public.jb_friend_request_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); e text := lower(trim(coalesce(p_email, ''))); other uuid; l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or me = '' then raise exception 'Sign in first.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address.'; end if;
  if e = me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  select u.id into other from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null limit 1;
  if other is null or public.jb_blocked(uid, other) then
    return json_build_object('ok', true, 'found', false);
  end if;
  lo := least(uid, other); hi := greatest(uid, other);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other));
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'found', true, 'rel', 'sent');
end $$;

-- Write to a friend. Up to 2,000 characters, 300 messages a day.
create or replace function public.jb_msg_send(p_user uuid, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text := trim(coalesce(p_body, '')); n int; m public.coach_messages;
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid or not public.jb_are_friends(uid, p_user) then raise exception 'You can only message coaches you are friends with.'; end if;
  if b = '' then raise exception 'Write something first.'; end if;
  if length(b) > 2000 then raise exception 'That message is too long. Keep it under 2,000 characters.'; end if;
  select count(*) into n from public.coach_messages where from_user = uid and created_at > now() - interval '24 hours';
  if n >= 300 then raise exception 'That is the limit for one day (300 messages). Try again tomorrow.'; end if;
  insert into public.coach_messages (from_user, to_user, body) values (uid, p_user, b) returning * into m;
  return json_build_object('ok', true, 'id', m.id, 'at', m.created_at);
end $$;

-- My conversations: every friend, newest conversation first, with the last line and how many are unread.
create or replace function public.jb_msg_threads() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(x.j order by x.last_at desc nulls last, x.nm) from (
    select (public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object(
        'last', left(lm.body, 140), 'lastAt', lm.created_at, 'lastMine', lm.from_user = uid,
        'unread', (select count(*) from public.coach_messages m where m.from_user = f.other and m.to_user = uid and m.read_at is null)))::json as j,
      lm.created_at as last_at, lower(coalesce((select p.name from public.coach_profiles p where p.user_id = f.other), '')) as nm
    from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
          where (l.a = uid or l.b = uid) and l.status = 'accepted') f
    left join lateral (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, f.other) and greatest(m.from_user, m.to_user) = greatest(uid, f.other)
      order by m.id desc limit 1) lm on true
    where not public.jb_blocked(uid, f.other)) x), '[]'::json);
end $$;

-- One conversation: the latest 60 messages (or the 60 before p_before), oldest first. Marks his as read.
create or replace function public.jb_msg_thread(p_user uuid, p_before bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); res json;
begin
  if uid is null or p_user is null or not public.jb_are_friends(uid, p_user) then return json_build_object('ok', false); end if;
  update public.coach_messages set read_at = now() where from_user = p_user and to_user = uid and read_at is null;
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'body', q.body, 'at', q.created_at, 'read', q.read_at is not null) order by q.id), '[]'::json) into res
    from (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, p_user) and greatest(m.from_user, m.to_user) = greatest(uid, p_user)
        and (p_before is null or m.id < p_before)
      order by m.id desc limit 60) q;
  return json_build_object('ok', true, 'coach', public.jb_coach_card_of(p_user, uid), 'messages', res);
end $$;

revoke all on function public.jb_are_friends(uuid, uuid), public.jb_coach_card_of(uuid, uuid), public.jb_friends(), public.jb_friend_request_email(text),
  public.jb_msg_send(uuid, text), public.jb_msg_threads(), public.jb_msg_thread(uuid, bigint) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text), public.jb_msg_send(uuid, text), public.jb_msg_threads(),
  public.jb_msg_thread(uuid, bigint) to authenticated;

-- ===== coach_invites.sql =====
-- Juice Box Football: emails for everything one coach's action tells another, each coach's say over
-- which he gets, and invites for coaches who are not on Juice Box yet.
--
-- Until now a friend request only showed inside the app, and adding an email with no account did
-- nothing. This keeps an invite for such an email (5 a day per coach, one per address ever), so
-- that a friend request is waiting when that coach signs up, and records when the email for a
-- request, invite, acceptance, message or staff invite went out so each is sent once, and keeps
-- each coach's choice of which emails he gets. The emails themselves are sent by the notify-email function. Needs coach_messages.sql first.
-- Two functions from coach_messages.sql are replaced, each from the version that is live:
--   jb_friend_request_email - an address with no account now gets an invite kept for it
--   jb_friends              - turns invites sent to my email into friend requests when I sign in
-- Nothing else that exists is changed.

create table if not exists public.coach_invites (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_email text not null,
  created_at timestamptz not null default now(),
  email_sent_at timestamptz,
  claimed_at timestamptz,
  unique (from_user, to_email)
);
create index if not exists coach_invites_to on public.coach_invites (to_email) where claimed_at is null;
alter table public.coach_invites enable row level security;
revoke all on public.coach_invites from anon, authenticated;
alter table public.coach_links add column if not exists notify_sent_at timestamptz;
alter table public.coach_links add column if not exists accept_notified_at timestamptz;
alter table public.coach_messages add column if not exists emailed_at timestamptz;
alter table public.team_members add column if not exists invite_emailed_at timestamptz;

-- Which emails a coach wants. No row means all of them. Read by the notify-email function.
create table if not exists public.coach_email_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  shares boolean not null default true,     -- a coach sent me plays
  requests boolean not null default true,   -- a coach asked to be friends
  accepted boolean not null default true,   -- a coach accepted my request
  messages boolean not null default true,   -- a friend sent me a message
  updated_at timestamptz not null default now()
);
alter table public.coach_email_prefs enable row level security;
revoke all on public.coach_email_prefs from anon, authenticated;

create or replace function public.jb_email_prefs_get() returns json
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then json_build_object('ok', false) else
    coalesce((select json_build_object('ok', true, 'shares', p.shares, 'requests', p.requests, 'accepted', p.accepted, 'messages', p.messages)
      from public.coach_email_prefs p where p.user_id = auth.uid()),
      json_build_object('ok', true, 'shares', true, 'requests', true, 'accepted', true, 'messages', true)) end
$$;
create or replace function public.jb_email_prefs_set(p_shares boolean, p_requests boolean, p_accepted boolean, p_messages boolean) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into public.coach_email_prefs (user_id, shares, requests, accepted, messages, updated_at)
  values (auth.uid(), coalesce(p_shares, true), coalesce(p_requests, true), coalesce(p_accepted, true), coalesce(p_messages, true), now())
  on conflict (user_id) do update set shares = excluded.shares, requests = excluded.requests, accepted = excluded.accepted, messages = excluded.messages, updated_at = now();
  return public.jb_email_prefs_get();
end $$;
revoke all on function public.jb_email_prefs_get(), public.jb_email_prefs_set(boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.jb_email_prefs_get(), public.jb_email_prefs_set(boolean, boolean, boolean, boolean) to authenticated;

create or replace function public.jb_friend_request_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); e text := lower(trim(coalesce(p_email, ''))); other uuid; l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or me = '' then raise exception 'Sign in first.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address.'; end if;
  if e = me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  select u.id into other from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null limit 1;
  if other is not null and public.jb_blocked(uid, other) then
    -- Looks the same to the sender as an address with no account. Nothing is saved or sent.
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  if other is null then
    -- No account yet: keep an invite, so a friend request is waiting if he signs up with that email.
    if exists (select 1 from public.coach_invites where from_user = uid and to_email = e) then
      return json_build_object('ok', true, 'found', false, 'invited', true, 'already', true);
    end if;
    select count(*) into n from public.coach_invites where from_user = uid and created_at > now() - interval '24 hours';
    if n >= 5 then raise exception 'That is the limit for one day (5 invites to coaches who are not on Juice Box yet). Try again tomorrow.'; end if;
    insert into public.coach_invites (from_user, to_email) values (uid, e);
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  lo := least(uid, other); hi := greatest(uid, other);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other), 'id', other);
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'found', true, 'rel', 'sent', 'id', other);
end $$;

create or replace function public.jb_friends() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return json_build_object('ok', false); end if;
  -- Invites sent to my email before I had an account become friend requests waiting for me.
  if me <> '' and exists (select 1 from public.coach_invites i where i.to_email = me and i.claimed_at is null) then
    insert into public.coach_links (a, b, status, requested_by)
      select least(i.from_user, uid), greatest(i.from_user, uid), 'pending', i.from_user
      from public.coach_invites i
      where i.to_email = me and i.claimed_at is null and i.from_user <> uid and not public.jb_blocked(uid, i.from_user)
    on conflict (a, b) do nothing;
    update public.coach_invites set claimed_at = now() where to_email = me and claimed_at is null;
  end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json
        order by lower(coalesce(nullif((select p.name from public.coach_profiles p where p.user_id = f.other), ''), u.email)))
      from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
            where (l.a = uid or l.b = uid) and l.status = 'accepted') f join auth.users u on u.id = f.other
      where not public.jb_blocked(uid, f.other)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card_of(l.requested_by, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, l.requested_by)), '[]'::json),
    'outgoing', coalesce((select json_agg(public.jb_coach_card_of(case when l.a = uid then l.b else l.a end, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json),
    'unread', (select count(*) from public.coach_messages m where m.to_user = uid and m.read_at is null and public.jb_are_friends(uid, m.from_user)));
end $$;

revoke all on function public.jb_friends(), public.jb_friend_request_email(text) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text) to authenticated;

-- ===== coach_request_email.sql =====
-- Juice Box Football: show a coach the email he typed on requests still waiting, and who he has invited.
--
-- A friend request made by typing an email now remembers that email, so the waiting list can show
-- it to the coach who typed it (a coach with no profile used to show only as "no profile yet").
-- A request made from the directory still never shows an email. The friends list also returns the
-- addresses a coach has invited that have no account yet. Needs coach_invites.sql first.
-- Two functions from coach_invites.sql are replaced, each from the version that is live:
--   jb_friend_request_email - remembers the typed email on the request
--   jb_friends              - returns that email on my own waiting requests, and my open invites
-- Nothing else that exists is changed.

alter table public.coach_links add column if not exists asked_email text;

-- Requests already waiting: one to a coach who is not in the directory can only have been made by
-- typing his email, so fill it in. Requests to listed coaches are left alone.
update public.coach_links l set asked_email = lower(u.email)
  from auth.users u
  where l.status = 'pending' and l.asked_email is null
    and u.id = case when l.requested_by = l.a then l.b else l.a end
    and not exists (select 1 from public.coach_profiles p where p.user_id = u.id and p.listed);

create or replace function public.jb_friend_request_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); e text := lower(trim(coalesce(p_email, ''))); other uuid; l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or me = '' then raise exception 'Sign in first.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address.'; end if;
  if e = me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  select u.id into other from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null limit 1;
  if other is not null and public.jb_blocked(uid, other) then
    -- Looks the same to the sender as an address with no account. Nothing is saved or sent.
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  if other is null then
    -- No account yet: keep an invite, so a friend request is waiting if he signs up with that email.
    if exists (select 1 from public.coach_invites where from_user = uid and to_email = e) then
      return json_build_object('ok', true, 'found', false, 'invited', true, 'already', true);
    end if;
    select count(*) into n from public.coach_invites where from_user = uid and created_at > now() - interval '24 hours';
    if n >= 5 then raise exception 'That is the limit for one day (5 invites to coaches who are not on Juice Box yet). Try again tomorrow.'; end if;
    insert into public.coach_invites (from_user, to_email) values (uid, e);
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  lo := least(uid, other); hi := greatest(uid, other);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    elsif l.status = 'pending' and l.requested_by = uid and l.asked_email is null then
      -- I asked him before and have now typed his email: remember it so my waiting list can show it.
      update public.coach_links set asked_email = e where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other), 'id', other);
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by, asked_email) values (lo, hi, 'pending', uid, e);
  return json_build_object('ok', true, 'found', true, 'rel', 'sent', 'id', other);
end $$;

create or replace function public.jb_friends() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return json_build_object('ok', false); end if;
  -- Invites sent to my email before I had an account become friend requests waiting for me.
  if me <> '' and exists (select 1 from public.coach_invites i where i.to_email = me and i.claimed_at is null) then
    insert into public.coach_links (a, b, status, requested_by)
      select least(i.from_user, uid), greatest(i.from_user, uid), 'pending', i.from_user
      from public.coach_invites i
      where i.to_email = me and i.claimed_at is null and i.from_user <> uid and not public.jb_blocked(uid, i.from_user)
    on conflict (a, b) do nothing;
    update public.coach_invites set claimed_at = now() where to_email = me and claimed_at is null;
  end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json
        order by lower(coalesce(nullif((select p.name from public.coach_profiles p where p.user_id = f.other), ''), u.email)))
      from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
            where (l.a = uid or l.b = uid) and l.status = 'accepted') f join auth.users u on u.id = f.other
      where not public.jb_blocked(uid, f.other)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card_of(l.requested_by, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, l.requested_by)), '[]'::json),
    -- A request I made by typing his email shows that email back to me. One made from the directory does not.
    'outgoing', coalesce((select json_agg((public.jb_coach_card_of(case when l.a = uid then l.b else l.a end, uid)::jsonb
        || case when l.asked_email is not null then jsonb_build_object('email', l.asked_email) else '{}'::jsonb end)::json order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json),
    -- Addresses I invited that have no account yet.
    'invited', coalesce((select json_agg(json_build_object('email', i.to_email, 'at', i.created_at, 'emailed', i.email_sent_at is not null) order by i.created_at desc)
      from public.coach_invites i where i.from_user = uid and i.claimed_at is null), '[]'::json),
    'unread', (select count(*) from public.coach_messages m where m.to_user = uid and m.read_at is null and public.jb_are_friends(uid, m.from_user)));
end $$;

revoke all on function public.jb_friends(), public.jb_friend_request_email(text) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text) to authenticated;

-- ===== coach_thread_shares.sql =====
-- Juice Box Football: plays sent between two friends show in their conversation.
--
-- One function from coach_messages.sql is replaced, from the version that is live:
--   jb_msg_thread - also returns the plays the two coaches have sent each other
-- Nothing is stored differently and nothing else is changed. A coach sees plays he sent (with
-- whether they were opened, added or taken back) and plays sent to him that are still on his list.
-- Needs coach_request_email.sql first.

create or replace function public.jb_msg_thread(p_user uuid, p_before bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); res json; sh json;
begin
  if uid is null or p_user is null or not public.jb_are_friends(uid, p_user) then return json_build_object('ok', false); end if;
  update public.coach_messages set read_at = now() where from_user = p_user and to_user = uid and read_at is null;
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'body', q.body, 'at', q.created_at, 'read', q.read_at is not null) order by q.id), '[]'::json) into res
    from (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, p_user) and greatest(m.from_user, m.to_user) = greatest(uid, p_user)
        and (p_before is null or m.id < p_before)
      order by m.id desc limit 60) q;
  -- Plays the two of us have sent each other (the latest 40), so they sit in the conversation.
  -- Mine show how they stand; his show only while they are still on my list.
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'kind', q.kind, 'title', q.title, 'note', q.note, 'items', q.items,
      'at', q.created_at, 'seen', q.seen_at is not null, 'added', q.added_at is not null, 'back', q.revoked_at is not null) order by q.created_at), '[]'::json) into sh
    from (select s.* from public.coach_shares s
      where (s.from_user = uid and s.to_user = p_user)
         or (s.from_user = p_user and s.to_user = uid and s.removed_at is null and s.revoked_at is null)
      order by s.created_at desc limit 40) q;
  return json_build_object('ok', true, 'coach', public.jb_coach_card_of(p_user, uid), 'messages', res, 'shares', sh);
end $$;

revoke all on function public.jb_msg_thread(uuid, bigint) from public, anon, authenticated;
grant execute on function public.jb_msg_thread(uuid, bigint) to authenticated;

-- ===== cards_one_row.sql =====
-- One library row per coach.
--
-- The app keeps a coach's whole library in one row of public.cards and saves with
-- "update ... where user_id = me". Nothing stopped a second row being created when two tabs made
-- their first save at the same moment (sign-up tab plus the tab the confirmation link opens), and
-- every later save then wrote the library twice. Applied live on 2026-12-15 (UTC): five accounts had
-- identical extra copies (six rows); they were removed and the rule below was added.
--
-- Safe to run again. It only removes a copy that is identical to the coach's oldest row, and stops
-- without changing anything if two rows for one coach differ.
do $$
declare left_ int;
begin
  with ranked as (
    select id, md5(cards_data::text) h,
           row_number() over (partition by user_id order by created_at, id) rn,
           first_value(md5(cards_data::text)) over (partition by user_id order by created_at, id) h1
    from public.cards where user_id is not null)
  delete from public.cards c using ranked r where c.id = r.id and r.rn > 1 and r.h = r.h1;
  select count(*) into left_ from (select user_id from public.cards where user_id is not null group by user_id having count(*) > 1) x;
  if left_ > 0 then raise exception 'duplicates that differ remain: %', left_; end if;
  create unique index if not exists cards_one_row_per_user on public.cards(user_id);
end $$;

-- ===== coach_push.sql =====
-- Juice Box Football: push notifications to a coach's phone.
--
-- A coach who turns notifications on (on a phone with Juice Box on its Home Screen) gets one when
-- another coach sends him plays, a message or a friend request, and when a coach says yes to his
-- request. This keeps which devices asked for them and records that each notification went out, so
-- each is sent once. The notifications themselves are sent by the notify-email function, next to the
-- email for the same thing. Needs coach_invites.sql first. Nothing that exists is changed: this only
-- adds two tables, four columns and two functions.

-- One row per device that turned notifications on. Only the functions below and the notify-email
-- function (service role) touch it.
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  fails int not null default 0
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- The key pair that signs every notification. Made once by the notify-email function the first time
-- it is needed, and read only by it (service role). No one else can read this table.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  pub text not null,
  priv jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

-- When the notification for each thing went out (null = not yet). Set by notify-email.
alter table public.coach_shares add column if not exists push_sent_at timestamptz;
alter table public.coach_links add column if not exists push_req_at timestamptz;
alter table public.coach_links add column if not exists push_acc_at timestamptz;
alter table public.coach_messages add column if not exists pushed_at timestamptz;

-- This device wants notifications. Only addresses of the real push services are accepted (Apple,
-- Google, Mozilla, Microsoft), so the sender can never be pointed at anything else. A device that
-- signs in as a different coach moves to that coach. At most 8 devices a coach; the oldest go.
create or replace function public.jb_push_sub(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  if p_endpoint is null or length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[A-Za-z0-9_./:%=?&+~-]+$'
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{86,88}$'
     or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{21,24}$' then
    return json_build_object('ok', false, 'error', 'bad');
  end if;
  insert into public.push_subs (user_id, endpoint, p256dh, auth, ua)
    values (uid, p_endpoint, p_p256dh, p_auth, left(coalesce(p_ua, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    ua = excluded.ua, seen_at = now(), fails = 0;
  delete from public.push_subs where user_id = uid and id not in (
    select id from public.push_subs where user_id = uid order by seen_at desc, id desc limit 8);
  return json_build_object('ok', true);
end $$;

-- This device no longer wants them (turned off in the app, or the coach signed out).
create or replace function public.jb_push_unsub(p_endpoint text)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  delete from public.push_subs where endpoint = p_endpoint and user_id = uid;
  return json_build_object('ok', true);
end $$;

revoke all on function public.jb_push_sub(text, text, text, text) from public, anon;
revoke all on function public.jb_push_unsub(text) from public, anon;
grant execute on function public.jb_push_sub(text, text, text, text) to authenticated;
grant execute on function public.jb_push_unsub(text) to authenticated;

notify pgrst, 'reload schema';

-- ===== coach_sheets.sql =====
-- Juice Box Football: sending what Create makes.
--
-- A coach can now send an install sheet, a call sheet, a play sheet, wristband cards or a Teaching
-- Card. The first four travel as the sheet itself (its plays and settings), so the coach who gets
-- one opens it in his own builder; a Teaching Card travels as the finished picture or video in the
-- sender's shared folder, which the storage rule from coach_shares.sql already lets the receiver read.
-- These are a third kind of share, 'sheet', next to 'cards' and 'calls'. Needs coach_network.sql.
-- Two functions are replaced, each from the version that is live (coach_network.sql):
--   jb_share_send  - accepts kind 'sheet' (a known tool, and a count of what it holds)
--   jb_share_inbox - also says which tool a sheet is for, so the list can name it
-- Nothing else changes: every limit, the staff-only switch and blocking work exactly as before.

do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.coach_shares'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' loop
    execute 'alter table public.coach_shares drop constraint ' || quote_ident(c);
  end loop;
  alter table public.coach_shares add constraint coach_shares_kind_check check (kind in ('cards','calls','sheet'));
end $$;

create or replace function public.jb_share_send(p_emails text[], p_kind text, p_title text, p_payload jsonb, p_note text default '', p_paths text[] default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); es text[]; e text; bad text; n int; today int; out_ok boolean;
  outsiders text; cnt int; res json; pth text;
begin
  if uid is null or me = '' then raise exception 'Sign in to send plays.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Sending plays needs an active plan.'; end if;
  if p_kind is null or p_kind not in ('cards','calls','sheet') then raise exception 'Nothing to send.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Nothing to send.'; end if;
  if p_kind = 'cards' then
    if jsonb_typeof(p_payload -> 'games') <> 'array' or jsonb_array_length(p_payload -> 'games') = 0 then raise exception 'Nothing to send.'; end if;
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(g -> 'cards') = 'array' then g -> 'cards' else '[]'::jsonb end)
      + jsonb_array_length(case when jsonb_typeof(g -> 'playDesigns') = 'array' then g -> 'playDesigns' else '[]'::jsonb end)), 0)
      into cnt from jsonb_array_elements(p_payload -> 'games') g;
  elsif p_kind = 'sheet' then
    -- Something made in Create. 'tool' says which builder opens it; 'count' is how many plays or calls it holds.
    if coalesce(p_payload ->> 'tool', '') not in ('install','callsheet','playsheet','wristband','teaching') then raise exception 'Nothing to send.'; end if;
    cnt := case when coalesce(p_payload ->> 'count', '') ~ '^[0-9]{1,4}$' then greatest(1, least(999, (p_payload ->> 'count')::int)) else 1 end;
  else
    if jsonb_typeof(p_payload -> 'calls') <> 'array' or jsonb_array_length(p_payload -> 'calls') = 0 then raise exception 'Nothing to send.'; end if;
    cnt := jsonb_array_length(p_payload -> 'calls');
  end if;
  if cnt = 0 then raise exception 'Nothing to send.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too much to send at once. Send fewer at a time.'; end if;
  p_paths := coalesce(p_paths, '{}');
  if coalesce(array_length(p_paths, 1), 0) > 80 then raise exception 'That is too many pictures to send at once. Send fewer calls at a time.'; end if;
  foreach pth in array p_paths loop
    if pth is null or position(uid::text || '/' in pth) <> 1 or pth like '%..%' then raise exception 'Those pictures are not yours to send.'; end if;
  end loop;

  select array_agg(distinct x) into es from (select lower(trim(v)) x from unnest(coalesce(p_emails, '{}')) v) q where x <> '' and x <> me;
  n := coalesce(array_length(es, 1), 0);
  if n = 0 then raise exception 'Add at least one coach to send to.'; end if;
  if n > 10 then raise exception 'Send to 10 coaches or fewer at a time.'; end if;
  select x into bad from unnest(es) x where x !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' limit 1;
  if bad is not null then raise exception '% does not look like an email address.', bad; end if;

  select count(*) into today from public.coach_shares where from_user = uid and created_at > now() - interval '24 hours';
  if today + n > 40 then raise exception 'That is the limit for one day (40 sends). Try again tomorrow.'; end if;

  out_ok := public.jb_share_outside_ok(uid);
  if not out_ok then
    select string_agg(x, ', ') into outsiders from unnest(es) x where x not in (select s.email from public.jb_share_staff(uid) s);
    if outsiders is not null then raise exception 'Your head coach has turned off sending outside the staff. Not on your staff: %', outsiders; end if;
  end if;

  with ins as (
    insert into public.coach_shares (from_user, to_email, to_user, kind, title, note, items, payload, paths)
    select uid, x, (select u.id from auth.users u where lower(u.email) = x and u.email_confirmed_at is not null limit 1),
      p_kind, left(trim(coalesce(p_title, '')), 120), left(trim(coalesce(p_note, '')), 500), cnt, p_payload, p_paths
    from unnest(es) x
    returning id, to_email, to_user)
  select json_agg(json_build_object('id', id, 'email', to_email, 'hasAccount', to_user is not null) order by to_email) into res from ins;
  -- A coach who has blocked the sender never sees it and gets no email. The sender is not told.
  update public.coach_shares s set removed_at = now(), email_sent_at = now()
    where s.from_user = uid and s.created_at = now() and s.to_user in (select b.blocker from public.coach_blocks b where b.blocked = uid);
  return json_build_object('ok', true, 'sent', res);
end $$;

create or replace function public.jb_share_inbox() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  if me <> '' then update public.coach_shares set to_user = uid where to_user is null and to_email = me; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, case when s.kind = 'sheet' then s.payload ->> 'tool' end as tool, s.title, s.note, s.items, s.created_at as created, s.seen_at is not null as seen, s.added_at is not null as added,
      (select u.email from auth.users u where u.id = s.from_user) as "from",
      (select t.name from public.teams t where t.owner = s.from_user) as "fromTeam",
      (select p.name from public.coach_profiles p where p.user_id = s.from_user) as "fromName",
      (select p.school from public.coach_profiles p where p.user_id = s.from_user) as "fromSchool"
    from public.coach_shares s
    where s.to_user = uid and s.removed_at is null and s.revoked_at is null
    order by s.created_at desc limit 100) x), '[]'::json);
end $$;

notify pgrst, 'reload schema';

-- ===== saved_sheets.sql =====
-- Juice Box Football: a coach's own saved sheets.
--
-- Create builds install sheets, call sheets, play sheets and wristband cards from the plays in a
-- coach's library, so a sheet changes when those plays change. This keeps a frozen copy of one,
-- exactly as it was when he tapped Save (or sent it to a coach), to open again later. Each copy holds
-- the sheet's own plays and settings, the same shape a sheet has when it is sent (coach_sheets.sql).
-- A new table and four functions. Nothing that exists is changed. Needs billing.sql (jb_user_can_save).

create table if not exists public.saved_sheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('install','callsheet','playsheet','wristband')),
  title text not null default '',
  items int not null default 1,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists saved_sheets_user on public.saved_sheets (user_id, created_at desc);
alter table public.saved_sheets enable row level security;
revoke all on public.saved_sheets from anon, authenticated;

-- Keep a copy. 200 a coach at most, 2 MB each; needs an active plan, like any other save.
create or replace function public.jb_saved_add(p_tool text, p_title text, p_payload jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int; cnt int; new_id uuid;
begin
  if uid is null then raise exception 'Sign in to save.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Saving needs an active plan.'; end if;
  if p_tool is null or p_tool not in ('install','callsheet','playsheet','wristband') then raise exception 'That cannot be saved.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or coalesce(p_payload ->> 'tool', '') <> p_tool then raise exception 'That cannot be saved.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too big to save. Put fewer plays on it.'; end if;
  select count(*) into n from public.saved_sheets where user_id = uid;
  if n >= 200 then raise exception 'You have 200 saved sheets, which is the limit. Delete some under Create, Saved, then save again.'; end if;
  cnt := case when coalesce(p_payload ->> 'count', '') ~ '^[0-9]{1,4}$' then greatest(1, least(999, (p_payload ->> 'count')::int)) else 1 end;
  insert into public.saved_sheets (user_id, tool, title, items, payload)
    values (uid, p_tool, left(trim(coalesce(p_title, '')), 120), cnt, p_payload) returning id into new_id;
  return json_build_object('ok', true, 'id', new_id);
end $$;

-- My saved sheets, newest first, without what is inside them.
create or replace function public.jb_saved_list() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', s.id, 'tool', s.tool, 'title', s.title, 'items', s.items, 'created', s.created_at) order by s.created_at desc)
    from public.saved_sheets s where s.user_id = uid), '[]'::json);
end $$;

-- One of mine, with everything in it.
create or replace function public.jb_saved_get(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.saved_sheets;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into r from public.saved_sheets where id = p_id and user_id = uid;
  if not found then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'id', r.id, 'tool', r.tool, 'title', r.title, 'items', r.items, 'created', r.created_at, 'payload', r.payload);
end $$;

create or replace function public.jb_saved_delete(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  delete from public.saved_sheets where id = p_id and user_id = uid;
  return json_build_object('ok', true);
end $$;

revoke all on function public.jb_saved_add(text, text, jsonb), public.jb_saved_list(), public.jb_saved_get(uuid), public.jb_saved_delete(uuid) from public, anon;
grant execute on function public.jb_saved_add(text, text, jsonb), public.jb_saved_list(), public.jb_saved_get(uuid), public.jb_saved_delete(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ===== team_files.sql =====
-- Juice Box Football: Team files. A shared space the whole staff works in.
--
-- Until now every coach saved one library of his own, and staff could only look at the head
-- coach's. Team files are a separate space that belongs to the team: not the head coach's library
-- and not any coach's own. The head coach chooses which coaches can change them; everyone else on
-- the staff can open them.
--
-- A team file is not saved as one block. Each card, and each other part of the file (its name, an
-- install sheet, a call sheet...), is its own small row, so two coaches working on different cards
-- never write over each other and a save sends only what changed.
--
-- A card one coach has open is his until he moves on or goes quiet for two minutes: nobody else's
-- change to that card is accepted while he holds it.
--
-- Everything here is new. No existing table, function or rule is changed, except one new column on
-- team_members (files_edit, off for everyone).

alter table public.team_members add column if not exists files_edit boolean not null default false;

create sequence if not exists public.team_files_rev;

create table if not exists public.team_files (
  id uuid primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  rev bigint not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists team_files_team_rev on public.team_files (team_id, rev);
alter table public.team_files enable row level security;  -- no browser access: only the functions below

create table if not exists public.team_file_parts (
  file_id uuid not null references public.team_files(id) on delete cascade,
  key text not null,            -- c:<id> a card, p:<id> a play design, m:<name> anything else in the file
  data jsonb,
  rev bigint not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (file_id, key)
);
create index if not exists team_file_parts_rev on public.team_file_parts (file_id, rev);
alter table public.team_file_parts enable row level security;

-- Who has which card open. Short-lived, so it is kept out of the write-ahead log.
create unlogged table if not exists public.team_file_locks (
  file_id uuid not null,
  key text not null,
  user_id uuid not null,
  at timestamptz not null default now(),
  primary key (file_id, key)
);
create index if not exists team_file_locks_user on public.team_file_locks (user_id);
alter table public.team_file_locks enable row level security;

-- Which team's files the signed-in coach works in, and whether he can change them.
-- A head coach with a staff list: his own team, and he can always change them while the plan is
-- active. A coach on a staff: that team; he can change them only if the head coach said so.
-- A coach with no staff and on no staff: none.
create or replace function public.jb_tf_ctx(out tid uuid, out can_edit boolean, out tname text, out is_owner boolean)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); t public.teams; fe boolean;
begin
  tid := null; can_edit := false; tname := ''; is_owner := false;
  if uid is null then return; end if;
  select * into t from public.teams where owner = uid;
  if t.id is not null and (t.status <> 'comped' or t.staff_seats > 0)
     and exists (select 1 from public.team_members m where m.team_id = t.id) then
    tid := t.id; tname := t.name; is_owner := true; can_edit := public.jb_team_active(t);
    return;
  end if;
  select te.* into t from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = uid and tm.joined_at is not null and te.owner <> uid
      and (te.status <> 'comped' or te.staff_seats > 0)
    order by public.jb_team_active(te) desc, te.created_at limit 1;
  if t.id is null then return; end if;
  select tm.files_edit into fe from public.team_members tm where tm.team_id = t.id and tm.user_id = uid limit 1;
  tid := t.id; tname := t.name; can_edit := coalesce(fe, false) and public.jb_team_active(t);
end $$;

create or replace function public.jb_tf_who(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(trim(p.name), '') from public.coach_profiles p where p.user_id = p_user),
    (select split_part(u.email, '@', 1) from auth.users u where u.id = p_user),
    'Another coach')
$$;

-- Is there a team space for this coach, and can he change it? Cheap: the app asks on sign-in.
create or replace function public.jb_tf_meta() returns json
language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'canEdit', c.can_edit, 'owner', c.is_owner, 'teamName', c.tname,
    'files', (select count(*) from public.team_files f where f.team_id = c.tid and f.deleted_at is null));
end $$;

-- Everything that changed in the team's files since p_since (0 = everything there is).
-- Naming the card on screen (p_file, p_key) with p_active = true also takes or keeps that card for
-- this coach; p_file and p_key both null lets go of whatever he held. A card he names while he has
-- been idle (p_active = false) is left to run out by itself after two minutes.
create or replace function public.jb_tf_pull(p_since bigint default 0, p_file uuid default null, p_key text default null, p_active boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare c record; uid uuid := auth.uid(); top bigint; lk json := null; holder uuid;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then return json_build_object('ok', false); end if;
  if p_file is null and p_key is null then
    delete from public.team_file_locks l where l.user_id = uid;
  elsif p_file is not null and p_key is not null and c.can_edit and p_active
        and exists (select 1 from public.team_files f where f.id = p_file and f.team_id = c.tid and f.deleted_at is null) then
    delete from public.team_file_locks l where l.user_id = uid and not (l.file_id = p_file and l.key = p_key);
    insert into public.team_file_locks as l (file_id, key, user_id, at) values (p_file, left(p_key, 80), uid, now())
      on conflict (file_id, key) do update set user_id = excluded.user_id, at = now()
      where (l.user_id = uid and l.at < now() - interval '20 seconds') or l.at < now() - interval '2 minutes';
  end if;
  if p_file is not null and p_key is not null then
    select l.user_id into holder from public.team_file_locks l
      where l.file_id = p_file and l.key = p_key and l.at > now() - interval '2 minutes';
    lk := case when holder is null then json_build_object('free', true)
               when holder = uid then json_build_object('mine', true)
               else json_build_object('who', public.jb_tf_who(holder)) end;
  end if;
  -- The newest change number is read first: anything saved after this line is simply sent again next time.
  select greatest(
      coalesce((select max(f.rev) from public.team_files f where f.team_id = c.tid), 0),
      coalesce((select max(p.rev) from public.team_file_parts p join public.team_files f on f.id = p.file_id where f.team_id = c.tid), 0))
    into top;
  return json_build_object('ok', true, 'canEdit', c.can_edit, 'owner', c.is_owner, 'teamName', c.tname, 'rev', top, 'lock', lk,
    'files', coalesce((select json_agg(json_build_object('id', f.id, 'del', f.deleted_at is not null, 'at', f.updated_at) order by f.created_at, f.id)
        from public.team_files f where f.team_id = c.tid and f.rev > p_since and (p_since > 0 or f.deleted_at is null)), '[]'::json),
    'parts', coalesce((select json_agg(json_build_object('f', p.file_id, 'k', p.key, 'd', p.data, 'del', p.deleted))
        from public.team_file_parts p join public.team_files f on f.id = p.file_id
        where f.team_id = c.tid and p.rev > p_since and (p_since > 0 or (not p.deleted and f.deleted_at is null))), '[]'::json),
    'locks', coalesce((select json_agg(json_build_object('f', l.file_id, 'k', l.key, 'who', public.jb_tf_who(l.user_id), 'mine', l.user_id = uid))
        from public.team_file_locks l join public.team_files f on f.id = l.file_id
        where f.team_id = c.tid and l.at > now() - interval '2 minutes'), '[]'::json));
end $$;

-- Save changes. p_ops is a list, done in order:
--   {"f": file}                    make the file (nothing happens if it is already there)
--   {"f": file, "del": true}       delete the file
--   {"f": file, "k": key, "d": x}  save one part
--   {"f": file, "k": key}          remove one part
-- A card another coach has open is not changed: it comes back under "refused" with his name.
create or replace function public.jb_tf_push(p_ops jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare c record; uid uuid := auth.uid(); op jsonb; f uuid; k text; d jsonb; holder uuid; refused jsonb := '[]'::jsonb; n int;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then raise exception 'JB_TF_NONE: There are no team files for this account.'; end if;
  if not c.can_edit then raise exception 'JB_TF_VIEW: You can open team files but not change them. Ask your head coach.'; end if;
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then raise exception 'Nothing to save'; end if;
  if jsonb_array_length(p_ops) > 4000 then raise exception 'Too many changes at once'; end if;
  -- One save at a time per team, so change numbers are handed out in the order saves land.
  perform pg_advisory_xact_lock(hashtextextended('jb_tf:' || c.tid::text, 0));
  for op in select * from jsonb_array_elements(p_ops) loop
    begin f := (op ->> 'f')::uuid; exception when others then f := null; end;
    k := op ->> 'k';
    if f is null then continue; end if;
    if k is null then
      if coalesce((op ->> 'del')::boolean, false) then
        update public.team_files set deleted_at = now(), updated_at = now(), rev = nextval('public.team_files_rev')
          where id = f and team_id = c.tid and deleted_at is null;
        delete from public.team_file_locks where file_id = f;
      else
        if not exists (select 1 from public.team_files where id = f) then
          select count(*) into n from public.team_files where team_id = c.tid and deleted_at is null;
          if n >= 500 then refused := refused || jsonb_build_object('f', f, 'why', 'full'); continue; end if;
          insert into public.team_files (id, team_id, rev, created_by) values (f, c.tid, nextval('public.team_files_rev'), uid);
        end if;
      end if;
      continue;
    end if;
    if length(k) > 80 or k !~ '^[cpm]:.+' then continue; end if;
    if not exists (select 1 from public.team_files where id = f and team_id = c.tid and deleted_at is null) then
      refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'gone'); continue;
    end if;
    if k like 'c:%' or k like 'p:%' then
      select l.user_id into holder from public.team_file_locks l
        where l.file_id = f and l.key = k and l.user_id <> uid and l.at > now() - interval '2 minutes';
      if holder is not null then
        refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'open', 'who', public.jb_tf_who(holder)); continue;
      end if;
    end if;
    d := op -> 'd';
    if d is null or jsonb_typeof(d) = 'null' then
      update public.team_file_parts set deleted = true, data = null, rev = nextval('public.team_files_rev'), updated_by = uid, updated_at = now()
        where file_id = f and key = k and not deleted;
    else
      if octet_length(d::text) > 3000000 then refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'big'); continue; end if;
      if not exists (select 1 from public.team_file_parts where file_id = f and key = k) then
        select count(*) into n from public.team_file_parts where file_id = f and not deleted;
        if n >= 3000 then refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'full'); continue; end if;
      end if;
      insert into public.team_file_parts as p (file_id, key, data, rev, updated_by) values (f, k, d, nextval('public.team_files_rev'), uid)
        on conflict (file_id, key) do update set data = excluded.data, rev = excluded.rev, updated_by = uid, updated_at = now(), deleted = false;
    end if;
    update public.team_files set updated_at = now() where id = f and updated_at < now() - interval '30 seconds';
  end loop;
  return json_build_object('ok', true, 'refused', refused);
end $$;

-- The head coach's staff list with who can change team files.
create or replace function public.jb_tf_staff() returns json
language plpgsql stable security definer set search_path = public as $$
declare t public.teams;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('email', m.email, 'edit', m.files_edit) order by m.invited_at)
    from public.team_members m where m.team_id = t.id), '[]'::json);
end $$;

-- The head coach lets one coach change team files, or takes that away.
create or replace function public.jb_tf_set_edit(p_email text, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; n int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  update public.team_members set files_edit = coalesce(p_on, false) where team_id = t.id and email = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No coach with that email on your staff'; end if;
  if not coalesce(p_on, false) then
    delete from public.team_file_locks l using public.team_members m
      where m.team_id = t.id and m.email = lower(trim(p_email)) and l.user_id = m.user_id;
  end if;
  return public.jb_tf_staff();
end $$;

revoke all on function public.jb_tf_ctx(), public.jb_tf_who(uuid), public.jb_tf_meta(), public.jb_tf_pull(bigint, uuid, text, boolean),
  public.jb_tf_push(jsonb), public.jb_tf_staff(), public.jb_tf_set_edit(text, boolean) from public, anon, authenticated;
grant execute on function public.jb_tf_meta(), public.jb_tf_pull(bigint, uuid, text, boolean), public.jb_tf_push(jsonb),
  public.jb_tf_staff(), public.jb_tf_set_edit(text, boolean) to authenticated;
revoke all on sequence public.team_files_rev from public, anon, authenticated;

-- ===== team_branding.sql =====
-- Juice Box Football: team branding for the whole staff.
--
-- Branding (team name, logo, color) is saved with each coach's own settings. Until now a coach on
-- a staff only ever saw his own. This lets a coach on a staff read the HEAD COACH's branding, so
-- every sheet and card off the staff looks the same.
--
-- One new read-only function. Nothing is stored, no table changes, and nobody's settings are
-- touched. Only the four branding fields are handed over: never the rest of the head coach's
-- settings, and never his plays.

create or replace function public.jb_team_branding() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); t public.teams; b jsonb;
begin
  if uid is null then return json_build_object('ok', false); end if;
  -- A head coach with a staff uses his own branding.
  if exists (select 1 from public.teams o join public.team_members m on m.team_id = o.id where o.owner = uid) then
    return json_build_object('ok', false);
  end if;
  select te.* into t from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = uid and tm.joined_at is not null and te.owner <> uid
      and (te.status <> 'comped' or te.staff_seats > 0) and public.jb_team_active(te)
    order by te.created_at limit 1;
  if t.id is null then return json_build_object('ok', false); end if;
  select (c.cards_data::jsonb) -> 'settings' -> 'branding' into b from public.cards c where c.user_id = t.owner limit 1;
  if b is null or jsonb_typeof(b) <> 'object'
     or (coalesce(b ->> 'teamName', '') = '' and coalesce(b ->> 'logoUrl', '') = '' and coalesce(b ->> 'logoData', '') = '') then
    return json_build_object('ok', true, 'branding', null);  -- the head coach has not set any yet
  end if;
  return json_build_object('ok', true, 'branding', json_build_object(
    'teamName', coalesce(b ->> 'teamName', ''), 'logoUrl', coalesce(b ->> 'logoUrl', ''),
    'logoData', coalesce(b ->> 'logoData', ''), 'primaryColor', coalesce(b ->> 'primaryColor', '')));
end $$;

revoke all on function public.jb_team_branding() from public, anon, authenticated;
grant execute on function public.jb_team_branding() to authenticated;

-- ===== staff_view.sql =====
-- Juice Box Football: the staffs a coach is on, for his Account window.
-- A coach can be on a head coach's staff and still have an account of his own (free forever, a trial, a plan).
-- jb_access() then answers as the owner of his own account, so the Account window never showed the staff.
-- This lists every staff he has joined: the head coach first, then the other coaches, with names where
-- they have filled in their profile. Read only. Only staffs he is on; nothing for anyone else.
create or replace function public.jb_my_staffs() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((
    select json_agg(json_build_object(
      'teamName', t.name,
      'ownerEmail', ou.email,
      'ownerName', coalesce(op.name, ''),
      'myRole', me.role,
      'members', coalesce((
        select json_agg(json_build_object(
          'email', m.email,
          'name', coalesce(mp.name, ''),
          'joined', m.joined_at is not null,
          'me', m.user_id = uid
        ) order by m.invited_at)
        from public.team_members m left join public.coach_profiles mp on mp.user_id = m.user_id
        where m.team_id = t.id), '[]'::json)
    ) order by me.joined_at)
    from public.team_members me
    join public.teams t on t.id = me.team_id
    join auth.users ou on ou.id = t.owner
    left join public.coach_profiles op on op.user_id = t.owner
    where me.user_id = uid and me.joined_at is not null and t.owner <> uid
  ), '[]'::json);
end $$;
revoke all on function public.jb_my_staffs() from public, anon;
grant execute on function public.jb_my_staffs() to authenticated;

-- ===== coach_scripts.sql =====
-- Practice scripts can be sent to a coach like the other sheets made in Create.
-- The only change from coach_sheets.sql: jb_share_send also accepts the tool 'script'.
-- Safe to run again.

create or replace function public.jb_share_send(p_emails text[], p_kind text, p_title text, p_payload jsonb, p_note text default '', p_paths text[] default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); es text[]; e text; bad text; n int; today int; out_ok boolean;
  outsiders text; cnt int; res json; pth text;
begin
  if uid is null or me = '' then raise exception 'Sign in to send plays.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Sending plays needs an active plan.'; end if;
  if p_kind is null or p_kind not in ('cards','calls','sheet') then raise exception 'Nothing to send.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Nothing to send.'; end if;
  if p_kind = 'cards' then
    if jsonb_typeof(p_payload -> 'games') <> 'array' or jsonb_array_length(p_payload -> 'games') = 0 then raise exception 'Nothing to send.'; end if;
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(g -> 'cards') = 'array' then g -> 'cards' else '[]'::jsonb end)
      + jsonb_array_length(case when jsonb_typeof(g -> 'playDesigns') = 'array' then g -> 'playDesigns' else '[]'::jsonb end)), 0)
      into cnt from jsonb_array_elements(p_payload -> 'games') g;
  elsif p_kind = 'sheet' then
    -- Something made in Create. 'tool' says which builder opens it; 'count' is how many plays or calls it holds.
    if coalesce(p_payload ->> 'tool', '') not in ('install','callsheet','playsheet','wristband','teaching','script') then raise exception 'Nothing to send.'; end if;
    cnt := case when coalesce(p_payload ->> 'count', '') ~ '^[0-9]{1,4}$' then greatest(1, least(999, (p_payload ->> 'count')::int)) else 1 end;
  else
    if jsonb_typeof(p_payload -> 'calls') <> 'array' or jsonb_array_length(p_payload -> 'calls') = 0 then raise exception 'Nothing to send.'; end if;
    cnt := jsonb_array_length(p_payload -> 'calls');
  end if;
  if cnt = 0 then raise exception 'Nothing to send.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too much to send at once. Send fewer at a time.'; end if;
  p_paths := coalesce(p_paths, '{}');
  if coalesce(array_length(p_paths, 1), 0) > 80 then raise exception 'That is too many pictures to send at once. Send fewer calls at a time.'; end if;
  foreach pth in array p_paths loop
    if pth is null or position(uid::text || '/' in pth) <> 1 or pth like '%..%' then raise exception 'Those pictures are not yours to send.'; end if;
  end loop;

  select array_agg(distinct x) into es from (select lower(trim(v)) x from unnest(coalesce(p_emails, '{}')) v) q where x <> '' and x <> me;
  n := coalesce(array_length(es, 1), 0);
  if n = 0 then raise exception 'Add at least one coach to send to.'; end if;
  if n > 10 then raise exception 'Send to 10 coaches or fewer at a time.'; end if;
  select x into bad from unnest(es) x where x !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' limit 1;
  if bad is not null then raise exception '% does not look like an email address.', bad; end if;

  select count(*) into today from public.coach_shares where from_user = uid and created_at > now() - interval '24 hours';
  if today + n > 40 then raise exception 'That is the limit for one day (40 sends). Try again tomorrow.'; end if;

  out_ok := public.jb_share_outside_ok(uid);
  if not out_ok then
    select string_agg(x, ', ') into outsiders from unnest(es) x where x not in (select s.email from public.jb_share_staff(uid) s);
    if outsiders is not null then raise exception 'Your head coach has turned off sending outside the staff. Not on your staff: %', outsiders; end if;
  end if;

  with ins as (
    insert into public.coach_shares (from_user, to_email, to_user, kind, title, note, items, payload, paths)
    select uid, x, (select u.id from auth.users u where lower(u.email) = x and u.email_confirmed_at is not null limit 1),
      p_kind, left(trim(coalesce(p_title, '')), 120), left(trim(coalesce(p_note, '')), 500), cnt, p_payload, p_paths
    from unnest(es) x
    returning id, to_email, to_user)
  select json_agg(json_build_object('id', id, 'email', to_email, 'hasAccount', to_user is not null) order by to_email) into res from ins;
  -- A coach who has blocked the sender never sees it and gets no email. The sender is not told.
  update public.coach_shares s set removed_at = now(), email_sent_at = now()
    where s.from_user = uid and s.created_at = now() and s.to_user in (select b.blocker from public.coach_blocks b where b.blocked = uid);
  return json_build_object('ok', true, 'sent', res);
end $$;

-- ===== week_files.sql =====
-- Game week files: a file a coach attaches to a week kept in Team files is readable by the rest of the staff.
-- Files sit in the playbook-cards bucket under <uploader>/tfweek/<id>/<name>. The uploader's own-folder rule already
-- lets him read, write and delete them; this adds a read-only rule for the other coaches on the same staff.
-- Files attached to a week in a coach's own library (<uploader>/week/...) are not covered: those stay his alone.
-- Safe to run again.

create or replace function public.jb_week_file_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select (storage.foldername(p_name))[2] = 'tfweek' and exists (
    select 1 from public.teams te
    where public.jb_team_active(te)
      and (te.owner = auth.uid()
           or exists (select 1 from public.team_members m where m.team_id = te.id and m.user_id = auth.uid() and m.joined_at is not null))
      and (te.owner::text = (storage.foldername(p_name))[1]
           or exists (select 1 from public.team_members m2 where m2.team_id = te.id and m2.joined_at is not null and m2.user_id::text = (storage.foldername(p_name))[1])))
$$;
revoke all on function public.jb_week_file_can_read(text) from public, anon;
grant execute on function public.jb_week_file_can_read(text) to authenticated;

drop policy if exists "playbook-cards: staff read week files" on storage.objects;
create policy "playbook-cards: staff read week files" on storage.objects
  for select to authenticated
  using (bucket_id = 'playbook-cards' and public.jb_week_file_can_read(name));

