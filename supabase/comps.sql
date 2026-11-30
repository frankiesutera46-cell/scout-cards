-- Free-forever list (by email). Add someone with:  insert into public.jb_comps (email) values ('coach@school.org');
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

insert into public.jb_comps (email, note) values ('danford.jacob.nelson@gmail.com', 'Added by Frankie 2026-11-30') on conflict (email) do nothing;
-- If they already have an account, switch it now.
update public.teams t set status = 'comped' from auth.users u where t.owner = u.id and lower(u.email) in (select email from public.jb_comps) and t.status = 'trialing';
