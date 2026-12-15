-- Juice Box Football: plays sent between two friends show in their conversation.
--
-- One function from coach_messages.sql is replaced, from the version that is live:
--   jb_msg_thread - also returns the plays the two coaches have sent each other
-- Nothing is stored differently and nothing else is changed. A coach sees plays he sent (with
-- whether they were opened, added or taken back) and plays sent to him that are still on his list.
-- Needs coach_request_email.sql first.

create or replace function public.jb_msg_thread(p_user uuid, p_before bigint default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); res json; sh json;
begin
  if uid is null or p_user is null or not public.jb_are_friends(uid, p_user) then return json_build_object('ok', false); end if;
  update public.coach_messages set read_at = now() where from_user = p_user and to_user = uid and read_at is null;
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'body', q.body, 'at', q.created_at, 'read', q.read_at is not null) order by q.id), '[]'::json) into res
    from (select m.* from public.coach_messages m
      where least(m.from_user, m.to_user) = least(uid, p_user) and greatest(m.from_user, m.to_user) = greatest(uid, p_user)
        and (p_before is null or m.id < p_before)
      order by m.id desc limit 60) q;
  -- Plays the two of us have sent each other (the latest 40), so they sit in the conversation.
  -- Mine show how they stand; his show only while they are still on my list.
  select coalesce(json_agg(json_build_object('id', q.id, 'mine', q.from_user = uid, 'kind', q.kind, 'title', q.title, 'note', q.note, 'items', q.items,
      'at', q.created_at, 'seen', q.seen_at is not null, 'added', q.added_at is not null, 'back', q.revoked_at is not null) order by q.created_at), '[]'::json) into sh
    from (select s.* from public.coach_shares s
      where (s.from_user = uid and s.to_user = p_user)
         or (s.from_user = p_user and s.to_user = uid and s.removed_at is null and s.revoked_at is null)
      order by s.created_at desc limit 40) q;
  return json_build_object('ok', true, 'coach', public.jb_coach_card_of(p_user, uid), 'messages', res, 'shares', sh);
end $$;

revoke all on function public.jb_msg_thread(uuid, bigint) from public, anon, authenticated;
grant execute on function public.jb_msg_thread(uuid, bigint) to authenticated;
