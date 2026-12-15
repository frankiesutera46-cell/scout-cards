-- Juice Box Football: emails for everything one coach's action tells another, each coach's say over
-- which he gets, and invites for coaches who are not on Juice Box yet.
--
-- Until now a friend request only showed inside the app, and adding an email with no account did
-- nothing. This keeps an invite for such an email (5 a day per coach, one per address ever), so
-- that a friend request is waiting when that coach signs up, and records when the email for a
-- request, invite, acceptance, message or staff invite went out so each is sent once, and keeps
-- each coach's choice of which emails he gets. The emails themselves are sent by the notify-email function. Needs coach_messages.sql first.
-- Two functions from coach_messages.sql are replaced, each from the version that is live:
--   jb_friend_request_email - an address with no account now gets an invite kept for it
--   jb_friends              - turns invites sent to my email into friend requests when I sign in
-- Nothing else that exists is changed.

create table if not exists public.coach_invites (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_email text not null,
  created_at timestamptz not null default now(),
  email_sent_at timestamptz,
  claimed_at timestamptz,
  unique (from_user, to_email)
);
create index if not exists coach_invites_to on public.coach_invites (to_email) where claimed_at is null;
alter table public.coach_invites enable row level security;
revoke all on public.coach_invites from anon, authenticated;
alter table public.coach_links add column if not exists notify_sent_at timestamptz;
alter table public.coach_links add column if not exists accept_notified_at timestamptz;
alter table public.coach_messages add column if not exists emailed_at timestamptz;
alter table public.team_members add column if not exists invite_emailed_at timestamptz;

-- Which emails a coach wants. No row means all of them. Read by the notify-email function.
create table if not exists public.coach_email_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  shares boolean not null default true,     -- a coach sent me plays
  requests boolean not null default true,   -- a coach asked to be friends
  accepted boolean not null default true,   -- a coach accepted my request
  messages boolean not null default true,   -- a friend sent me a message
  updated_at timestamptz not null default now()
);
alter table public.coach_email_prefs enable row level security;
revoke all on public.coach_email_prefs from anon, authenticated;

create or replace function public.jb_email_prefs_get() returns json
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then json_build_object('ok', false) else
    coalesce((select json_build_object('ok', true, 'shares', p.shares, 'requests', p.requests, 'accepted', p.accepted, 'messages', p.messages)
      from public.coach_email_prefs p where p.user_id = auth.uid()),
      json_build_object('ok', true, 'shares', true, 'requests', true, 'accepted', true, 'messages', true)) end
$$;
create or replace function public.jb_email_prefs_set(p_shares boolean, p_requests boolean, p_accepted boolean, p_messages boolean) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into public.coach_email_prefs (user_id, shares, requests, accepted, messages, updated_at)
  values (auth.uid(), coalesce(p_shares, true), coalesce(p_requests, true), coalesce(p_accepted, true), coalesce(p_messages, true), now())
  on conflict (user_id) do update set shares = excluded.shares, requests = excluded.requests, accepted = excluded.accepted, messages = excluded.messages, updated_at = now();
  return public.jb_email_prefs_get();
end $$;
revoke all on function public.jb_email_prefs_get(), public.jb_email_prefs_set(boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.jb_email_prefs_get(), public.jb_email_prefs_set(boolean, boolean, boolean, boolean) to authenticated;

create or replace function public.jb_friend_request_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email(); e text := lower(trim(coalesce(p_email, ''))); other uuid; l public.coach_links; lo uuid; hi uuid; n int;
begin
  if uid is null or me = '' then raise exception 'Sign in first.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That does not look like an email address.'; end if;
  if e = me then raise exception 'That is you.'; end if;
  if not exists (select 1 from public.coach_profiles where user_id = uid) then raise exception 'Set up your own profile first, so he knows who is asking.'; end if;
  select u.id into other from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null limit 1;
  if other is not null and public.jb_blocked(uid, other) then
    -- Looks the same to the sender as an address with no account. Nothing is saved or sent.
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  if other is null then
    -- No account yet: keep an invite, so a friend request is waiting if he signs up with that email.
    if exists (select 1 from public.coach_invites where from_user = uid and to_email = e) then
      return json_build_object('ok', true, 'found', false, 'invited', true, 'already', true);
    end if;
    select count(*) into n from public.coach_invites where from_user = uid and created_at > now() - interval '24 hours';
    if n >= 5 then raise exception 'That is the limit for one day (5 invites to coaches who are not on Juice Box yet). Try again tomorrow.'; end if;
    insert into public.coach_invites (from_user, to_email) values (uid, e);
    return json_build_object('ok', true, 'found', false, 'invited', true);
  end if;
  lo := least(uid, other); hi := greatest(uid, other);
  select * into l from public.coach_links where a = lo and b = hi;
  if l.a is not null then
    if l.status = 'pending' and l.requested_by <> uid then
      update public.coach_links set status = 'accepted', accepted_at = now() where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other), 'id', other);
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by) values (lo, hi, 'pending', uid);
  return json_build_object('ok', true, 'found', true, 'rel', 'sent', 'id', other);
end $$;

create or replace function public.jb_friends() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me text := public.jb_my_email();
begin
  if uid is null then return json_build_object('ok', false); end if;
  -- Invites sent to my email before I had an account become friend requests waiting for me.
  if me <> '' and exists (select 1 from public.coach_invites i where i.to_email = me and i.claimed_at is null) then
    insert into public.coach_links (a, b, status, requested_by)
      select least(i.from_user, uid), greatest(i.from_user, uid), 'pending', i.from_user
      from public.coach_invites i
      where i.to_email = me and i.claimed_at is null and i.from_user <> uid and not public.jb_blocked(uid, i.from_user)
    on conflict (a, b) do nothing;
    update public.coach_invites set claimed_at = now() where to_email = me and claimed_at is null;
  end if;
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

revoke all on function public.jb_friends(), public.jb_friend_request_email(text) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text) to authenticated;
