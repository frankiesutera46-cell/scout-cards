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
