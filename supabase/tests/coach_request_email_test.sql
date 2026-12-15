-- Run on a scratch database after coach_invites.sql and coach_request_email.sql.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000081b1','lee@r.co'),('00000000-0000-0000-0000-0000000081b2','max@r.co'),('00000000-0000-0000-0000-0000000081b3','nia@r.co');
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@r.co'),'email',who||'@r.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns uuid language sql as $$ select id from auth.users where email = who||'@r.co' $$;
select pg_temp.run('lee','select public.jb_profile_save(''Lee Long'',''Alta'',''DC'',''UT'','''','''',false)::text') \gset a_
select pg_temp.run('nia','select public.jb_profile_save(''Nia Nash'',''Lehi'',''HC'',''UT'','''','''',true)::text') \gset b_
create temp table q1 as select pg_temp.run('lee','select public.jb_friend_request_email('' Max@R.co '')::text') j;
create temp table q2 as select pg_temp.run('lee','select public.jb_friends()::text') j;
select pg_temp.ck('a request made by typing an email shows that email on my waiting list', (select j::json->'outgoing'->0->>'email' from q2)='max@r.co' and (select j::json->'outgoing'->0->>'name' from q2)='', (select j from q2));
select pg_temp.ck('the coach it went to does not get my email from it', pg_temp.run('max','select public.jb_friends()::text') not like '%lee@r.co%' and (pg_temp.run('max','select public.jb_friends()::text')::json->'incoming'->0->>'name')='Lee Long');
create temp table q3 as select pg_temp.run('lee','select public.jb_friend_request('''||pg_temp.id('nia')||''')::text') j;
create temp table q4 as select pg_temp.run('lee','select public.jb_friends()::text') j;
select pg_temp.ck('a request made from the directory still shows no email', (select count(*) from json_array_elements((select j::json->'outgoing' from q4)) x where x->>'name'='Nia Nash' and x->>'email' is null)=1 and (select j from q4) not like '%nia@r.co%', (select j from q4));
create temp table q5 as select pg_temp.run('lee','select public.jb_friend_request_email(''nia@r.co'')::text') j;
select pg_temp.ck('typing that coach''s email afterwards adds it to the same request, no second request', (select count(*) from json_array_elements(pg_temp.run('lee','select public.jb_friends()::text')::json->'outgoing') x where x->>'email'='nia@r.co')=1 and (select count(*) from public.coach_links where requested_by=pg_temp.id('lee'))=2);
create temp table q6 as select pg_temp.run('lee','select public.jb_friend_request_email(''nobody@r.co'')::text') j;
create temp table q7 as select pg_temp.run('lee','select public.jb_friends()::text') j;
select pg_temp.ck('an address I invited that has no account shows under invited', (select j::json->'invited'->0->>'email' from q7)='nobody@r.co' and (select j::json->'invited'->0->>'emailed' from q7)='false' and (select json_array_length(j::json->'invited') from q7)=1, (select j from q7));
select pg_temp.ck('another coach sees none of my invites', (pg_temp.run('max','select public.jb_friends()::text')::json->>'invited')='[]');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000081b9','nobody@r.co');
select pg_temp.ck('once he signs up the invite becomes a normal request and leaves my invited list', (select set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000081b9','email','nobody@r.co')::text, true)) is not null and (public.jb_friends()->'incoming'->0->>'name')='Lee Long' and (select set_config('request.jwt.claims','',true)) is not null);
select pg_temp.ck('and my list then shows him as waiting, invited list empty', (pg_temp.run('lee','select public.jb_friends()::text')::json->>'invited')='[]' and json_array_length(pg_temp.run('lee','select public.jb_friends()::text')::json->'outgoing')=3);
create temp table q8 as select pg_temp.run('max','select public.jb_friend_respond('''||pg_temp.id('lee')||''',true)::text') j;
select pg_temp.ck('accepting still works and friends still carry each other''s email', (pg_temp.run('lee','select public.jb_friends()::text')::json->'friends'->0->>'email')='max@r.co');
-- backfill rule
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000081c1','old1@r.co'),('00000000-0000-0000-0000-0000000081c2','old2@r.co');
insert into public.coach_profiles (user_id, name, listed) values ('00000000-0000-0000-0000-0000000081c2','Listed Old', true);
insert into public.coach_links (a, b, status, requested_by) values (least(pg_temp.id('lee'),'00000000-0000-0000-0000-0000000081c1'::uuid), greatest(pg_temp.id('lee'),'00000000-0000-0000-0000-0000000081c1'::uuid), 'pending', pg_temp.id('lee')),
  (least(pg_temp.id('lee'),'00000000-0000-0000-0000-0000000081c2'::uuid), greatest(pg_temp.id('lee'),'00000000-0000-0000-0000-0000000081c2'::uuid), 'pending', pg_temp.id('lee'));
update public.coach_links l set asked_email = lower(u.email) from auth.users u where l.status = 'pending' and l.asked_email is null and u.id = case when l.requested_by = l.a then l.b else l.a end and not exists (select 1 from public.coach_profiles p where p.user_id = u.id and p.listed);
select pg_temp.ck('filling in older requests: an unlisted coach gets his email filled, a listed one is left blank', (select asked_email from public.coach_links where '00000000-0000-0000-0000-0000000081c1' in (a,b))='old1@r.co' and (select asked_email is null from public.coach_links where '00000000-0000-0000-0000-0000000081c2' in (a,b)));
