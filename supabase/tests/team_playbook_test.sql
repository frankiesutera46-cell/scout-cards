-- Run on a scratch database after billing.sql, playbook tables, team_roles.sql, comp_staff.sql and
-- team_playbook.sql (with a stand-in storage.objects). Prints pass:/FAIL lines.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000d1','phead@x.co'),('00000000-0000-0000-0000-0000000000d2','pview@x.co'),
 ('00000000-0000-0000-0000-0000000000d3','pmake@x.co'),('00000000-0000-0000-0000-0000000000d4','pnone@x.co'),
 ('00000000-0000-0000-0000-0000000000d5','pout@x.co'),('00000000-0000-0000-0000-0000000000d6','pfree@x.co'),
 ('00000000-0000-0000-0000-0000000000d7','pfreestaff@x.co');
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('40000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d1','Paid Head','active',10, now()-interval '30 days', now()+interval '20 days');
insert into public.teams (id, owner, name, status, seats, trial_ends, staff_seats) values
 ('40000000-0000-0000-0000-0000000000d6','00000000-0000-0000-0000-0000000000d6','Free Head','comped',1000, now()-interval '30 days', 5);
insert into public.team_members (team_id, email, user_id, joined_at, role) values
 ('40000000-0000-0000-0000-0000000000d1','pview@x.co','00000000-0000-0000-0000-0000000000d2', now(),'viewer'),
 ('40000000-0000-0000-0000-0000000000d1','pmake@x.co','00000000-0000-0000-0000-0000000000d3', now(),'creator'),
 ('40000000-0000-0000-0000-0000000000d1','pnone@x.co','00000000-0000-0000-0000-0000000000d4', now(),'none'),
 ('40000000-0000-0000-0000-0000000000d6','pfreestaff@x.co','00000000-0000-0000-0000-0000000000d7', now(),'viewer');
insert into public.call_playbooks (user_id, data) values
 ('00000000-0000-0000-0000-0000000000d1','{"calls":[{"name":"Tite Mint","front":"Tite","imgs":["00000000-0000-0000-0000-0000000000d1/a.jpg"]},{"name":"Over Sky"}],"ocalls":[{"name":"Mesh"}],"side":"def","shareId":"SECRET-SHARE"}'),
 ('00000000-0000-0000-0000-0000000000d2','{"calls":[{"name":"Viewer own call"}]}'),
 ('00000000-0000-0000-0000-0000000000d6','{"calls":[{"name":"Free head call"}]}');
insert into storage.objects (bucket_id, name) values
 ('playbook-cards','00000000-0000-0000-0000-0000000000d1/a.jpg'),('playbook-cards','00000000-0000-0000-0000-0000000000d1/b.jpg'),
 ('playbook-cards','00000000-0000-0000-0000-0000000000d2/mine.jpg'),('playbook-cards','00000000-0000-0000-0000-0000000000d5/other.jpg'),
 ('playbook-cards','00000000-0000-0000-0000-0000000000d6/free.jpg'),('playbooks','00000000-0000-0000-0000-0000000000d1/install.pdf');

create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
-- run a statement as a signed-in coach, with the same database role the app uses (so table rules apply)
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@x.co'),'email',who||'@x.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;

create temp table p1 as select pg_temp.run('pview','select public.jb_team_playbook()::text') j;
select pg_temp.ck('viewer: gets the head coach''s playbook, both sides', (select j::json->>'ok' from p1)='true' and (select j::json->>'role' from p1)='viewer' and (select json_array_length(j::json->'data'->'calls') from p1)=2 and (select j::json->'data'->'ocalls'->0->>'name' from p1)='Mesh' and (select j::json->>'teamName' from p1)='Paid Head', (select j from p1));
select pg_temp.ck('viewer: the head coach''s share link id is not handed over', (select j from p1) not like '%SECRET-SHARE%' and (select j from p1) not like '%shareId%');
select pg_temp.ck('viewer: does not get his own playbook back', (select j from p1) not like '%Viewer own%');
create temp table p2 as select pg_temp.run('pmake','select public.jb_team_playbook()::text') j;
select pg_temp.ck('creator: gets it with role creator', (select j::json->>'role' from p2)='creator' and (select json_array_length(j::json->'data'->'calls') from p2)=2);
create temp table p3 as select pg_temp.run('pnone','select public.jb_team_playbook()::text') j;
select pg_temp.ck('own-plays-only coach: nothing', (select j::json->>'ok' from p3)='false' and (select j from p3) not like '%Tite%', (select j from p3));
create temp table p4 as select pg_temp.run('pout','select public.jb_team_playbook()::text') j;
select pg_temp.ck('a coach on no staff: nothing', (select j::json->>'ok' from p4)='false');
create temp table p5 as select pg_temp.run('phead','select public.jb_team_playbook()::text') j;
select pg_temp.ck('the head coach himself: nothing (it is already his)', (select j::json->>'ok' from p5)='false');
create temp table p6 as select pg_temp.run(null,'select public.jb_team_playbook()::text') j;
select pg_temp.ck('signed out: nothing', (select j::json->>'ok' from p6)='false' or (select j from p6) like 'ERR:%', (select j from p6));
create temp table p7 as select pg_temp.run('pfreestaff','select public.jb_team_playbook()::text') j;
select pg_temp.ck('staff of a free-forever head coach with staff seats: gets his playbook', (select j::json->>'ok' from p7)='true' and (select j::json->'data'->'calls'->0->>'name' from p7)='Free head call', (select j from p7));

-- pictures
create temp table s1 as select pg_temp.run('pview','select string_agg(name, '','' order by name) from storage.objects') j;
select pg_temp.ck('viewer: can read his own pictures and the head coach''s, nobody else''s', (select j from s1)='00000000-0000-0000-0000-0000000000d1/a.jpg,00000000-0000-0000-0000-0000000000d1/b.jpg,00000000-0000-0000-0000-0000000000d2/mine.jpg', (select j from s1));
create temp table s2 as select pg_temp.run('pnone','select coalesce(string_agg(name, '','' order by name),''none'') from storage.objects') j;
select pg_temp.ck('own-plays-only coach: reads none of the head coach''s pictures', (select j from s2)='none', (select j from s2));
create temp table s3 as select pg_temp.run('pout','select string_agg(name, '','' order by name) from storage.objects') j;
select pg_temp.ck('a coach on no staff: only his own', (select j from s3)='00000000-0000-0000-0000-0000000000d5/other.jpg', (select j from s3));
create temp table s4 as select pg_temp.run('phead','select count(*)::text from storage.objects') j;
select pg_temp.ck('head coach: reads his own two pictures, not his staff''s', (select j from s4)='2', (select j from s4));
create temp table s5 as select pg_temp.run('pview','with d as (delete from storage.objects where name like ''00000000-0000-0000-0000-0000000000d1/%'' returning 1) select count(*)::text from d') j;
select pg_temp.ck('viewer: cannot delete the head coach''s pictures', (select j from s5)='0' and (select count(*) from storage.objects where name like '00000000-0000-0000-0000-0000000000d1/%')=3, (select j from s5));
create temp table s6 as select pg_temp.run('pmake','with d as (update storage.objects set name = name||''x'' where name like ''00000000-0000-0000-0000-0000000000d1/%'' returning 1) select count(*)::text from d') j;
select pg_temp.ck('creator: cannot change the head coach''s pictures', (select j from s6)='0', (select j from s6));
create temp table s7 as select pg_temp.run('pmake','insert into storage.objects (bucket_id, name) values (''playbook-cards'',''00000000-0000-0000-0000-0000000000d1/evil.jpg'') returning name') j;
select pg_temp.ck('creator: cannot add a picture to the head coach''s folder', (select j from s7) like 'ERR:%' and not exists (select 1 from storage.objects where name like '%evil%'), (select j from s7));
create temp table s8 as select pg_temp.run('pview','select count(*)::text from storage.objects where bucket_id = ''playbooks''') j;
select pg_temp.ck('the head coach''s other storage (install PDFs) stays closed', (select j from s8)='0', (select j from s8));
create temp table s9 as select pg_temp.run('pview','with d as (update public.call_playbooks set data = ''{"calls":[]}'' where user_id = ''00000000-0000-0000-0000-0000000000d1'' returning 1) select count(*)::text from d') j;
select pg_temp.ck('viewer: cannot write the head coach''s playbook row directly', (select j from s9)='0' and (select data::text from public.call_playbooks where user_id='00000000-0000-0000-0000-0000000000d1') like '%Tite Mint%', (select j from s9));
create temp table s10 as select pg_temp.run('pview','select count(*)::text from public.call_playbooks') j;
select pg_temp.ck('viewer: reading the playbook table directly still shows only his own row', (select j from s10)='1', (select j from s10));
-- access taken away
update public.team_members set role = 'none' where email = 'pview@x.co';
create temp table s11 as select pg_temp.run('pview','select (select public.jb_team_playbook()->>''ok'')||''/''||(select count(*) from storage.objects)::text') j;
select pg_temp.ck('role taken away: playbook and pictures close at once', (select j from s11)='false/1', (select j from s11));
