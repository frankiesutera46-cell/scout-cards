-- Juice Box Football: push notifications to a coach's phone.
--
-- A coach who turns notifications on (on a phone with Juice Box on its Home Screen) gets one when
-- another coach sends him plays, a message or a friend request, and when a coach says yes to his
-- request. This keeps which devices asked for them and records that each notification went out, so
-- each is sent once. The notifications themselves are sent by the notify-email function, next to the
-- email for the same thing. Needs coach_invites.sql first. Nothing that exists is changed: this only
-- adds two tables, four columns and two functions.

-- One row per device that turned notifications on. Only the functions below and the notify-email
-- function (service role) touch it.
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  fails int not null default 0
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- The key pair that signs every notification. Made once by the notify-email function the first time
-- it is needed, and read only by it (service role). No one else can read this table.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  pub text not null,
  priv jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

-- When the notification for each thing went out (null = not yet). Set by notify-email.
alter table public.coach_shares add column if not exists push_sent_at timestamptz;
alter table public.coach_links add column if not exists push_req_at timestamptz;
alter table public.coach_links add column if not exists push_acc_at timestamptz;
alter table public.coach_messages add column if not exists pushed_at timestamptz;

-- This device wants notifications. Only addresses of the real push services are accepted (Apple,
-- Google, Mozilla, Microsoft), so the sender can never be pointed at anything else. A device that
-- signs in as a different coach moves to that coach. At most 8 devices a coach; the oldest go.
create or replace function public.jb_push_sub(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  if p_endpoint is null or length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[A-Za-z0-9_./:%=?&+~-]+$'
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{86,88}$'
     or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{21,24}$' then
    return json_build_object('ok', false, 'error', 'bad');
  end if;
  insert into public.push_subs (user_id, endpoint, p256dh, auth, ua)
    values (uid, p_endpoint, p_p256dh, p_auth, left(coalesce(p_ua, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    ua = excluded.ua, seen_at = now(), fails = 0;
  delete from public.push_subs where user_id = uid and id not in (
    select id from public.push_subs where user_id = uid order by seen_at desc, id desc limit 8);
  return json_build_object('ok', true);
end $$;

-- This device no longer wants them (turned off in the app, or the coach signed out).
create or replace function public.jb_push_unsub(p_endpoint text)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  delete from public.push_subs where endpoint = p_endpoint and user_id = uid;
  return json_build_object('ok', true);
end $$;

revoke all on function public.jb_push_sub(text, text, text, text) from public, anon;
revoke all on function public.jb_push_unsub(text) from public, anon;
grant execute on function public.jb_push_sub(text, text, text, text) to authenticated;
grant execute on function public.jb_push_unsub(text) to authenticated;

notify pgrst, 'reload schema';
