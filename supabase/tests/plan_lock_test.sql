-- Run on a scratch database (see README). Prints pass:/FAIL lines.
create table if not exists public.cards (id bigint generated always as identity primary key, user_id uuid not null, cards_data json, updated_at timestamptz);
grant select, insert, update on public.cards to authenticated;
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000a1','trial@x.co'),('00000000-0000-0000-0000-0000000000a2','ended@x.co'),
 ('00000000-0000-0000-0000-0000000000a3','paid@x.co'),('00000000-0000-0000-0000-0000000000a4','canceled@x.co'),
 ('00000000-0000-0000-0000-0000000000a5','grace@x.co'),('00000000-0000-0000-0000-0000000000a6','latepay@x.co'),
 ('00000000-0000-0000-0000-0000000000a7','comped@x.co'),('00000000-0000-0000-0000-0000000000a8','noteam@x.co'),
 ('00000000-0000-0000-0000-0000000000a9','member@x.co');
insert into public.teams (id, owner, status, trial_ends, current_period_end) values
 ('10000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a1','trialing', now()+interval '3 days', null),
 ('10000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a2','trialing', now()-interval '1 day', null),
 ('10000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a3','active',   now()-interval '30 days', now()+interval '20 days'),
 ('10000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a4','canceled', now()-interval '30 days', now()-interval '2 days'),
 ('10000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000a5','past_due', now()-interval '30 days', now()-interval '2 days'),
 ('10000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a6','past_due', now()-interval '30 days', now()-interval '9 days'),
 ('10000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000a7','comped',   now()-interval '30 days', null),
 ('10000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000a9','trialing', now()-interval '5 days', null);
-- a9 owns an ended trial but is a member of the paid team a3
insert into public.team_members (team_id, email, user_id) values ('10000000-0000-0000-0000-0000000000a3','member@x.co','00000000-0000-0000-0000-0000000000a9');
insert into public.cards (user_id, cards_data) select id, '{"games":[{"cards":[{"n":1}]}]}' from auth.users;

create or replace function pg_temp.try(who text, as_user boolean, newdata text) returns text language plpgsql as $$
declare uid uuid := (select id from auth.users where email = who || '@x.co');
begin
  if as_user then perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
  else perform set_config('request.jwt.claims', '', true); end if;
  update public.cards set cards_data = newdata::json, updated_at = now() where user_id = uid;
  perform set_config('request.jwt.claims', '', true);
  return 'saved';
exception when others then
  perform set_config('request.jwt.claims', '', true);
  return SQLERRM;
end $$;
create or replace function pg_temp.chk(label text, got text, want text) returns text language sql as $$
  select case when got = want then 'pass: ' else 'FAIL: ' end || label || ' -> ' || got $$;

select pg_temp.chk('trial in progress saves',           pg_temp.try('trial',   true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('ended trial is refused',            pg_temp.try('ended',   true, '{"games":[{"cards":[{"n":2}]}]}'), 'JB_PLAN_ENDED');
select pg_temp.chk('paid plan saves',                   pg_temp.try('paid',    true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('canceled plan is refused',          pg_temp.try('canceled',true, '{"games":[{"cards":[{"n":2}]}]}'), 'JB_PLAN_ENDED');
select pg_temp.chk('failed payment inside 7 days saves',pg_temp.try('grace',   true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('failed payment past 7 days refused',pg_temp.try('latepay', true, '{"games":[{"cards":[{"n":2}]}]}'), 'JB_PLAN_ENDED');
select pg_temp.chk('free-forever account saves',        pg_temp.try('comped',  true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('account with no team yet saves',    pg_temp.try('noteam',  true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('member of a paid staff saves',      pg_temp.try('member',  true, '{"games":[{"cards":[{"n":2}]}]}'), 'saved');
select pg_temp.chk('ended plan, same data, not refused',pg_temp.try('ended',   true, '{"games":[{"cards":[{"n":1}]}]}'), 'saved');
select pg_temp.chk('dashboard write on ended plan saves',pg_temp.try('ended',  false,'{"games":[{"cards":[{"n":9}]}]}'), 'saved');
select pg_temp.chk('refused save left the library alone', (select cards_data::text from public.cards c join auth.users u on u.id=c.user_id where u.email='canceled@x.co'), '{"games":[{"cards":[{"n":1}]}]}');
-- ended plan can still read its own library
select pg_temp.chk('ended plan can still read', (select count(*)::text from public.cards c join auth.users u on u.id=c.user_id where u.email='ended@x.co'), '1');
-- a broken lookup must not block a save
alter function public.jb_team_active(public.teams) rename to jb_team_active_x;
select pg_temp.chk('if the plan check breaks, the save goes through', pg_temp.try('canceled', true, '{"games":[{"cards":[{"n":3}]}]}'), 'saved');
alter function public.jb_team_active_x(public.teams) rename to jb_team_active;
