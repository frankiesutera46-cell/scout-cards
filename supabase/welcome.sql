-- Juice Box Football: welcome email bookkeeping. Run once after billing.sql. Safe to run again.
-- The welcome-email function sets welcomed_at so each new trial account gets the email once.
alter table public.teams add column if not exists welcomed_at timestamptz;
-- Early members (free forever) never get the trial welcome email.
update public.teams set welcomed_at = coalesce(welcomed_at, now()) where status = 'comped';
