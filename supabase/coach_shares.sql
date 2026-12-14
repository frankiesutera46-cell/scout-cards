-- Juice Box Football: send plays to another coach.
--
-- A coach sends cards, a whole file, or playbook calls (with their sheets) to other coaches by
-- email. Each send is a frozen copy: it does not change when the sender edits or deletes his own.
-- The other coach finds it under "Shared with me" and can add it to his own library or playbook.
-- A head coach can stop his staff from sending outside the staff (teams.share_outside).
-- Everything here is new. No existing table, function or rule is changed. The table has no direct
-- access for the browser: every read and write goes through the functions below.

alter table public.teams add column if not exists share_outside boolean not null default true;

create table if not exists public.coach_shares (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_email text not null,
  to_user uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('cards','calls')),
  title text not null default '',
  note text not null default '',
  items integer not null default 0,
  payload jsonb not null,
  paths text[] not null default '{}',  -- playbook pictures this share lets the other coach read
  created_at timestamptz not null default now(),
  seen_at timestamptz, added_at timestamptz, removed_at timestamptz, revoked_at timestamptz, email_sent_at timestamptz
);
create index if not exists coach_shares_to_user on public.coach_shares (to_user, created_at desc);
create index if not exists coach_shares_to_email on public.coach_shares (to_email) where to_user is null;
create index if not exists coach_shares_from on public.coach_shares (from_user, created_at desc);
create index if not exists coach_shares_paths on public.coach_shares using gin (paths);
alter table public.coach_shares enable row level security;
revoke all on public.coach_shares from anon, authenticated;

-- The signed-in coach's own confirmed email (lower case), or ''.
create or replace function public.jb_my_email() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null), '')
$$;

-- Everyone on a staff with this coach: his own staff if he is a head coach, and the head coach
-- and other staff of any team he has joined.
create or replace function public.jb_share_staff(uid uuid) returns table (email text)
language sql stable security definer set search_path = public as $$
  select lower(m.email) from public.team_members m join public.teams t on t.id = m.team_id where t.owner = uid
  union
  select lower(m2.email) from public.team_members m join public.team_members m2 on m2.team_id = m.team_id
    where m.user_id = uid and m.joined_at is not null
  union
  select lower(u.email) from public.team_members m join public.teams t on t.id = m.team_id join auth.users u on u.id = t.owner
    where m.user_id = uid and m.joined_at is not null
$$;

-- May this coach send outside his staff? No only when a head coach whose staff he has joined
-- (on a plan that is running) has turned it off. A head coach himself always can.
create or replace function public.jb_share_outside_ok(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.team_members m join public.teams t on t.id = m.team_id
    where m.user_id = uid and m.joined_at is not null and t.owner <> uid
      and (t.status <> 'comped' or t.staff_seats > 0) and public.jb_team_active(t) and not t.share_outside)
$$;

-- What the Send window needs: who is on my staff, whether I may send outside it, and (for a head
-- coach) his own switch.
create or replace function public.jb_share_people() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); own public.teams;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into own from public.teams where owner = uid;
  return json_build_object('ok', true,
    'staff', coalesce((select json_agg(s.email order by s.email) from public.jb_share_staff(uid) s where s.email <> me), '[]'::json),
    'outside', public.jb_share_outside_ok(uid),
    'hasStaff', exists (select 1 from public.team_members m where m.team_id = own.id),
    'shareOutside', coalesce(own.share_outside, true));
end $$;

-- The head coach's switch.
create or replace function public.jb_set_share_outside(p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.teams set share_outside = coalesce(p_on, true) where owner = auth.uid();
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No team'; end if;
  return public.jb_share_people();
end $$;

-- Send. One row per coach it goes to. Limits: 10 coaches a send, 40 a day, about 2 MB, 80 pictures.
create or replace function public.jb_share_send(p_emails text[], p_kind text, p_title text, p_payload jsonb, p_note text default '', p_paths text[] default '{}')
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); es text[]; e text; bad text; n int; today int; out_ok boolean;
  outsiders text; cnt int; res json; pth text;
begin
  if uid is null or me = '' then raise exception 'Sign in to send plays.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Sending plays needs an active plan.'; end if;
  if p_kind is null or p_kind not in ('cards','calls') then raise exception 'Nothing to send.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Nothing to send.'; end if;
  if p_kind = 'cards' then
    if jsonb_typeof(p_payload -> 'games') <> 'array' or jsonb_array_length(p_payload -> 'games') = 0 then raise exception 'Nothing to send.'; end if;
    select coalesce(sum(jsonb_array_length(case when jsonb_typeof(g -> 'cards') = 'array' then g -> 'cards' else '[]'::jsonb end)
      + jsonb_array_length(case when jsonb_typeof(g -> 'playDesigns') = 'array' then g -> 'playDesigns' else '[]'::jsonb end)), 0)
      into cnt from jsonb_array_elements(p_payload -> 'games') g;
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
  return json_build_object('ok', true, 'sent', res);
end $$;

-- Shared with me: the list, without the plays themselves. Also picks up anything sent to my email
-- before I had an account.
create or replace function public.jb_share_inbox() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  if me <> '' then update public.coach_shares set to_user = uid where to_user is null and to_email = me; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, s.title, s.note, s.items, s.created_at as created, s.seen_at is not null as seen, s.added_at is not null as added,
      (select u.email from auth.users u where u.id = s.from_user) as "from",
      (select t.name from public.teams t where t.owner = s.from_user) as "fromTeam"
    from public.coach_shares s
    where s.to_user = uid and s.removed_at is null and s.revoked_at is null
    order by s.created_at desc limit 100) x), '[]'::json);
end $$;

-- Open one: the plays themselves. Marks it seen.
create or replace function public.jb_share_open(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); s public.coach_shares;
begin
  if uid is null then return json_build_object('ok', false); end if;
  update public.coach_shares set seen_at = coalesce(seen_at, now())
    where id = p_id and to_user = uid and removed_at is null and revoked_at is null returning * into s;
  if s.id is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'id', s.id, 'kind', s.kind, 'title', s.title, 'note', s.note, 'items', s.items,
    'payload', s.payload, 'paths', s.paths, 'from', (select u.email from auth.users u where u.id = s.from_user));
end $$;

-- The coach it was sent to marks it added, or removes it from his list.
create or replace function public.jb_share_mark(p_id uuid, p_what text) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_what = 'added' then update public.coach_shares set added_at = coalesce(added_at, now()) where id = p_id and to_user = auth.uid();
  elsif p_what = 'removed' then update public.coach_shares set removed_at = now() where id = p_id and to_user = auth.uid();
  else raise exception 'Not something that can be done here'; end if;
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- What I have sent, and whether it was opened or added.
create or replace function public.jb_share_sent() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(x order by x.created desc) from (
    select s.id, s.kind, s.title, s.items, s.to_email as "to", s.created_at as created, s.to_user is not null as "hasAccount",
      s.seen_at is not null as seen, s.added_at is not null as added, s.revoked_at is not null as revoked
    from public.coach_shares s where s.from_user = uid order by s.created_at desc limit 100) x), '[]'::json);
end $$;

-- Take one back: it leaves the other coach's list. Anything he already added to his own library stays his.
create or replace function public.jb_share_revoke(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.coach_shares set revoked_at = coalesce(revoked_at, now()) where id = p_id and from_user = auth.uid();
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Pictures: a coach may read (never change) a playbook picture named in a share sent to him.
create or replace function public.jb_share_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_shares s
    where s.to_user = auth.uid() and s.removed_at is null and s.revoked_at is null and s.paths @> array[p_name])
$$;

revoke all on function public.jb_my_email(), public.jb_share_staff(uuid), public.jb_share_outside_ok(uuid), public.jb_share_people(),
  public.jb_set_share_outside(boolean), public.jb_share_send(text[], text, text, jsonb, text, text[]), public.jb_share_inbox(),
  public.jb_share_open(uuid), public.jb_share_mark(uuid, text), public.jb_share_sent(), public.jb_share_revoke(uuid),
  public.jb_share_can_read(text) from public, anon, authenticated;
grant execute on function public.jb_share_people(), public.jb_set_share_outside(boolean),
  public.jb_share_send(text[], text, text, jsonb, text, text[]), public.jb_share_inbox(), public.jb_share_open(uuid),
  public.jb_share_mark(uuid, text), public.jb_share_sent(), public.jb_share_revoke(uuid), public.jb_share_can_read(text) to authenticated;

drop policy if exists "playbook-cards: read pictures shared with me" on storage.objects;
create policy "playbook-cards: read pictures shared with me" on storage.objects
  for select to authenticated
  using (bucket_id = 'playbook-cards' and public.jb_share_can_read(name));
