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
