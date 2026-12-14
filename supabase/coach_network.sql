-- Juice Box Football: coach profiles, friends, and a directory coaches can choose to be in.
--
-- Coaches only. A profile is a name, school, role, state and a small picture (the team logo, or
-- initials). Nobody is listed in the directory unless he turns it on. Coaches become friends by
-- request and accept; friends show by name in the Send window. Any coach can block or report
-- another. The tables have no direct access from the browser: everything goes through the
-- functions below. Needs coach_shares.sql first.
-- Two functions from coach_shares.sql are replaced, each from the version that is live:
--   jb_share_send  - one added step: a share to a coach who blocked the sender is hidden from him
--   jb_share_inbox - two added fields: the sender's profile name and school
-- Nothing else that exists is changed.

create table if not exists public.coach_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  school text not null default '',
  role text not null default '',
  state text not null default '',
  color text not null default '',
  logo text not null default '',      -- small data: picture made in the browser from the team logo
  listed boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists coach_profiles_listed on public.coach_profiles (listed, updated_at desc) where listed;
create table if not exists public.coach_links (
  a uuid not null references auth.users(id) on delete cascade,   -- always the smaller id
  b uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('pending','accepted')),
  requested_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (a, b), check (a < b)
);
create index if not exists coach_links_b on public.coach_links (b);
create table if not exists public.coach_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists coach_blocks_blocked on public.coach_blocks (blocked);
create table if not exists public.coach_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now()
);
alter table public.coach_profiles enable row level security;
alter table public.coach_links enable row level security;
alter table public.coach_blocks enable row level security;
alter table public.coach_reports enable row level security;
revoke all on public.coach_profiles, public.coach_links, public.coach_blocks, public.coach_reports from anon, authenticated;

-- Is there a block between these two, either way?
create or replace function public.jb_blocked(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x))
$$;
-- How the signed-in coach stands with another: friend, sent (I asked), received (he asked), none.
create or replace function public.jb_relation(me uuid, other uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select case when l.status = 'accepted' then 'friend' when l.requested_by = me then 'sent' else 'received' end
    from public.coach_links l where l.a = least(me, other) and l.b = greatest(me, other)), 'none')
$$;
-- One coach as others see him. Never includes his email.
create or replace function public.jb_coach_card(p public.coach_profiles, me uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', p.user_id, 'name', p.name, 'school', p.school, 'role', p.role, 'state', p.state,
    'color', p.color, 'logo', p.logo, 'rel', public.jb_relation(me, p.user_id))
$$;

-- My own profile. Before I have saved one, the school is filled from my team name as a start.
create or replace function public.jb_profile_get() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.coach_profiles;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into p from public.coach_profiles where user_id = uid;
  if p.user_id is null then
    return json_build_object('ok', true, 'saved', false, 'name', '', 'role', '', 'state', '', 'color', '', 'logo', '', 'listed', false,
      'school', coalesce((select t.name from public.teams t where t.owner = uid), ''));
  end if;
  return json_build_object('ok', true, 'saved', true, 'name', p.name, 'school', p.school, 'role', p.role, 'state', p.state,
    'color', p.color, 'logo', p.logo, 'listed', p.listed);
end $$;

create or replace function public.jb_profile_save(p_name text, p_school text, p_role text, p_state text, p_color text, p_logo text, p_listed boolean)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); nm text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60);
  lg text := coalesce(p_logo, ''); cl text := coalesce(p_color, ''); st text := upper(left(trim(coalesce(p_state, '')), 2));
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in to set up your profile.'; end if;
  if length(nm) < 2 then raise exception 'Add your name so other coaches know who you are.'; end if;
  if nm ~ '[<>]' or coalesce(p_school, '') ~ '[<>]' or coalesce(p_role, '') ~ '[<>]' then raise exception 'Names cannot contain < or >.'; end if;
  if lg <> '' and (length(lg) > 16000 or lg !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$') then lg := ''; end if;
  if cl !~ '^#[0-9a-fA-F]{6}$' then cl := ''; end if;
  if st !~ '^[A-Z]{2}$' then st := ''; end if;
  insert into public.coach_profiles (user_id, name, school, role, state, color, logo, listed, updated_at)
  values (uid, nm, left(trim(coalesce(p_school, '')), 80), left(trim(coalesce(p_role, '')), 40), st, cl, lg, coalesce(p_listed, false), now())
  on conflict (user_id) do update set name = excluded.name, school = excluded.school, role = excluded.role, state = excluded.state,
    color = excluded.color, logo = excluded.logo, listed = excluded.listed, updated_at = now();
  return public.jb_profile_get();
end $$;

-- Browse or search the directory: only coaches who chose to be listed, never me, never anyone
-- blocked either way. Up to 30 at a time. No emails.
create or replace function public.jb_coach_search(p_q text default '', p_state text default '') returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); q text := left(trim(coalesce(p_q, '')), 60); st text := upper(left(trim(coalesce(p_state, '')), 2));
begin
  if uid is null then return '[]'::json; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select json_agg(public.jb_coach_card(x, uid)) from (
    select p.* from public.coach_profiles p
    where p.listed and p.user_id <> uid and not public.jb_blocked(uid, p.user_id)
      and (q = '' or p.name ilike '%' || q || '%' or p.school ilike '%' || q || '%')
      and (st = '' or p.state = st)
    order by case when q = '' then null else lower(p.name) end, p.updated_at desc limit 30) x), '[]'::json);
end $$;

-- Friends, and requests waiting either way. Friends come with their email (that is who plays are sent to).
create or replace function public.jb_friends() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card(p, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json order by lower(p.name))
      from public.coach_links l join public.coach_profiles p on p.user_id = case when l.a = uid then l.b else l.a end join auth.users u on u.id = p.user_id
      where (l.a = uid or l.b = uid) and l.status = 'accepted' and not public.jb_blocked(uid, p.user_id)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card(p, uid) order by l.created_at desc)
      from public.coach_links l join public.coach_profiles p on p.user_id = l.requested_by
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, p.user_id)), '[]'::json),
    'outgoing', coalesce((select json_agg(public.jb_coach_card(p, uid) order by l.created_at desc)
      from public.coach_links l join public.coach_profiles p on p.user_id = case when l.a = uid then l.b else l.a end
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json));
end $$;

-- Ask a coach to be friends. He has to be listed, or to have already asked me (then this accepts).
-- I need a profile of my own first. Limits: 20 requests a day, 50 waiting at once.
create or replace function public.jb_friend_request(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  if public.jb_blocked(uid, p_user) then raise exception 'That coach is not available.'; end if;
  lo := least(uid, p_user); hi := greatest(uid, p_user);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'rel', public.jb_relation(uid, p_user));
  end if;
  if not exists (select 1 from public.coach_profiles where user_id = p_user and listed) then raise exception 'That coach is not available.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'rel', 'sent');
end $$;

-- Accept or decline a request that was sent to me.
create or replace function public.jb_friend_respond(p_user uuid, p_accept boolean) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if coalesce(p_accept, false) then
    update public.coach_links set status = 'accepted', accepted_at = now()
      where a = least(uid, p_user) and b = greatest(uid, p_user) and status = 'pending' and requested_by = p_user;
  else
    delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user) and status = 'pending' and requested_by = p_user;
  end if;
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Unfriend, or take back a request I sent.
create or replace function public.jb_friend_remove(p_user uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user) and (status = 'accepted' or requested_by = uid);
  get diagnostics n = row_count;
  return json_build_object('ok', n > 0);
end $$;

-- Block: ends any friendship or request, hides each from the other, and hides anything he sends me.
create or replace function public.jb_coach_block(p_user uuid, p_on boolean default true) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid then raise exception 'That is you.'; end if;
  if coalesce(p_on, true) then
    insert into public.coach_blocks (blocker, blocked) values (uid, p_user) on conflict do nothing;
    delete from public.coach_links where a = least(uid, p_user) and b = greatest(uid, p_user);
  else
    delete from public.coach_blocks where blocker = uid and blocked = p_user;
  end if;
  return json_build_object('ok', true);
end $$;

-- Report a coach to Juice Box. Kept for review; at most 10 a day from one coach.
create or replace function public.jb_coach_report(p_user uuid, p_reason text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid or not exists (select 1 from auth.users where id = p_user) then raise exception 'That coach is not available.'; end if;
  select count(*) into n from public.coach_reports where reporter = uid and created_at > now() - interval '24 hours';
  if n >= 10 then raise exception 'That is the limit for one day.'; end if;
  insert into public.coach_reports (reporter, reported, reason) values (uid, p_user, left(trim(coalesce(p_reason, '')), 500));
  return json_build_object('ok', true);
end $$;

-- For the Send window: everyone I would likely send to, by name. Staff, friends, and coaches I have
-- traded plays with in the last 6 months. Never anyone blocked either way.
create or replace function public.jb_share_contacts() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('email', c.email, 'rel', c.rel, 'name', coalesce(p.name, ''), 'school', coalesce(p.school, ''),
      'role', coalesce(p.role, ''), 'color', coalesce(p.color, '')) order by c.ord, lower(coalesce(nullif(p.name, ''), c.email)))
    from (
      select distinct on (x.email) x.email, x.rel, x.ord from (
        select s.email, 'staff' as rel, 1 as ord from public.jb_share_staff(uid) s
        union all
        select lower(u.email), 'friend', 2 from public.coach_links l join auth.users u on u.id = case when l.a = uid then l.b else l.a end
          where (l.a = uid or l.b = uid) and l.status = 'accepted'
        union all
        select s.to_email, 'recent', 3 from public.coach_shares s where s.from_user = uid and s.created_at > now() - interval '180 days'
        union all
        select lower(u.email), 'recent', 3 from public.coach_shares s join auth.users u on u.id = s.from_user
          where s.to_user = uid and s.removed_at is null and s.created_at > now() - interval '180 days'
      ) x where x.email is not null and x.email <> me order by x.email, x.ord) c
    left join auth.users u on lower(u.email) = c.email
    left join public.coach_profiles p on p.user_id = u.id
    where u.id is null or not public.jb_blocked(uid, u.id)), '[]'::json);
end $$;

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
    select s.id, s.kind, s.title, s.note, s.items, s.created_at as created, s.seen_at is not null as seen, s.added_at is not null as added,
      (select u.email from auth.users u where u.id = s.from_user) as "from",
      (select t.name from public.teams t where t.owner = s.from_user) as "fromTeam",
      (select p.name from public.coach_profiles p where p.user_id = s.from_user) as "fromName",
      (select p.school from public.coach_profiles p where p.user_id = s.from_user) as "fromSchool"
    from public.coach_shares s
    where s.to_user = uid and s.removed_at is null and s.revoked_at is null
    order by s.created_at desc limit 100) x), '[]'::json);
end $$;

revoke all on function public.jb_blocked(uuid, uuid), public.jb_relation(uuid, uuid), public.jb_coach_card(public.coach_profiles, uuid),
  public.jb_profile_get(), public.jb_profile_save(text, text, text, text, text, text, boolean), public.jb_coach_search(text, text),
  public.jb_friends(), public.jb_friend_request(uuid), public.jb_friend_respond(uuid, boolean), public.jb_friend_remove(uuid),
  public.jb_coach_block(uuid, boolean), public.jb_coach_report(uuid, text), public.jb_share_contacts() from public, anon, authenticated;
grant execute on function public.jb_profile_get(), public.jb_profile_save(text, text, text, text, text, text, boolean),
  public.jb_coach_search(text, text), public.jb_friends(), public.jb_friend_request(uuid), public.jb_friend_respond(uuid, boolean),
  public.jb_friend_remove(uuid), public.jb_coach_block(uuid, boolean), public.jb_coach_report(uuid, text), public.jb_share_contacts() to authenticated;
