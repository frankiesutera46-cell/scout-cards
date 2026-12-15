-- Juice Box Football: show a coach the email he typed on requests still waiting, and who he has invited.
--
-- A friend request made by typing an email now remembers that email, so the waiting list can show
-- it to the coach who typed it (a coach with no profile used to show only as "no profile yet").
-- A request made from the directory still never shows an email. The friends list also returns the
-- addresses a coach has invited that have no account yet. Needs coach_invites.sql first.
-- Two functions from coach_invites.sql are replaced, each from the version that is live:
--   jb_friend_request_email - remembers the typed email on the request
--   jb_friends              - returns that email on my own waiting requests, and my open invites
-- Nothing else that exists is changed.

alter table public.coach_links add column if not exists asked_email text;

-- Requests already waiting: one to a coach who is not in the directory can only have been made by
-- typing his email, so fill it in. Requests to listed coaches are left alone.
update public.coach_links l set asked_email = lower(u.email)
  from auth.users u
  where l.status = 'pending' and l.asked_email is null
    and u.id = case when l.requested_by = l.a then l.b else l.a end
    and not exists (select 1 from public.coach_profiles p where p.user_id = u.id and p.listed);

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
    elsif l.status = 'pending' and l.requested_by = uid and l.asked_email is null then
      -- I asked him before and have now typed his email: remember it so my waiting list can show it.
      update public.coach_links set asked_email = e where a = lo and b = hi;
    end if;
    return json_build_object('ok', true, 'found', true, 'rel', public.jb_relation(uid, other), 'id', other);
  end if;
  select count(*) into n from public.coach_links where requested_by = uid and created_at > now() - interval '24 hours';
  if n >= 20 then raise exception 'That is the limit for one day (20 requests). Try again tomorrow.'; end if;
  select count(*) into n from public.coach_links where requested_by = uid and status = 'pending';
  if n >= 50 then raise exception 'You have 50 requests waiting. Give coaches time to answer before sending more.'; end if;
  insert into public.coach_links (a, b, status, requested_by, asked_email) values (lo, hi, 'pending', uid, e);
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
    -- A request I made by typing his email shows that email back to me. One made from the directory does not.
    'outgoing', coalesce((select json_agg((public.jb_coach_card_of(case when l.a = uid then l.b else l.a end, uid)::jsonb
        || case when l.asked_email is not null then jsonb_build_object('email', l.asked_email) else '{}'::jsonb end)::json order by l.created_at desc)
      from public.coach_links l
      where (l.a = uid or l.b = uid) and l.status = 'pending' and l.requested_by = uid), '[]'::json),
    -- Addresses I invited that have no account yet.
    'invited', coalesce((select json_agg(json_build_object('email', i.to_email, 'at', i.created_at, 'emailed', i.email_sent_at is not null) order by i.created_at desc)
      from public.coach_invites i where i.from_user = uid and i.claimed_at is null), '[]'::json),
    'unread', (select count(*) from public.coach_messages m where m.to_user = uid and m.read_at is null and public.jb_are_friends(uid, m.from_user)));
end $$;

revoke all on function public.jb_friends(), public.jb_friend_request_email(text) from public, anon, authenticated;
grant execute on function public.jb_friends(), public.jb_friend_request_email(text) to authenticated;
