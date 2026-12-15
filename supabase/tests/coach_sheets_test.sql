-- Run on a scratch database after coach_network.sql ... coach_push.sql and coach_sheets.sql.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-00000000d5e1','rob@r.co',now()),('00000000-0000-0000-0000-00000000d5e2','sal@r.co',now());
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@r.co'),'email',who||'@r.co')::text end, true);
  if who is null then set local role anon; else set local role authenticated; end if;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns uuid language sql as $$ select id from auth.users where email = who||'@r.co' $$;
create temp table s1 as select pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','Tuesday install','{"tool":"install","count":6,"sheet":{"title":"Tuesday install","per":6,"num":true,"slots":[0,1,null]},"games":[{"name":"Tuesday install","cards":[{"play":"A"},{"play":"B"}]}]}'::jsonb,'run it')::text$q$) j;
select pg_temp.ck('an install sheet can be sent', (select j::json->>'ok' from s1)='true', (select j from s1));
select pg_temp.ck('it is kept as a sheet with its count', (select kind||':'||items from public.coach_shares where from_user=pg_temp.id('rob') and title='Tuesday install')='sheet:6');
create temp table s2 as select pg_temp.run('sal','select public.jb_share_inbox()::text') j;
select pg_temp.ck('the coach who got it sees which tool it is for', (select j::json->0->>'kind' from s2)='sheet' and (select j::json->0->>'tool' from s2)='install' and (select j::json->0->>'title' from s2)='Tuesday install', (select j from s2));
create temp table s3 as select pg_temp.run('sal','select public.jb_share_open('''||(select (j::json->0->>'id') from s2)||''')::text') j;
select pg_temp.ck('opening it returns the sheet and its plays', (select j::json->'payload'->>'tool' from s3)='install' and (select json_array_length(j::json->'payload'->'games'->0->'cards') from s3)=2 and (select j::json->'payload'->'sheet'->>'per' from s3)='6', left((select j from s3),200));
select pg_temp.ck('a call sheet (no plays at all) can be sent', pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','Skyridge','{"tool":"callsheet","count":1,"side":"def","sheet":{"title":"CALL SHEET","sections":[{"n":"1st","calls":"Mint\nTite"}]}}'::jsonb)::text$q$)::json->>'ok'='true');
select pg_temp.ck('play sheet, wristband cards and a Teaching Card are accepted too',
  pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','P','{"tool":"playsheet","count":1,"games":[{"name":"P","cards":[{"play":"A"}]}]}'::jsonb)::text$q$)::json->>'ok'='true'
  and pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','W','{"tool":"wristband","count":40,"wb":{"src":"typed","typed":"a\nb"}}'::jsonb)::text$q$)::json->>'ok'='true'
  and pg_temp.run('rob', ('select public.jb_share_send(array[''sal@r.co''],''sheet'',''T'',''{"tool":"teaching","count":1,"file":{"path":"x"}}''::jsonb,'''',array['''||pg_temp.id('rob')||'/shared/k1/teaching.mp4''])::text'))::json->>'ok'='true');
select pg_temp.ck('a Teaching Card file in someone else''s folder is refused', pg_temp.run('rob', ('select public.jb_share_send(array[''sal@r.co''],''sheet'',''T'',''{"tool":"teaching","count":1}''::jsonb,'''',array['''||pg_temp.id('sal')||'/shared/k1/teaching.mp4''])::text')) like 'ERR:%not yours%');
select pg_temp.ck('the receiver may read the Teaching Card file, a stranger''s path he may not', pg_temp.run('sal','select public.jb_share_can_read('''||pg_temp.id('rob')||'/shared/k1/teaching.mp4'')::text')='true' and pg_temp.run('sal','select public.jb_share_can_read('''||pg_temp.id('rob')||'/shared/other/teaching.mp4'')::text')='false');
select pg_temp.ck('an unknown tool is refused', pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','X','{"tool":"malware","count":1}'::jsonb)::text$q$) like 'ERR:%Nothing to send%'
  and pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','X','{"count":1}'::jsonb)::text$q$) like 'ERR:%Nothing to send%');
create temp table c1 as select pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','C1','{"tool":"install","count":"99999999999"}'::jsonb)::text$q$) j;
create temp table c2 as select pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'sheet','C2','{"tool":"install","count":"-5; drop"}'::jsonb)::text$q$) j;
select pg_temp.ck('a made-up count cannot break it', (select j::json->>'ok' from c1)='true' and (select j::json->>'ok' from c2)='true'
  and (select string_agg(items::text,',' order by title) from public.coach_shares where title in ('C1','C2'))='1,1');
select pg_temp.ck('a kind that does not exist is still refused', pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'virus','X','{"tool":"install"}'::jsonb)::text$q$) like 'ERR:%');
create temp table c3 as select pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'cards','Plays','{"games":[{"name":"G","cards":[{"play":"A"},{"play":"B"},{"play":"C"}]}]}'::jsonb)::text$q$) j;
select pg_temp.ck('plays still send as before, with their count', (select j::json->>'ok' from c3)='true'
  and (select items from public.coach_shares where title='Plays')=3 and pg_temp.run('rob', $q$select public.jb_share_send(array['sal@r.co'],'cards','None','{"games":[]}'::jsonb)::text$q$) like 'ERR:%');
create temp table s4 as select pg_temp.run('sal','select public.jb_share_inbox()::text') j;
select pg_temp.ck('for plays the inbox carries no tool', (select count(*) from json_array_elements((select j::json from s4)) x where x->>'kind'='cards' and x->>'tool' is null)=1);
select pg_temp.ck('too much at once is still refused for a sheet', pg_temp.run('rob', 'select public.jb_share_send(array[''sal@r.co''],''sheet'',''Big'',jsonb_build_object(''tool'',''install'',''pad'',repeat(''x'',2100000)))::text') like 'ERR:%too much%');
select pg_temp.ck('signed out: still refused', pg_temp.run(null, $q$select public.jb_share_send(array['sal@r.co'],'sheet','X','{"tool":"install"}'::jsonb)::text$q$) like 'ERR:%');
