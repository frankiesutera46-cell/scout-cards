-- Juice Box Football: a coach's own saved sheets.
--
-- Create builds install sheets, call sheets, play sheets and wristband cards from the plays in a
-- coach's library, so a sheet changes when those plays change. This keeps a frozen copy of one,
-- exactly as it was when he tapped Save (or sent it to a coach), to open again later. Each copy holds
-- the sheet's own plays and settings, the same shape a sheet has when it is sent (coach_sheets.sql).
-- A new table and four functions. Nothing that exists is changed. Needs billing.sql (jb_user_can_save).

create table if not exists public.saved_sheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('install','callsheet','playsheet','wristband')),
  title text not null default '',
  items int not null default 1,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists saved_sheets_user on public.saved_sheets (user_id, created_at desc);
alter table public.saved_sheets enable row level security;
revoke all on public.saved_sheets from anon, authenticated;

-- Keep a copy. 200 a coach at most, 2 MB each; needs an active plan, like any other save.
create or replace function public.jb_saved_add(p_tool text, p_title text, p_payload jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int; cnt int; new_id uuid;
begin
  if uid is null then raise exception 'Sign in to save.'; end if;
  if not public.jb_user_can_save(uid) then raise exception 'Saving needs an active plan.'; end if;
  if p_tool is null or p_tool not in ('install','callsheet','playsheet','wristband') then raise exception 'That cannot be saved.'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or coalesce(p_payload ->> 'tool', '') <> p_tool then raise exception 'That cannot be saved.'; end if;
  if octet_length(p_payload::text) > 2000000 then raise exception 'That is too big to save. Put fewer plays on it.'; end if;
  select count(*) into n from public.saved_sheets where user_id = uid;
  if n >= 200 then raise exception 'You have 200 saved sheets, which is the limit. Delete some under Create, Saved, then save again.'; end if;
  cnt := case when coalesce(p_payload ->> 'count', '') ~ '^[0-9]{1,4}$' then greatest(1, least(999, (p_payload ->> 'count')::int)) else 1 end;
  insert into public.saved_sheets (user_id, tool, title, items, payload)
    values (uid, p_tool, left(trim(coalesce(p_title, '')), 120), cnt, p_payload) returning id into new_id;
  return json_build_object('ok', true, 'id', new_id);
end $$;

-- My saved sheets, newest first, without what is inside them.
create or replace function public.jb_saved_list() returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('id', s.id, 'tool', s.tool, 'title', s.title, 'items', s.items, 'created', s.created_at) order by s.created_at desc)
    from public.saved_sheets s where s.user_id = uid), '[]'::json);
end $$;

-- One of mine, with everything in it.
create or replace function public.jb_saved_get(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.saved_sheets;
begin
  if uid is null then return json_build_object('ok', false); end if;
  select * into r from public.saved_sheets where id = p_id and user_id = uid;
  if not found then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'id', r.id, 'tool', r.tool, 'title', r.title, 'items', r.items, 'created', r.created_at, 'payload', r.payload);
end $$;

create or replace function public.jb_saved_delete(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return json_build_object('ok', false); end if;
  delete from public.saved_sheets where id = p_id and user_id = uid;
  return json_build_object('ok', true);
end $$;

revoke all on function public.jb_saved_add(text, text, jsonb), public.jb_saved_list(), public.jb_saved_get(uuid), public.jb_saved_delete(uuid) from public, anon;
grant execute on function public.jb_saved_add(text, text, jsonb), public.jb_saved_list(), public.jb_saved_get(uuid), public.jb_saved_delete(uuid) to authenticated;

notify pgrst, 'reload schema';
