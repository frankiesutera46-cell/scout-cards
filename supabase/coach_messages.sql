-- Juice Box Football: messages between friends, and adding a friend by email.
--
-- Coaches who are friends (coach_network.sql) can write to each other. Nobody else can: not a
-- stranger, not a coach whose request is still waiting, not anyone blocked. The table has no direct
-- access from the browser. Adding by email lets a coach ask someone who is not in the directory,
-- as long as he already knows that coach's email. Needs coach_network.sql first.
-- One function from coach_network.sql is replaced, from the version that is live:
--   jb_friends - also returns how many unread messages there are, and no longer leaves out a
--                friend who has not set up a profile yet
-- Nothing else that exists is changed.

create table if not exists public.coach_messages (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists coach_messages_pair on public.coach_messages (least(from_user, to_user), greatest(from_user, to_user), id desc);
create index if not exists coach_messages_unread on public.coach_messages (to_user) where read_at is null;
alter table public.coach_messages enable row level security;
revoke all on public.coach_messages from anon, authenticated;

create or replace function public.jb_are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coach_links l where l.a = least(x, y) and l.b = greatest(x, y) and l.status = 'accepted')
    and not public.jb_blocked(x, y)
$$;

-- One coach as another sees him, whether or not he has saved a profile. No email.
create or replace function public.jb_coach_card_of(other uuid, me uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', other, 'name', coalesce(p.name, ''), 'school', coalesce(p.school, ''), 'role', coalesce(p.role, ''),
    'state', coalesce(p.state, ''), 'color', coalesce(p.color, ''), 'logo', coalesce(p.logo, ''), 'rel', public.jb_relation(me, other))
  from (select 1) one left join public.coach_profiles p on p.user_id = other
$$;

-- Friends, requests waiting either way, and unread messages from friends.
create or replace function public.jb_friends() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true,
    'friends', coalesce((select json_agg((public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object('email', lower(u.email)))::json
        order by lower(coalesce(nullif((select p.name from public.coach_profiles p where p.user_id = f.other), ''), u.email)))
      from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
            where (l.a = uid or l.b = uid) and l.status = 'accepted') f join auth.users u on u.id = f.other
      where not public.jb_blocked(uid, f.other)), '[]'::json),
    'incoming', coalesce((select json_agg(public.jb_coach_card_of(l.requested_by, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by <> uid and not public.jb_blocked(uid, l.requested_by)), '[]'::json),
    'outgoing', coalesce((select json_agg(public.jb_coach_card_of(case when l.a = uid then l.b else l.a end, uid) order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json),
    'unread', (select count(*) from public.coach_messages m where m.to_user = uid and m.read_at is null and public.jb_are_friends(uid, m.from_user)));
end $$;

-- Ask a coach to be friends by his email. He does not have to be in the directory. If he already
-- asked me, this accepts. Same limits as asking from the directory (20 a day, 50 waiting).
create or replace function public.jb_friend_request_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); e text := lower(trim(coalesce(p_email, ''))); other uuid; l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or me = '' then raise exception 'Sign in first.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address.'; end if;
  if e = me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  select u.id into other from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null limit 1;
  if other is null or public.jb_blocked(uid, other) then
    return json_build_object('ok', true, 'found', false);
  end if;
  lo := least(uid, other); hi := greatest(uid, other);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other));
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'found', true, 'rel', 'sent');
end $$;

-- Write to a friend. Up to 2,000 characters, 300 messages a day.
create or replace function public.jb_msg_send(p_user uuid, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); b text := trim(coalesce(p_body, '')); n int; m public.coach_messages;
begin
  if uid is null or public.jb_my_email() = '' then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = uid or not public.jb_are_friends(uid, p_user) then raise exception 'You can only message coaches you are friends with.'; end if;
  if b = '' then raise exception 'Write something first.'; end if;
  if length(b) > 2000 then raise exception 'That message is too long. Keep it under 2,000 characters.'; end if;
  select count(*) into n from public.coach_messages where from_user = uid and created_at > now() - interval '24 hours';
  if n >= 300 then raise exception 'That is the limit for one day (300 messages). Try again tomorrow.'; end if;
  insert into public.coach_messages (from_user, to_user, body) values (uid, p_user, b) returning * into m;
  return json_build_object('ok', true, 'id', m.id, 'at', m.created_at);
end $$;

-- My conversations: every friend, newest conversation first, with the last line and how many are unread.
create or replace function public.jb_msg_threads() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(x.j order by x.last_at desc nulls last, x.nm) from (
    select (public.jb_coach_card_of(f.other, uid)::jsonb || jsonb_build_object(
        'last', left(lm.body, 140), 'lastAt', lm.created_at, 'lastMine', lm.from_user = uid,
        'unread', (select count(*) from public.coach_messages m where m.from_user = f.other and m.to_user = uid and m.read_at is null)))::json as j,
      lm.created_at as last_at, lower(coalesce((select p.name from public.coach_profiles p where p.user_id = f.other), '')) as nm
    from (select case when l.a = uid then l.b else l.a end as other from public.coach_links l
          where (l.a = uid or l.b = uid) and l.status = 'accepted') f
    left join lateral (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, f.other) and greatest(m.from_user, m.to_user) = greatest(uid, f.other)
      order by m.id desc limit 1) lm on true
    where not public.jb_blocked(uid, f.other)) x), '[]'::json);
end $$;

-- One conversation: the latest 60 messages (or the 60 before p_before), oldest first. Marks his as read.
create or replace function public.jb_msg_thread(p_user uuid, p_before bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); res json;
begin
  if uid is null or p_user is null or not public.jb_are_friends(uid, p_user) then return json_build_object('ok', false); end if;
  update public.coach_messages set read_at = now() where from_user = p_user and to_user = uid and read_at is null;
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'body', q.body, 'at', q.created_at, 'read', q.read_at is not null) order by q.id), '[]'::json) into res
    from (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, p_user) and greatest(m.from_user, m.to_user) = greatest(uid, p_user)
        and (p_before is null or m.id < p_before)
      order by m.id desc limit 60) q;
  return json_build_object('ok', true, 'coach', public.jb_coach_card_of(p_user, uid), 'messages', res);
end $$;

revoke all on function public.jb_are_friends(uuid, uuid), public.jb_coach_card_of(uuid, uuid), public.jb_friends(), public.jb_friend_request_email(text),
  public.jb_msg_send(uuid, text), public.jb_msg_threads(), public.jb_msg_thread(uuid, bigint) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text), public.jb_msg_send(uuid, text), public.jb_msg_threads(),
  public.jb_msg_thread(uuid, bigint) to authenticated;
