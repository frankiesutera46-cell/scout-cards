-- Run on a scratch database after billing.sql ... and saved_sheets.sql.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-00000000e6f1','tia@r.co',now()),('00000000-0000-0000-0000-00000000e6f2','uma@r.co',now());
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
create temp table a1 as select pg_temp.run('tia', $q$select public.jb_saved_add('install','  Tuesday install  ','{"tool":"install","count":6,"sheet":{"per":6},"games":[{"name":"T","cards":[{"play":"A"}]}]}'::jsonb)::text$q$) j;
select pg_temp.ck('a coach can save a sheet', (select j::json->>'ok' from a1)='true' and (select count(*) from public.saved_sheets where user_id=pg_temp.id('tia'))=1, (select j from a1));
create temp table a2 as select pg_temp.run('tia','select public.jb_saved_list()::text') j;
select pg_temp.ck('his list shows it with its tool, title and count, and not what is inside', (select j::json->0->>'tool' from a2)='install' and (select j::json->0->>'title' from a2)='Tuesday install' and (select j::json->0->>'items' from a2)='6' and (select j from a2) not like '%games%', (select j from a2));
create temp table a3 as select pg_temp.run('tia','select public.jb_saved_get('''||(select j::json->>'id' from a1)||''')::text') j;
select pg_temp.ck('opening it returns everything that was saved', (select j::json->'payload'->'games'->0->'cards'->0->>'play' from a3)='A' and (select j::json->>'ok' from a3)='true');
select pg_temp.ck('another coach cannot see it in his list', pg_temp.run('uma','select public.jb_saved_list()::text')='[]');
select pg_temp.ck('another coach cannot open it', pg_temp.run('uma','select public.jb_saved_get('''||(select j::json->>'id' from a1)||''')::text')::json->>'ok'='false');
create temp table a4 as select pg_temp.run('uma','select public.jb_saved_delete('''||(select j::json->>'id' from a1)||''')::text') j;
select pg_temp.ck('another coach cannot delete it', (select count(*) from public.saved_sheets where user_id=pg_temp.id('tia'))=1);
select pg_temp.ck('a Teaching Card or an unknown tool is refused', pg_temp.run('tia', $q$select public.jb_saved_add('teaching','T','{"tool":"teaching"}'::jsonb)::text$q$) like 'ERR:%cannot be saved%' and pg_temp.run('tia', $q$select public.jb_saved_add('virus','T','{"tool":"virus"}'::jsonb)::text$q$) like 'ERR:%');
select pg_temp.ck('the tool named must match what is inside', pg_temp.run('tia', $q$select public.jb_saved_add('install','T','{"tool":"callsheet"}'::jsonb)::text$q$) like 'ERR:%cannot be saved%');
select pg_temp.ck('too big is refused', pg_temp.run('tia', 'select public.jb_saved_add(''install'',''Big'',jsonb_build_object(''tool'',''install'',''pad'',repeat(''x'',2100000)))::text') like 'ERR:%too big%');
create temp table a5 as select pg_temp.run('tia', $q$select public.jb_saved_add('callsheet','Friday','{"tool":"callsheet","side":"def","sheet":{"sections":[]}}'::jsonb)::text$q$) j;
create temp table a6 as select pg_temp.run('tia','select public.jb_saved_list()::text') j;
select pg_temp.ck('newest is first', (select j::json->0->>'title' from a6)='Friday' and (select json_array_length(j::json) from a6)=2, (select j from a6));
insert into public.saved_sheets (user_id, tool, title, payload) select pg_temp.id('uma'), 'install', 'n'||g, '{"tool":"install"}'::jsonb from generate_series(1,200) g;
select pg_temp.ck('the 201st is refused with what to do about it', pg_temp.run('uma', $q$select public.jb_saved_add('install','One more','{"tool":"install"}'::jsonb)::text$q$) like 'ERR:%200 saved sheets%');
create temp table a7 as select pg_temp.run('tia','select public.jb_saved_delete('''||(select j::json->>'id' from a1)||''')::text') j;
select pg_temp.ck('he can delete his own', (select count(*) from public.saved_sheets where user_id=pg_temp.id('tia'))=1);
select pg_temp.ck('signed out: nothing works', pg_temp.run(null, $q$select public.jb_saved_add('install','T','{"tool":"install"}'::jsonb)::text$q$) like 'ERR:%' and pg_temp.run(null,'select public.jb_saved_list()::text') like 'ERR:%');
select pg_temp.ck('the table is closed to direct reads and writes', pg_temp.run('tia','select count(*)::text from public.saved_sheets') like 'ERR:%' and pg_temp.run('tia','delete from public.saved_sheets returning ''x''') like 'ERR:%' and (select relrowsecurity from pg_class where oid='public.saved_sheets'::regclass));
