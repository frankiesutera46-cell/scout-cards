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
