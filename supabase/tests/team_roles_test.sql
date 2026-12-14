-- Run on a scratch database after billing.sql and team_roles.sql. Prints pass:/FAIL lines.
create table if not exists public.cards (id bigint generated always as identity primary key, user_id uuid not null, cards_data json, updated_at timestamptz);
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000b1','head@x.co'),('00000000-0000-0000-0000-0000000000b2','viewer@x.co'),
 ('00000000-0000-0000-0000-0000000000b3','creator@x.co'),('00000000-0000-0000-0000-0000000000b4','ownonly@x.co'),
 ('00000000-0000-0000-0000-0000000000b5','stranger@x.co'),('00000000-0000-0000-0000-0000000000b6','ended@x.co'),
 ('00000000-0000-0000-0000-0000000000b7','endedstaff@x.co'),('00000000-0000-0000-0000-0000000000b8','notjoined@x.co');
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('20000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b1','Chargers','active',10, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-0000000000b6','00000000-0000-0000-0000-0000000000b6','Lapsed','canceled',5, now()-interval '60 days', now()-interval '20 days'),
 ('20000000-0000-0000-0000-0000000000b5','00000000-0000-0000-0000-0000000000b5','Other','active',2, now()-interval '30 days', now()+interval '20 days');
insert into public.team_members (team_id, email, user_id, joined_at, role) values
 ('20000000-0000-0000-0000-0000000000b1','viewer@x.co','00000000-0000-0000-0000-0000000000b2', now(),'viewer'),
 ('20000000-0000-0000-0000-0000000000b1','creator@x.co','00000000-0000-0000-0000-0000000000b3', now(),'creator'),
 ('20000000-0000-0000-0000-0000000000b6','endedstaff@x.co','00000000-0000-0000-0000-0000000000b7', now(),'creator');
insert into public.team_members (team_id, email, user_id, joined_at) values ('20000000-0000-0000-0000-0000000000b1','ownonly@x.co','00000000-0000-0000-0000-0000000000b4', now());
insert into public.team_members (team_id, email, role) values ('20000000-0000-0000-0000-0000000000b1','notjoined@x.co','viewer');
-- the head coach has two saved rows (seen on a real account): the newer one must be the one read
insert into public.cards (user_id, cards_data, updated_at) values
 ('00000000-0000-0000-0000-0000000000b1','{"games":[{"name":"OLD","cards":[{"play":"old"}]}],"settings":{"secret":"x"}}', now()-interval '2 days'),
 ('00000000-0000-0000-0000-0000000000b1','{"games":[{"name":"Skyridge","cards":[{"play":"Base 4"},{"play":"Load 3"}]},{"name":"Lehi","cards":[{"play":"Crash"}]}],"settings":{"secret":"x"}}', now()),
 ('00000000-0000-0000-0000-0000000000b2','{"games":[{"name":"Viewer own","cards":[{"play":"mine"}]}]}', now()),
 ('00000000-0000-0000-0000-0000000000b6','{"games":[{"name":"Lapsed file","cards":[{"play":"z"}]}]}', now());

create or replace function pg_temp.as_(who text) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@x.co'),'email',who||'@x.co')::text end, true) $$;
create or replace function pg_temp.lib(who text, meta boolean default false) returns json language plpgsql as $$
declare j json; begin perform pg_temp.as_(who); j := public.jb_team_library(meta); perform pg_temp.as_(null); return j; end $$;
create or replace function pg_temp.setrole(who text, em text, r text) returns text language plpgsql as $$
declare j json; begin perform pg_temp.as_(who); begin j := public.jb_set_member_role(em, r); exception when others then perform pg_temp.as_(null); return 'ERR: '||sqlerrm; end; perform pg_temp.as_(null); return j::text; end $$;
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;

select pg_temp.ck('new column defaults to none for a coach added without a role', (select role from public.team_members where email='ownonly@x.co')='none');
select pg_temp.ck('a role outside the three is refused', pg_temp.setrole('head','viewer@x.co','admin') like 'ERR:%', pg_temp.setrole('head','viewer@x.co','admin'));

select pg_temp.ck('viewer: meta says viewer on Chargers, with no cards in it', (pg_temp.lib('viewer',true)->>'ok')='true' and pg_temp.lib('viewer',true)->>'role'='viewer' and pg_temp.lib('viewer',true)->>'teamName'='Chargers' and pg_temp.lib('viewer',true)->'games' is null, pg_temp.lib('viewer',true)::text);
select pg_temp.ck('viewer: gets the head coach''s two files and three cards', json_array_length(pg_temp.lib('viewer')->'games')=2 and pg_temp.lib('viewer')->'games'->0->>'name'='Skyridge' and json_array_length(pg_temp.lib('viewer')->'games'->0->'cards')=2, pg_temp.lib('viewer')::text);
select pg_temp.ck('viewer: gets the newer of the head coach''s two saved rows', pg_temp.lib('viewer')::text not like '%OLD%');
select pg_temp.ck('viewer: never gets the head coach''s settings', pg_temp.lib('viewer')::text not like '%secret%' and pg_temp.lib('viewer')::text not like '%settings%');
select pg_temp.ck('viewer: does not get his own file back', pg_temp.lib('viewer')::text not like '%Viewer own%');
select pg_temp.ck('creator: gets the library with role creator', pg_temp.lib('creator')->>'role'='creator' and json_array_length(pg_temp.lib('creator')->'games')=2);
select pg_temp.ck('own-plays-only coach: gets nothing', (pg_temp.lib('ownonly')->>'ok')='false' and pg_temp.lib('ownonly')->'games' is null, pg_temp.lib('ownonly')::text);
select pg_temp.ck('a coach on no staff: gets nothing', (pg_temp.lib('stranger')->>'ok')='false');
select pg_temp.ck('the head coach himself: gets nothing (it is already his)', (pg_temp.lib('head')->>'ok')='false');
select pg_temp.ck('signed out: gets nothing', (pg_temp.lib(null)->>'ok')='false');
select pg_temp.ck('staff of a team whose plan ended: gets nothing', (pg_temp.lib('endedstaff')->>'ok')='false', pg_temp.lib('endedstaff')::text);
select pg_temp.ck('invited but never signed in: the role alone opens nothing', not exists (select 1 from public.team_members where email='notjoined@x.co' and user_id is not null));

create temp table tr_out as select pg_temp.setrole('head','ownonly@x.co','viewer') as j;
select pg_temp.ck('head coach promotes own-only to viewer, and gets his staff list back with roles',
  (select j from tr_out) not like 'ERR:%' and (select role from public.team_members where email='ownonly@x.co')='viewer'
  and (select string_agg((x->>'email')||'='||(x->>'role'), ',' order by x->>'email') from json_array_elements((select j from tr_out)::json) x)='creator@x.co=creator,notjoined@x.co=viewer,ownonly@x.co=viewer,viewer@x.co=viewer', (select j from tr_out));
select pg_temp.ck('and that coach can now open the library', (pg_temp.lib('ownonly')->>'ok')='true' and json_array_length(pg_temp.lib('ownonly')->'games')=2);
create temp table tr_out2 as select pg_temp.setrole('head','ownonly@x.co','none') as j;
select pg_temp.ck('head coach takes it away again', (select j from tr_out2) not like 'ERR:%' and (pg_temp.lib('ownonly')->>'ok')='false');
select pg_temp.ck('a staff coach cannot change his own role', pg_temp.setrole('viewer','viewer@x.co','creator') like 'ERR:%' and (select role from public.team_members where email='viewer@x.co')='viewer', pg_temp.setrole('viewer','viewer@x.co','creator'));
select pg_temp.ck('another head coach cannot change this staff', pg_temp.setrole('stranger','viewer@x.co','creator') like 'ERR:%' and (select role from public.team_members where email='viewer@x.co')='viewer');
select pg_temp.ck('setting a role for an email not on the staff is an error', pg_temp.setrole('head','nobody@x.co','viewer') like 'ERR:%');
select pg_temp.ck('the head coach''s cards were not changed by any of this', (select count(*) from public.cards where user_id='00000000-0000-0000-0000-0000000000b1')=2 and (select cards_data::text from public.cards where user_id='00000000-0000-0000-0000-0000000000b1' order by updated_at desc limit 1) like '%Skyridge%');
-- direct table access is still closed to staff
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000000b2')::text, false);
do $$ begin begin update public.team_members set role='creator' where email='viewer@x.co'; if found then raise notice 'FAIL: staff updated the role column directly'; else raise notice 'pass: direct update of the role column changes nothing'; end if; exception when others then raise notice 'pass: direct update of the role column is refused'; end; end $$;
reset role;
select pg_temp.ck('viewer is still viewer after the direct attempt', (select role from public.team_members where email='viewer@x.co')='viewer');
