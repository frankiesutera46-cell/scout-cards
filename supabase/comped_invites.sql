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
