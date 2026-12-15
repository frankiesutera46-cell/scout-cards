-- Run on a scratch database after billing.sql ... coach_network.sql and team_files.sql.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000f701','hc@tf.co'),('00000000-0000-0000-0000-00000000f702','dan@tf.co'),
 ('00000000-0000-0000-0000-00000000f703','vic@tf.co'),('00000000-0000-0000-0000-00000000f704','out@tf.co'),
 ('00000000-0000-0000-0000-00000000f705','solo@tf.co'),('00000000-0000-0000-0000-00000000f706','hc2@tf.co'),
 ('00000000-0000-0000-0000-00000000f707','old@tf.co'),('00000000-0000-0000-0000-00000000f708','oldstaff@tf.co'),
 ('00000000-0000-0000-0000-00000000f709','invited@tf.co');
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('20000000-0000-0000-0000-00000000f701','00000000-0000-0000-0000-00000000f701','Chargers','active',10, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-00000000f705','00000000-0000-0000-0000-00000000f705','Solo','active',1, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-00000000f706','00000000-0000-0000-0000-00000000f706','Other','active',5, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-00000000f707','00000000-0000-0000-0000-00000000f707','Lapsed','canceled',5, now()-interval '60 days', now()-interval '20 days');
insert into public.team_members (team_id, email, user_id, joined_at, files_edit) values
 ('20000000-0000-0000-0000-00000000f701','dan@tf.co','00000000-0000-0000-0000-00000000f702', now(), true),
 ('20000000-0000-0000-0000-00000000f701','vic@tf.co','00000000-0000-0000-0000-00000000f703', now(), false),
 ('20000000-0000-0000-0000-00000000f706','out@tf.co','00000000-0000-0000-0000-00000000f704', now(), true),
 ('20000000-0000-0000-0000-00000000f707','oldstaff@tf.co','00000000-0000-0000-0000-00000000f708', now(), true);
insert into public.team_members (team_id, email) values ('20000000-0000-0000-0000-00000000f701','invited@tf.co');
insert into public.coach_profiles (user_id, name) values ('00000000-0000-0000-0000-00000000f702','Dan Ford');
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@tf.co'),'email',who||'@tf.co')::text end, true);
  if who is null then set local role anon; else set local role authenticated; end if;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
\set F1 '''11111111-0000-0000-0000-00000000f701'''
\set F2 '''22222222-0000-0000-0000-00000000f701'''
select pg_temp.ck('head coach with staff has a team space he can change', pg_temp.run('hc','select public.jb_tf_meta()::text')::json->>'canEdit'='true' and pg_temp.run('hc','select public.jb_tf_meta()::text')::json->>'owner'='true');
select pg_temp.ck('a coach the head coach chose can change it', pg_temp.run('dan','select public.jb_tf_meta()::text')::json->>'canEdit'='true');
select pg_temp.ck('other staff can open it but not change it', pg_temp.run('vic','select public.jb_tf_meta()::text')::json->>'ok'='true' and pg_temp.run('vic','select public.jb_tf_meta()::text')::json->>'canEdit'='false');
select pg_temp.ck('a coach with no staff has none', pg_temp.run('solo','select public.jb_tf_meta()::text')::json->>'ok'='false');
select pg_temp.ck('invited but never signed in: none', pg_temp.run('invited','select public.jb_tf_meta()::text')::json->>'ok'='false');
create temp table p1 as select pg_temp.run('hc', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701"},{"f":"11111111-0000-0000-0000-00000000f701","k":"m:name","d":"Week 1"},{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"Power"}},{"f":"11111111-0000-0000-0000-00000000f701","k":"c:b","d":{"play":"Counter"}},{"f":"11111111-0000-0000-0000-00000000f701","k":"m:order","d":["a","b"]}]'::jsonb)::text$q$) j;
select pg_temp.ck('the head coach makes a file with two cards', (select j::json->>'ok' from p1)='true' and (select count(*) from public.team_file_parts where file_id=:F1::uuid)=4, (select j from p1));
create temp table g1 as select pg_temp.run('vic','select public.jb_tf_pull(0)::text') j;
select pg_temp.ck('staff who can only view get the whole file', (select json_array_length(j::json->'parts') from g1)=4 and (select json_array_length(j::json->'files') from g1)=1 and (select (j::json->>'rev')::bigint from g1)>0, (select j from g1));
select pg_temp.ck('view-only staff cannot save', pg_temp.run('vic', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"X"}}]'::jsonb)::text$q$) like 'ERR:%JB_TF_VIEW%' and (select data->>'play' from public.team_file_parts where file_id=:F1::uuid and key='c:a')='Power');
select pg_temp.ck('a coach on another staff sees none of it', (select json_array_length(pg_temp.run('out','select public.jb_tf_pull(0)::text')::json->'parts'))=0);
create temp table o1 as select pg_temp.run('out', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"Hacked"}},{"f":"11111111-0000-0000-0000-00000000f701","del":true}]'::jsonb)::text$q$) j;
select pg_temp.ck('and cannot change or delete it', (select data->>'play' from public.team_file_parts where file_id=:F1::uuid and key='c:a')='Power' and (select deleted_at is null from public.team_files where id=:F1::uuid) and (select j::json->'refused'->0->>'why' from o1)='gone', (select j from o1));
select pg_temp.ck('a coach with no team cannot save', pg_temp.run('solo', $q$select public.jb_tf_push('[{"f":"33333333-0000-0000-0000-00000000f701"}]'::jsonb)::text$q$) like 'ERR:%JB_TF_NONE%');
select pg_temp.ck('signed out: nothing works', pg_temp.run(null,'select public.jb_tf_pull(0)::text') like 'ERR:%' and pg_temp.run(null,$q$select public.jb_tf_push('[]'::jsonb)::text$q$) like 'ERR:%' and pg_temp.run(null,'select public.jb_tf_meta()::text') like 'ERR:%');
-- locks
create temp table l1 as select pg_temp.run('dan','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', true)::text') j;
select pg_temp.ck('opening a card takes it', (select j::json->'lock'->>'mine' from l1)='true' and (select count(*) from public.team_file_locks)=1, (select j from l1));
create temp table l2 as select pg_temp.run('hc','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', true)::text') j;
select pg_temp.ck('the next coach is told who has it, by name', (select j::json->'lock'->>'who' from l2)='Dan Ford' and (select user_id from public.team_file_locks where key='c:a')='00000000-0000-0000-0000-00000000f702', (select j::json->>'lock' from l2));
select pg_temp.ck('and everyone sees it in the list of open cards', (select j::json->'locks'->0->>'who' from l2)='Dan Ford' and (select j::json->'locks'->0->>'mine' from l2)='false');
create temp table l3 as select pg_temp.run('hc', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"HC edit"}},{"f":"11111111-0000-0000-0000-00000000f701","k":"c:b","d":{"play":"Counter 2"}}]'::jsonb)::text$q$) j;
select pg_temp.ck('a save to the card he has open is refused, even for the head coach; the other card saves', (select data->>'play' from public.team_file_parts where file_id=:F1::uuid and key='c:a')='Power' and (select data->>'play' from public.team_file_parts where file_id=:F1::uuid and key='c:b')='Counter 2' and (select j::json->'refused'->0->>'who' from l3)='Dan Ford' and (select json_array_length(j::json->'refused') from l3)=1, (select j from l3));
select pg_temp.ck('deleting the card he has open is refused too', (pg_temp.run('hc', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a"}]'::jsonb)::text$q$)::json->'refused'->0->>'why')='open' and (select not deleted from public.team_file_parts where file_id=:F1::uuid and key='c:a'));
create temp table l3b as select pg_temp.run('dan', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"Dan edit"}}]'::jsonb)::text$q$) j;
select pg_temp.ck('the coach holding it saves fine', (select j::json->>'refused' from l3b)='[]' and (select data->>'play' from public.team_file_parts where file_id=:F1::uuid and key='c:a')='Dan edit');
create temp table l4 as select pg_temp.run('dan','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:b'', true)::text') j;
select pg_temp.ck('moving to another card lets go of the first', (select count(*) from public.team_file_locks where key='c:a')=0 and (select count(*) from public.team_file_locks where key='c:b')=1);
update public.team_file_locks set at = now() - interval '3 minutes';
create temp table l5 as select pg_temp.run('hc','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:b'', true)::text') j;
select pg_temp.ck('after two quiet minutes the card is free and the next coach takes it', (select j::json->'lock'->>'mine' from l5)='true' and (select user_id from public.team_file_locks where key='c:b')='00000000-0000-0000-0000-00000000f701', (select j::json->>'lock' from l5));
create temp table l6 as select pg_temp.run('vic','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', true)::text') j;
select pg_temp.ck('view-only staff never take a card', (select count(*) from public.team_file_locks where user_id='00000000-0000-0000-0000-00000000f703')=0 and (select j::json->'lock'->>'free' from l6)='true');
create temp table l7 as select pg_temp.run('dan','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', false)::text') j;
select pg_temp.ck('an idle coach does not take a card', (select count(*) from public.team_file_locks where user_id='00000000-0000-0000-0000-00000000f702')=0);
create temp table l8 as select pg_temp.run('hc','select public.jb_tf_pull(0)::text') j;
select pg_temp.ck('leaving lets go of everything', (select count(*) from public.team_file_locks where user_id='00000000-0000-0000-0000-00000000f701')=0);
select pg_temp.ck('a coach cannot take a card in another team''s file', (pg_temp.run('out','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', true)::text')::json->>'ok')='true' and (select count(*) from public.team_file_locks)=0);
-- changes since
create temp table s0 as select (pg_temp.run('dan','select public.jb_tf_pull(0)::text')::json->>'rev')::bigint r;
select pg_temp.ck('nothing new: nothing sent', (select json_array_length(pg_temp.run('vic','select public.jb_tf_pull('||(select r from s0)||')::text')::json->'parts'))=0);
create temp table s1 as select pg_temp.run('dan', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:b"},{"f":"11111111-0000-0000-0000-00000000f701","k":"m:name","d":"Week 2"},{"f":"22222222-0000-0000-0000-00000000f701"},{"f":"22222222-0000-0000-0000-00000000f701","k":"m:name","d":"Second"}]'::jsonb)::text$q$) j;
create temp table s2 as select pg_temp.run('vic','select public.jb_tf_pull('||(select r from s0)||')::text') j;
select pg_temp.ck('only what changed is sent: a removed card, a new name, a new file', (select json_array_length(j::json->'parts') from s2)=3 and (select count(*) from json_array_elements((select j::json->'parts' from s2)) e where e->>'k'='c:b' and e->>'del'='true')=1 and (select json_array_length(j::json->'files') from s2)=1, (select j from s2));
select pg_temp.ck('a fresh open leaves out what was removed', (select count(*) from json_array_elements(pg_temp.run('vic','select public.jb_tf_pull(0)::text')::json->'parts') e where e->>'k'='c:b')=0);
create temp table s3 as select (pg_temp.run('dan','select public.jb_tf_pull(0)::text')::json->>'rev')::bigint r;
create temp table s4 as select pg_temp.run('hc', $q$select public.jb_tf_push('[{"f":"22222222-0000-0000-0000-00000000f701","del":true}]'::jsonb)::text$q$) j;
create temp table s5 as select pg_temp.run('dan','select public.jb_tf_pull('||(select r from s3)||')::text') j;
select pg_temp.ck('a deleted file is passed on as deleted, and a fresh open leaves it out', (select j::json->'files'->0->>'del' from s5)='true' and (select json_array_length(pg_temp.run('vic','select public.jb_tf_pull(0)::text')::json->'files'))=1, (select j from s5));
select pg_temp.ck('saving into a deleted file is refused', (pg_temp.run('dan', $q$select public.jb_tf_push('[{"f":"22222222-0000-0000-0000-00000000f701","k":"c:z","d":{"play":"late"}}]'::jsonb)::text$q$)::json->'refused'->0->>'why')='gone');
create temp table s6 as select pg_temp.run('dan', 'select public.jb_tf_push(jsonb_build_array(jsonb_build_object(''f'',''11111111-0000-0000-0000-00000000f701'',''k'',''m:big'',''d'',repeat(''x'',3100000)),jsonb_build_object(''f'',''11111111-0000-0000-0000-00000000f701'',''k'',''m:ok'',''d'',1)))::text') j;
select pg_temp.ck('a part that is too big is refused, the rest saves', (select j::json->'refused'->0->>'why' from s6)='big' and (select count(*) from public.team_file_parts where key='m:ok')=1);
select pg_temp.ck('a made-up kind of part is ignored', (pg_temp.run('dan', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"x:evil","d":1}]'::jsonb)::text$q$)::json->>'ok')='true' and (select count(*) from public.team_file_parts where key like 'x:%')=0);
-- who can edit
select pg_temp.ck('the head coach sees who can change team files', (select count(*) from json_array_elements(pg_temp.run('hc','select public.jb_tf_staff()::text')::json) e where e->>'email'='dan@tf.co' and e->>'edit'='true')=1);
create temp table e1 as select pg_temp.run('hc', $q$select public.jb_tf_set_edit('VIC@tf.co ', true)::text$q$) j;
select pg_temp.ck('he lets another coach change them', pg_temp.run('vic','select public.jb_tf_meta()::text')::json->>'canEdit'='true', (select j from e1));
create temp table e2 as select pg_temp.run('vic','select public.jb_tf_pull(0, '||:'F1'||'::uuid, ''c:a'', true)::text') j;
create temp table e3 as select pg_temp.run('hc', $q$select public.jb_tf_set_edit('vic@tf.co', false)::text$q$) j;
select pg_temp.ck('taking it away stops his saves and frees his card', pg_temp.run('vic', $q$select public.jb_tf_push('[{"f":"11111111-0000-0000-0000-00000000f701","k":"c:a","d":{"play":"V"}}]'::jsonb)::text$q$) like 'ERR:%JB_TF_VIEW%' and (select count(*) from public.team_file_locks)=0);
select pg_temp.ck('staff cannot change who edits', pg_temp.run('dan', $q$select public.jb_tf_set_edit('vic@tf.co', true)::text$q$) like 'ERR:%' and pg_temp.run('vic','select public.jb_tf_meta()::text')::json->>'canEdit'='false' and pg_temp.run('dan','select public.jb_tf_staff()::text')='[]');
select pg_temp.ck('a head coach cannot set a coach on another staff', pg_temp.run('hc', $q$select public.jb_tf_set_edit('out@tf.co', false)::text$q$) like 'ERR:%No coach%' and (select files_edit from public.team_members where email='out@tf.co'));
-- ended plan
select pg_temp.ck('when the plan has ended staff can still open team files but not change them', pg_temp.run('oldstaff','select public.jb_tf_meta()::text')::json->>'ok'='true' and pg_temp.run('oldstaff','select public.jb_tf_meta()::text')::json->>'canEdit'='false' and pg_temp.run('oldstaff', $q$select public.jb_tf_push('[{"f":"44444444-0000-0000-0000-00000000f701"}]'::jsonb)::text$q$) like 'ERR:%JB_TF_VIEW%');
select pg_temp.ck('the tables are closed to direct reads and writes', pg_temp.run('dan','select count(*)::text from public.team_files') like 'ERR:%' and pg_temp.run('dan','select count(*)::text from public.team_file_parts') like 'ERR:%' and pg_temp.run('dan','delete from public.team_file_locks returning ''x''') like 'ERR:%' and pg_temp.run('dan','select public.jb_tf_ctx()::text') like 'ERR:%' and pg_temp.run('dan','select nextval(''public.team_files_rev'')::text') like 'ERR:%');
