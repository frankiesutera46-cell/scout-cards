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
