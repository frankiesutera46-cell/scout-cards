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
