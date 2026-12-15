-- Juice Box Football: Team files. A shared space the whole staff works in.
--
-- Until now every coach saved one library of his own, and staff could only look at the head
-- coach's. Team files are a separate space that belongs to the team: not the head coach's library
-- and not any coach's own. The head coach chooses which coaches can change them; everyone else on
-- the staff can open them.
--
-- A team file is not saved as one block. Each card, and each other part of the file (its name, an
-- install sheet, a call sheet...), is its own small row, so two coaches working on different cards
-- never write over each other and a save sends only what changed.
--
-- A card one coach has open is his until he moves on or goes quiet for two minutes: nobody else's
-- change to that card is accepted while he holds it.
--
-- Everything here is new. No existing table, function or rule is changed, except one new column on
-- team_members (files_edit, off for everyone).

alter table public.team_members add column if not exists files_edit boolean not null default false;

create sequence if not exists public.team_files_rev;

create table if not exists public.team_files (
  id uuid primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  rev bigint not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists team_files_team_rev on public.team_files (team_id, rev);
alter table public.team_files enable row level security;  -- no browser access: only the functions below

create table if not exists public.team_file_parts (
  file_id uuid not null references public.team_files(id) on delete cascade,
  key text not null,            -- c:<id> a card, p:<id> a play design, m:<name> anything else in the file
  data jsonb,
  rev bigint not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (file_id, key)
);
create index if not exists team_file_parts_rev on public.team_file_parts (file_id, rev);
alter table public.team_file_parts enable row level security;

-- Who has which card open. Short-lived, so it is kept out of the write-ahead log.
create unlogged table if not exists public.team_file_locks (
  file_id uuid not null,
  key text not null,
  user_id uuid not null,
  at timestamptz not null default now(),
  primary key (file_id, key)
);
create index if not exists team_file_locks_user on public.team_file_locks (user_id);
alter table public.team_file_locks enable row level security;

-- Which team's files the signed-in coach works in, and whether he can change them.
-- A head coach with a staff list: his own team, and he can always change them while the plan is
-- active. A coach on a staff: that team; he can change them only if the head coach said so.
-- A coach with no staff and on no staff: none.
create or replace function public.jb_tf_ctx(out tid uuid, out can_edit boolean, out tname text, out is_owner boolean)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); t public.teams; fe boolean;
begin
  tid := null; can_edit := false; tname := ''; is_owner := false;
  if uid is null then return; end if;
  select * into t from public.teams where owner = uid;
  if t.id is not null and (t.status <> 'comped' or t.staff_seats > 0)
     and exists (select 1 from public.team_members m where m.team_id = t.id) then
    tid := t.id; tname := t.name; is_owner := true; can_edit := public.jb_team_active(t);
    return;
  end if;
  select te.* into t from public.team_members tm join public.teams te on te.id = tm.team_id
    where tm.user_id = uid and tm.joined_at is not null and te.owner <> uid
      and (te.status <> 'comped' or te.staff_seats > 0)
    order by public.jb_team_active(te) desc, te.created_at limit 1;
  if t.id is null then return; end if;
  select tm.files_edit into fe from public.team_members tm where tm.team_id = t.id and tm.user_id = uid limit 1;
  tid := t.id; tname := t.name; can_edit := coalesce(fe, false) and public.jb_team_active(t);
end $$;

create or replace function public.jb_tf_who(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(trim(p.name), '') from public.coach_profiles p where p.user_id = p_user),
    (select split_part(u.email, '@', 1) from auth.users u where u.id = p_user),
    'Another coach')
$$;

-- Is there a team space for this coach, and can he change it? Cheap: the app asks on sign-in.
create or replace function public.jb_tf_meta() returns json
language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then return json_build_object('ok', false); end if;
  return json_build_object('ok', true, 'canEdit', c.can_edit, 'owner', c.is_owner, 'teamName', c.tname,
    'files', (select count(*) from public.team_files f where f.team_id = c.tid and f.deleted_at is null));
end $$;

-- Everything that changed in the team's files since p_since (0 = everything there is).
-- Naming the card on screen (p_file, p_key) with p_active = true also takes or keeps that card for
-- this coach; p_file and p_key both null lets go of whatever he held. A card he names while he has
-- been idle (p_active = false) is left to run out by itself after two minutes.
create or replace function public.jb_tf_pull(p_since bigint default 0, p_file uuid default null, p_key text default null, p_active boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare c record; uid uuid := auth.uid(); top bigint; lk json := null; holder uuid;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then return json_build_object('ok', false); end if;
  if p_file is null and p_key is null then
    delete from public.team_file_locks l where l.user_id = uid;
  elsif p_file is not null and p_key is not null and c.can_edit and p_active
        and exists (select 1 from public.team_files f where f.id = p_file and f.team_id = c.tid and f.deleted_at is null) then
    delete from public.team_file_locks l where l.user_id = uid and not (l.file_id = p_file and l.key = p_key);
    insert into public.team_file_locks as l (file_id, key, user_id, at) values (p_file, left(p_key, 80), uid, now())
      on conflict (file_id, key) do update set user_id = excluded.user_id, at = now()
      where (l.user_id = uid and l.at < now() - interval '20 seconds') or l.at < now() - interval '2 minutes';
  end if;
  if p_file is not null and p_key is not null then
    select l.user_id into holder from public.team_file_locks l
      where l.file_id = p_file and l.key = p_key and l.at > now() - interval '2 minutes';
    lk := case when holder is null then json_build_object('free', true)
               when holder = uid then json_build_object('mine', true)
               else json_build_object('who', public.jb_tf_who(holder)) end;
  end if;
  -- The newest change number is read first: anything saved after this line is simply sent again next time.
  select greatest(
      coalesce((select max(f.rev) from public.team_files f where f.team_id = c.tid), 0),
      coalesce((select max(p.rev) from public.team_file_parts p join public.team_files f on f.id = p.file_id where f.team_id = c.tid), 0))
    into top;
  return json_build_object('ok', true, 'canEdit', c.can_edit, 'owner', c.is_owner, 'teamName', c.tname, 'rev', top, 'lock', lk,
    'files', coalesce((select json_agg(json_build_object('id', f.id, 'del', f.deleted_at is not null, 'at', f.updated_at) order by f.created_at, f.id)
        from public.team_files f where f.team_id = c.tid and f.rev > p_since and (p_since > 0 or f.deleted_at is null)), '[]'::json),
    'parts', coalesce((select json_agg(json_build_object('f', p.file_id, 'k', p.key, 'd', p.data, 'del', p.deleted))
        from public.team_file_parts p join public.team_files f on f.id = p.file_id
        where f.team_id = c.tid and p.rev > p_since and (p_since > 0 or (not p.deleted and f.deleted_at is null))), '[]'::json),
    'locks', coalesce((select json_agg(json_build_object('f', l.file_id, 'k', l.key, 'who', public.jb_tf_who(l.user_id), 'mine', l.user_id = uid))
        from public.team_file_locks l join public.team_files f on f.id = l.file_id
        where f.team_id = c.tid and l.at > now() - interval '2 minutes'), '[]'::json));
end $$;

-- Save changes. p_ops is a list, done in order:
--   {"f": file}                    make the file (nothing happens if it is already there)
--   {"f": file, "del": true}       delete the file
--   {"f": file, "k": key, "d": x}  save one part
--   {"f": file, "k": key}          remove one part
-- A card another coach has open is not changed: it comes back under "refused" with his name.
create or replace function public.jb_tf_push(p_ops jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare c record; uid uuid := auth.uid(); op jsonb; f uuid; k text; d jsonb; holder uuid; refused jsonb := '[]'::jsonb; n int;
begin
  select * into c from public.jb_tf_ctx();
  if c.tid is null then raise exception 'JB_TF_NONE: There are no team files for this account.'; end if;
  if not c.can_edit then raise exception 'JB_TF_VIEW: You can open team files but not change them. Ask your head coach.'; end if;
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then raise exception 'Nothing to save'; end if;
  if jsonb_array_length(p_ops) > 4000 then raise exception 'Too many changes at once'; end if;
  -- One save at a time per team, so change numbers are handed out in the order saves land.
  perform pg_advisory_xact_lock(hashtextextended('jb_tf:' || c.tid::text, 0));
  for op in select * from jsonb_array_elements(p_ops) loop
    begin f := (op ->> 'f')::uuid; exception when others then f := null; end;
    k := op ->> 'k';
    if f is null then continue; end if;
    if k is null then
      if coalesce((op ->> 'del')::boolean, false) then
        update public.team_files set deleted_at = now(), updated_at = now(), rev = nextval('public.team_files_rev')
          where id = f and team_id = c.tid and deleted_at is null;
        delete from public.team_file_locks where file_id = f;
      else
        if not exists (select 1 from public.team_files where id = f) then
          select count(*) into n from public.team_files where team_id = c.tid and deleted_at is null;
          if n >= 500 then refused := refused || jsonb_build_object('f', f, 'why', 'full'); continue; end if;
          insert into public.team_files (id, team_id, rev, created_by) values (f, c.tid, nextval('public.team_files_rev'), uid);
        end if;
      end if;
      continue;
    end if;
    if length(k) > 80 or k !~ '^[cpm]:.+' then continue; end if;
    if not exists (select 1 from public.team_files where id = f and team_id = c.tid and deleted_at is null) then
      refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'gone'); continue;
    end if;
    if k like 'c:%' or k like 'p:%' then
      select l.user_id into holder from public.team_file_locks l
        where l.file_id = f and l.key = k and l.user_id <> uid and l.at > now() - interval '2 minutes';
      if holder is not null then
        refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'open', 'who', public.jb_tf_who(holder)); continue;
      end if;
    end if;
    d := op -> 'd';
    if d is null or jsonb_typeof(d) = 'null' then
      update public.team_file_parts set deleted = true, data = null, rev = nextval('public.team_files_rev'), updated_by = uid, updated_at = now()
        where file_id = f and key = k and not deleted;
    else
      if octet_length(d::text) > 3000000 then refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'big'); continue; end if;
      if not exists (select 1 from public.team_file_parts where file_id = f and key = k) then
        select count(*) into n from public.team_file_parts where file_id = f and not deleted;
        if n >= 3000 then refused := refused || jsonb_build_object('f', f, 'k', k, 'why', 'full'); continue; end if;
      end if;
      insert into public.team_file_parts as p (file_id, key, data, rev, updated_by) values (f, k, d, nextval('public.team_files_rev'), uid)
        on conflict (file_id, key) do update set data = excluded.data, rev = excluded.rev, updated_by = uid, updated_at = now(), deleted = false;
    end if;
    update public.team_files set updated_at = now() where id = f and updated_at < now() - interval '30 seconds';
  end loop;
  return json_build_object('ok', true, 'refused', refused);
end $$;

-- The head coach's staff list with who can change team files.
create or replace function public.jb_tf_staff() returns json
language plpgsql stable security definer set search_path = public as $$
declare t public.teams;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('email', m.email, 'edit', m.files_edit) order by m.invited_at)
    from public.team_members m where m.team_id = t.id), '[]'::json);
end $$;

-- The head coach lets one coach change team files, or takes that away.
create or replace function public.jb_tf_set_edit(p_email text, p_on boolean) returns json
language plpgsql security definer set search_path = public as $$
declare t public.teams; n int;
begin
  select * into t from public.teams where owner = auth.uid();
  if t.id is null then raise exception 'No team'; end if;
  update public.team_members set files_edit = coalesce(p_on, false) where team_id = t.id and email = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No coach with that email on your staff'; end if;
  if not coalesce(p_on, false) then
    delete from public.team_file_locks l using public.team_members m
      where m.team_id = t.id and m.email = lower(trim(p_email)) and l.user_id = m.user_id;
  end if;
  return public.jb_tf_staff();
end $$;

revoke all on function public.jb_tf_ctx(), public.jb_tf_who(uuid), public.jb_tf_meta(), public.jb_tf_pull(bigint, uuid, text, boolean),
  public.jb_tf_push(jsonb), public.jb_tf_staff(), public.jb_tf_set_edit(text, boolean) from public, anon, authenticated;
grant execute on function public.jb_tf_meta(), public.jb_tf_pull(bigint, uuid, text, boolean), public.jb_tf_push(jsonb),
  public.jb_tf_staff(), public.jb_tf_set_edit(text, boolean) to authenticated;
revoke all on sequence public.team_files_rev from public, anon, authenticated;
