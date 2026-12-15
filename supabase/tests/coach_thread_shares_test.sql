-- Run on a scratch database after coach_request_email.sql and coach_thread_shares.sql.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000091b1','ora@t.co'),('00000000-0000-0000-0000-0000000091b2','pim@t.co'),('00000000-0000-0000-0000-0000000091b3','quy@t.co');
insert into public.teams (owner, name, status, seats, trial_ends, current_period_end) select id, '', 'active', 1, now()-interval '30 days', now()+interval '20 days' from auth.users where email like '%@t.co';
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@t.co'),'email',who||'@t.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns uuid language sql as $$ select id from auth.users where email = who||'@t.co' $$;
\set CARDS '''{"games":[{"name":"F","cards":[{"play":"A"},{"play":"B"}]}]}'''
select pg_temp.run('ora','select public.jb_profile_save(''Ora Oz'',''A'',''DC'',''UT'','''','''',false)::text') \gset a_
create temp table s0 as select pg_temp.run('ora','select public.jb_friend_request_email(''pim@t.co'')::text') j;
create temp table s1 as select pg_temp.run('pim','select public.jb_friend_respond('''||pg_temp.id('ora')||''',true)::text') j;
create temp table s2 as select pg_temp.run('ora','select public.jb_msg_send('''||pg_temp.id('pim')||''',''hey'')::text') j;
create temp table s3 as select pg_temp.run('ora', 'select public.jb_share_send(array[''pim@t.co'',''quy@t.co''], ''cards'', ''Week 3'', '||:'CARDS'||'::jsonb, ''look'')::text') j;
create temp table s4 as select pg_temp.run('pim', 'select public.jb_share_send(array[''ora@t.co''], ''cards'', ''Back at you'', '||:'CARDS'||'::jsonb)::text') j;
create temp table t1 as select pg_temp.run('pim','select public.jb_msg_thread('''||pg_temp.id('ora')||''')::text') j;
select pg_temp.ck('the conversation still returns its messages', (select json_array_length(j::json->'messages') from t1)=1 and (select j::json->>'ok' from t1)='true');
select pg_temp.ck('and now the plays sent both ways between the two, oldest first, marked whose they are', (select string_agg((x->>'title')||'/'||(x->>'mine')||'/'||(x->>'items'), ',' order by x->>'at') from json_array_elements((select j::json->'shares' from t1)) x)='Week 3/false/2,Back at you/true/2', (select j::json->>'shares' from t1));
select pg_temp.ck('the list carries the note and no play data', (select j from t1) like '%"note" : "look"%' and (select j from t1) not like '%games%');
select pg_temp.ck('the same plays sent to a third coach do not appear in this conversation twice', (select json_array_length(j::json->'shares') from t1)=2);
select pg_temp.ck('the third coach is not a friend, so he gets no conversation at all', (pg_temp.run('quy','select public.jb_msg_thread('''||pg_temp.id('ora')||''')::text')::json->>'ok')='false');
create temp table t2 as select pg_temp.run('pim','select public.jb_share_open('''||(select id from public.coach_shares where title='Week 3' and to_email='pim@t.co')||''')::text') j;
select pg_temp.ck('opening one from the conversation works like opening it from Shared with me', (select j::json->'payload'->'games'->0->'cards'->1->>'play' from t2)='B');
select pg_temp.ck('the sender then sees it was opened', (select (x->>'seen') from json_array_elements(pg_temp.run('ora','select public.jb_msg_thread('''||pg_temp.id('pim')||''')::text')::json->'shares') x where x->>'title'='Week 3')='true');
create temp table t3 as select pg_temp.run('ora','select public.jb_share_revoke('''||(select id from public.coach_shares where title='Week 3' and to_email='pim@t.co')||''')::text') j;
select pg_temp.ck('taken back: it leaves his conversation and shows as taken back in mine', (pg_temp.run('pim','select public.jb_msg_thread('''||pg_temp.id('ora')||''')::text')::json->>'shares') not like '%Week 3%' and (select (x->>'back') from json_array_elements(pg_temp.run('ora','select public.jb_msg_thread('''||pg_temp.id('pim')||''')::text')::json->'shares') x where x->>'title'='Week 3')='true');
create temp table t4 as select pg_temp.run('ora','select public.jb_share_mark('''||(select id from public.coach_shares where title='Back at you')||''',''removed'')::text') j;
select pg_temp.ck('removed from my list: gone from my conversation, still shown to the coach who sent it', (pg_temp.run('ora','select public.jb_msg_thread('''||pg_temp.id('pim')||''')::text')::json->>'shares') not like '%Back at you%' and (pg_temp.run('pim','select public.jb_msg_thread('''||pg_temp.id('ora')||''')::text')::json->>'shares') like '%Back at you%');
