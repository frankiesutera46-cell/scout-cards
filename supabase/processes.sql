-- Juice Box Football: weekly report, follow-up emails and the support inbox. Safe to run again.
-- Run once, after deploying the functions lead-emails, weekly-report and support (and redeploying trial-emails).

-- Day-3 check-in email: remember who got it.
alter table public.teams add column if not exists nudge_sent_at timestamptz;

-- Library sign-ups: remember who got the follow-up, and who asked to stop.
alter table public.jb_leads add column if not exists welcomed_at timestamptz;
alter table public.jb_leads add column if not exists unsub boolean not null default false;
-- Anyone who signed up before this existed does not get a late email.
update public.jb_leads set welcomed_at = now() where welcomed_at is null and created_at < now() - interval '1 hour';
-- To stop emailing someone:  update public.jb_leads set unsub = true where email = 'coach@school.org';

-- Support messages from the in-app box. Only the support function (service role) reads or writes this.
create table if not exists public.jb_support (
  id bigint generated always as identity primary key,
  email text not null, user_id uuid, message text not null, page text,
  created_at timestamptz not null default now()
);
alter table public.jb_support enable row level security;
-- See the list:  select created_at, email, message from public.jb_support order by created_at desc;

-- One row per weekly report sent, with the numbers in it.
create table if not exists public.jb_reports (
  id bigint generated always as identity primary key,
  sent_at timestamptz not null default now(), body jsonb not null
);
alter table public.jb_reports enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net;
-- Library follow-up: every hour at :41.
select cron.unschedule('jb-lead-emails') where exists (select 1 from cron.job where jobname = 'jb-lead-emails');
select cron.schedule('jb-lead-emails', '41 * * * *', $$
  select net.http_post(url := 'https://lstjgirrhyweokamvcid.supabase.co/functions/v1/lead-emails',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb);
$$);
-- Weekly report: Mondays 13:43 UTC (6:43 am Mountain in winter, 7:43 am in summer).
select cron.unschedule('jb-weekly-report') where exists (select 1 from cron.job where jobname = 'jb-weekly-report');
select cron.schedule('jb-weekly-report', '43 13 * * 1', $$
  select net.http_post(url := 'https://lstjgirrhyweokamvcid.supabase.co/functions/v1/weekly-report',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb);
$$);
