-- Emails collected by the free resource library (juiceboxfootball.cc/resources/).
-- The browser may only add a row. Nobody can read, change or delete rows from the browser.
create table if not exists public.jb_leads (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' and length(email) <= 254),
  school text check (school is null or length(school) <= 120),
  role text check (role is null or role in ('Head coach','Defensive coordinator','Offensive coordinator','Position coach','Other')),
  source text not null default 'resources' check (length(source) <= 40),
  created_at timestamptz not null default now()
);
alter table public.jb_leads enable row level security;
drop policy if exists jb_leads_insert on public.jb_leads;
create policy jb_leads_insert on public.jb_leads for insert to anon, authenticated with check (true);
grant insert on public.jb_leads to anon, authenticated;
-- See the list:  select * from public.jb_leads order by created_at desc;
