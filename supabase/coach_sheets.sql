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
