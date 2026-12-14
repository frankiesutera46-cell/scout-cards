-- Run on a scratch database after billing.sql, team_roles.sql and comp_staff.sql. Prints pass:/FAIL lines.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000c1','fhead@x.co'),('00000000-0000-0000-0000-0000000000c2','fstaff1@x.co'),
 ('00000000-0000-0000-0000-0000000000c3','fstaff2@x.co'),('00000000-0000-0000-0000-0000000000c4','solo@x.co'),
 ('00000000-0000-0000-0000-0000000000c5','sololisted@x.co'),('00000000-0000-0000-0000-0000000000c6','paidhead@x.co'),
 ('00000000-0000-0000-0000-0000000000c7','expired@x.co');
insert into public.teams (id, owner, name, status, seats, trial_ends) values
 ('30000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c1','Free with staff','comped',1000, now()-interval '30 days'),
 ('30000000-0000-0000-0000-0000000000c4','00000000-0000-0000-0000-0000000000c4','Free solo','comped',1000, now()-interval '30 days'),
 ('30000000-0000-0000-0000-0000000000c7','00000000-0000-0000-0000-0000000000c7','','trialing',1, now()-interval '3 days');
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('30000000-0000-0000-0000-0000000000c6','00000000-0000-0000-0000-0000000000c6','Paid','active',2, now()-interval '30 days', now()+interval '20 days');
insert into public.cards (user_id, cards_data, updated_at) values
 ('00000000-0000-0000-0000-0000000000c1','{"games":[{"name":"Free head file","cards":[{"play":"a"}]}]}', now()),
 ('00000000-0000-0000-0000-0000000000c4','{"games":[{"name":"Solo file","cards":[{"play":"s"}]}]}', now());
-- someone listed by hand on a solo free-forever team, with a role: must still get nothing
insert into public.team_members (team_id, email, user_id, joined_at, role) values ('30000000-0000-0000-0000-0000000000c4','sololisted@x.co','00000000-0000-0000-0000-0000000000c5', now(),'creator');

create or replace function pg_temp.as_(who text) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@x.co'),'email',who||'@x.co')::text end, true) $$;
create or replace function pg_temp.call(who text, q text) returns text language plpgsql as $$
declare j text; begin perform pg_temp.as_(who); begin execute 'select ('||q||')::text' into j; exception when others then perform pg_temp.as_(null); return 'ERR: '||sqlerrm; end; perform pg_temp.as_(null); return j; end $$;
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;

select pg_temp.ck('every team starts with 0 staff seats', (select count(*) from public.teams where staff_seats <> 0)=0);
create temp table o1 as select pg_temp.call('solo','public.jb_invite(''x@y.co'')') j;
select pg_temp.ck('solo free forever: invite still refused', (select j from o1) like 'ERR: Free forever covers just your account%', (select j from o1));
create temp table o2 as select pg_temp.call('solo','public.jb_access()') j;
select pg_temp.ck('solo free forever: access says owner, comped, 0 staff seats', (select j::json->>'role' from o2)='owner' and (select j::json->>'status' from o2)='comped' and (select j::json->>'staffSeats' from o2)='0', (select j from o2));
create temp table o3 as select pg_temp.call('sololisted','public.jb_team_library()') j;
select pg_temp.ck('listed on a solo free-forever team with a role: no plays', (select j::json->>'ok' from o3)='false', (select j from o3));
create temp table o4 as select pg_temp.call('sololisted','public.jb_access()') j;
select pg_temp.ck('listed on a solo free-forever team: not covered, gets his own trial', (select j::json->>'role' from o4)='owner' and (select j::json->>'status' from o4)='trialing', (select j from o4));

update public.teams set staff_seats = 2 where id = '30000000-0000-0000-0000-0000000000c1';
create temp table o5 as select pg_temp.call('fhead','public.jb_invite(''fstaff1@x.co'')') j;
create temp table o6 as select pg_temp.call('fhead','public.jb_invite(''fstaff2@x.co'')') j;
create temp table o7 as select pg_temp.call('fhead','public.jb_invite(''third@x.co'')') j;
select pg_temp.ck('free forever with 2 staff seats: first two invites go through', (select j from o5) not like 'ERR:%' and (select j from o6) not like 'ERR:%' and (select count(*) from public.team_members where team_id='30000000-0000-0000-0000-0000000000c1')=2, (select j from o5)||(select j from o6));
select pg_temp.ck('third invite refused with the staff-seat message', (select j from o7)='ERR: All 2 staff seats are in use.', (select j from o7));
select pg_temp.ck('head coach sees staffSeats 2, 3 used, both staff listed', (select j::json->>'staffSeats' from o6)='2' and (select j::json->>'used' from o6)='3' and (select json_array_length(j::json->'members') from o6)=2 and (select j::json->>'role' from o6)='owner', (select j from o6));
create temp table o8 as select pg_temp.call('fstaff1','public.jb_access()') j;
select pg_temp.ck('staff coach signs in: covered as coach on that team, active', (select j::json->>'role' from o8)='coach' and (select j::json->>'status' from o8)='comped' and (select j::json->>'active' from o8)='true' and (select j::json->>'teamName' from o8)='Free with staff' and (select json_array_length(j::json->'members') from o8)=0, (select j from o8));
select pg_temp.ck('staff coach did not get a team of his own made', not exists (select 1 from public.teams where owner='00000000-0000-0000-0000-0000000000c2'));
select pg_temp.ck('staff coach can save his own cards', public.jb_user_can_save('00000000-0000-0000-0000-0000000000c2'));
create temp table o9 as select pg_temp.call('fstaff1','public.jb_team_library()') j;
select pg_temp.ck('staff coach with no role yet: no plays', (select j::json->>'ok' from o9)='false', (select j from o9));
create temp table o10 as select pg_temp.call('fhead','public.jb_set_member_role(''fstaff1@x.co'',''viewer'')') j;
create temp table o11 as select pg_temp.call('fstaff1','public.jb_team_library()') j;
select pg_temp.ck('head coach sets viewer, staff coach now opens the head coach''s file', (select j from o10) not like 'ERR:%' and (select j::json->>'ok' from o11)='true' and (select j::json->>'role' from o11)='viewer' and (select j::json->'games'->0->>'name' from o11)='Free head file', (select j from o11));
create temp table o12 as select pg_temp.call('fstaff2','public.jb_team_library()') j;
select pg_temp.ck('the other staff coach (never signed in, no role) gets nothing', (select j::json->>'ok' from o12)='false');
-- a coach whose own trial ran out, then invited
update public.teams set staff_seats = 3 where id = '30000000-0000-0000-0000-0000000000c1';
create temp table o13 as select pg_temp.call('fhead','public.jb_invite(''expired@x.co'')') j;
create temp table o14 as select pg_temp.call('expired','public.jb_access()') j;
select pg_temp.ck('a coach with an ended trial, once invited, is covered', (select j from o13) not like 'ERR:%' and (select j::json->>'role' from o14)='coach' and (select j::json->>'active' from o14)='true', (select j from o14));
-- turning it back off
update public.teams set staff_seats = 0 where id = '30000000-0000-0000-0000-0000000000c1';
create temp table o15 as select pg_temp.call('fstaff1','public.jb_team_library()') j;
create temp table o16 as select pg_temp.call('fstaff1','public.jb_access()') j;
select pg_temp.ck('seats set back to 0: plays close and the coach is on his own again', (select j::json->>'ok' from o15)='false' and (select j::json->>'role' from o16)='owner', (select j from o15)||(select j from o16));
-- paid teams unchanged
create temp table o17 as select pg_temp.call('paidhead','public.jb_invite(''p1@x.co'')') j;
create temp table o18 as select pg_temp.call('paidhead','public.jb_invite(''p2@x.co'')') j;
select pg_temp.ck('paid 2-seat team: one invite fits, the second gets the old message', (select j from o17) not like 'ERR:%' and (select j from o18)='ERR: All 2 seats are in use. Add seats to invite more coaches.', (select j from o18));
