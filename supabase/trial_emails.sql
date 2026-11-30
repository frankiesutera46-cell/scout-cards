-- Trial reminder emails: remember who got which email, and run the sender every hour.
alter table public.teams add column if not exists reminder_sent_at timestamptz;
alter table public.teams add column if not exists ended_sent_at timestamptz;
-- Trials that already ended before this existed don't get a late "trial ended" email.
update public.teams set ended_sent_at = now() where status = 'trialing' and trial_ends < now() - interval '3 days' and ended_sent_at is null;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('jb-trial-emails') where exists (select 1 from cron.job where jobname = 'jb-trial-emails');
select cron.schedule('jb-trial-emails', '17 * * * *', $$
  select net.http_post(
    url := 'https://lstjgirrhyweokamvcid.supabase.co/functions/v1/trial-emails',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb
  );
$$);
