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
