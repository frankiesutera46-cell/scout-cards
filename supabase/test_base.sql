-- TEST database only: the tables and buckets that were made by hand on live before the setup files existed.
-- Copied from the live structure 2026-12-19 (no rows).
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cards_data jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.cards enable row level security;
create policy "Users can view own cards" on public.cards for select using (auth.uid() = user_id);
create policy "Users can insert own cards" on public.cards for insert with check (auth.uid() = user_id);
create policy "Users can update own cards" on public.cards for update using (auth.uid() = user_id);
create policy "Users can delete own cards" on public.cards for delete using (auth.uid() = user_id);

create table public.shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  game_name text,
  data jsonb not null,
  created_at timestamptz default now()
);
alter table public.shares enable row level security;
create policy "Anyone can read shares" on public.shares for select using (true);
create policy "Auth users can create shares" on public.shares for insert with check (auth.uid() = user_id);
create policy "Auth users can update own shares" on public.shares for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('playbooks', 'playbooks', false, 52428800, array['application/pdf']) on conflict (id) do nothing;
create policy "playbooks_read_own" on storage.objects for select using (bucket_id = 'playbooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "playbooks_insert_own" on storage.objects for insert with check (bucket_id = 'playbooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Auth users can delete own playbooks" on storage.objects for delete using (bucket_id = 'playbooks' and auth.uid()::text = (storage.foldername(name))[1]);
