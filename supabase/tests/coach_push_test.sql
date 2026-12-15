-- Run on a scratch database after coach_invites.sql and coach_push.sql.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c7d1','pat@r.co'),('00000000-0000-0000-0000-00000000c7d2','quin@r.co');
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
\set K '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set A '''tBHItJI5svbpez7KI4CCXg'''
create temp table p1 as select pg_temp.run('pat', 'select public.jb_push_sub(''https://web.push.apple.com/QAabc-123_x'','||:'K'||','||:'A'||',''iPhone'')::text') j;
select pg_temp.ck('a phone can turn notifications on', (select j::json->>'ok' from p1)='true' and (select count(*) from public.push_subs where user_id=pg_temp.id('pat'))=1, (select j from p1));
create temp table p2 as select pg_temp.run('pat', 'select public.jb_push_sub(''https://web.push.apple.com/QAabc-123_x'','||:'K'||','||:'A'||',''iPhone'')::text') j;
select pg_temp.ck('turning it on twice keeps one row', (select count(*) from public.push_subs)=1);
create temp table p3 as select pg_temp.run('quin', 'select public.jb_push_sub(''https://web.push.apple.com/QAabc-123_x'','||:'K'||','||:'A'||',''iPhone'')::text') j;
select pg_temp.ck('the same phone signed in as another coach moves to that coach', (select count(*) from public.push_subs)=1 and (select user_id from public.push_subs)=pg_temp.id('quin'));
select pg_temp.ck('an address that is not a push service is refused', pg_temp.run('pat','select public.jb_push_sub(''https://evil.example.com/x'','||:'K'||','||:'A'||')::text')::json->>'ok'='false'
  and pg_temp.run('pat','select public.jb_push_sub(''https://web.push.apple.com.evil.com/x'','||:'K'||','||:'A'||')::text')::json->>'ok'='false'
  and pg_temp.run('pat','select public.jb_push_sub(''http://web.push.apple.com/x'','||:'K'||','||:'A'||')::text')::json->>'ok'='false'
  and pg_temp.run('pat','select public.jb_push_sub(''https://169.254.169.254/latest'','||:'K'||','||:'A'||')::text')::json->>'ok'='false'
  and (select count(*) from public.push_subs)=1);
select pg_temp.ck('keys of the wrong shape are refused', pg_temp.run('pat','select public.jb_push_sub(''https://fcm.googleapis.com/fcm/send/abc'',''short'','||:'A'||')::text')::json->>'ok'='false'
  and pg_temp.run('pat','select public.jb_push_sub(''https://fcm.googleapis.com/fcm/send/abc'','||:'K'||',''x'')::text')::json->>'ok'='false');
select pg_temp.ck('Google, Mozilla and Microsoft addresses are accepted', pg_temp.run('pat','select public.jb_push_sub(''https://fcm.googleapis.com/fcm/send/abc:def'','||:'K'||','||:'A'||')::text')::json->>'ok'='true'
  and pg_temp.run('pat','select public.jb_push_sub(''https://updates.push.services.mozilla.com/wpush/v2/gAAA'','||:'K'||','||:'A'||')::text')::json->>'ok'='true'
  and pg_temp.run('pat','select public.jb_push_sub(''https://wns2-by3p.notify.windows.com/w/?token=BQYAAAB%2f'','||:'K'||','||:'A'||')::text')::json->>'ok'='true');
do $$ begin for i in 1..10 loop
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-00000000c7d1')::text, true);
  perform public.jb_push_sub('https://web.push.apple.com/QAmany'||i, 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg');
end loop; perform set_config('request.jwt.claims','',true); end $$;
select pg_temp.ck('a coach keeps at most 8 devices', (select count(*) from public.push_subs where user_id=pg_temp.id('pat'))=8, (select count(*)::text from public.push_subs where user_id=pg_temp.id('pat')));
create temp table p8 as select pg_temp.run('pat','select public.jb_push_unsub(''https://web.push.apple.com/QAabc-123_x'')::text') j;
select pg_temp.ck('I cannot turn off another coach''s phone', (select j::json->>'ok' from p8)='true' and (select count(*) from public.push_subs where user_id=pg_temp.id('quin'))=1);
create temp table p9 as select pg_temp.run('quin','select public.jb_push_unsub(''https://web.push.apple.com/QAabc-123_x'')::text') j;
select pg_temp.ck('I can turn off my own', (select j::json->>'ok' from p9)='true' and (select count(*) from public.push_subs where user_id=pg_temp.id('quin'))=0);
select pg_temp.ck('signed out: neither function runs', pg_temp.run(null,'select public.jb_push_sub(''https://web.push.apple.com/z'','||:'K'||','||:'A'||')::text') like 'ERR:%' and pg_temp.run(null,'select public.jb_push_unsub(''x'')::text') like 'ERR:%');
select pg_temp.ck('a signed-in coach cannot read or write the device list or the key directly',
  pg_temp.run('pat','select count(*)::text from public.push_subs') like 'ERR:%' and pg_temp.run('pat','select count(*)::text from public.push_keys') like 'ERR:%'
  and pg_temp.run('pat','insert into public.push_keys(pub,priv) values (''x'',''{}'') returning ''in''') like 'ERR:%' and pg_temp.run('pat','delete from public.push_subs returning ''gone''') like 'ERR:%');
select pg_temp.ck('row security is on for both tables', (select bool_and(relrowsecurity) from pg_class where oid in ('public.push_subs'::regclass,'public.push_keys'::regclass)));
select pg_temp.ck('the four "sent" columns exist', (select count(*) from information_schema.columns where table_schema='public' and (table_name,column_name) in (('coach_shares','push_sent_at'),('coach_links','push_req_at'),('coach_links','push_acc_at'),('coach_messages','pushed_at')))=4);
