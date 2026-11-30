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

-- Free-forever list (by email). Add someone with:  insert into public.jb_comps (email) values ('coach@school.org');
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
