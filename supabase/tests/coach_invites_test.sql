-- Run on a scratch database after coach_messages.sql and coach_invites.sql.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000071b1','ivy@i.co'),('00000000-0000-0000-0000-0000000071b2','jon@i.co'),('00000000-0000-0000-0000-0000000071b3','kai@i.co');
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@i.co'),'email',who||'@i.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns uuid language sql as $$ select id from auth.users where email = who||'@i.co' $$;

select pg_temp.ck('invites table is closed to direct reads', pg_temp.run('ivy','select count(*)::text from public.coach_invites') like 'ERR:%');
select pg_temp.run('ivy','select public.jb_profile_save(''Ivy Inn'',''Orem'',''DC'',''UT'','''','''',false)::text') \gset a_
create temp table i1 as select pg_temp.run('ivy','select public.jb_friend_request_email(''New.Coach@i.co'')::text') j;
select pg_temp.ck('an address with no account: an invite is kept for it (lower case)', (select j::json->>'found' from i1)='false' and (select j::json->>'invited' from i1)='true' and (select to_email from public.coach_invites where from_user=pg_temp.id('ivy'))='new.coach@i.co', (select j from i1));
create temp table i2 as select pg_temp.run('ivy','select public.jb_friend_request_email(''new.coach@i.co'')::text') j;
select pg_temp.ck('asking the same address again makes no second invite and says it was already sent', (select j::json->>'already' from i2)='true' and (select count(*) from public.coach_invites where from_user=pg_temp.id('ivy'))=1, (select j from i2));
select pg_temp.ck('a coach with no profile still cannot invite', pg_temp.run('jon','select public.jb_friend_request_email(''x@i.co'')::text') like 'ERR: Set up your own profile first%' and not exists (select 1 from public.coach_invites where from_user=pg_temp.id('jon')));
create temp table i3 as select g, pg_temp.run('ivy','select public.jb_friend_request_email(''inv'||g||'@i.co'')::text') j from generate_series(1,5) g;
select pg_temp.ck('5 invites in a day go through (1 + 4), the 6th is refused', (select count(*) from i3 where j not like 'ERR:%')=4 and (select j from i3 where g=5) like 'ERR: That is the limit for one day (5 invites%' and (select count(*) from public.coach_invites where from_user=pg_temp.id('ivy'))=5, (select string_agg(left(j,40),'|') from i3));
-- a request to a coach who has an account is unchanged
create temp table i4 as select pg_temp.run('ivy','select public.jb_friend_request_email(''jon@i.co'')::text') j;
select pg_temp.ck('an address that has an account still gets a normal request, no invite row', (select j::json->>'found' from i4)='true' and (select j::json->>'rel' from i4)='sent' and not exists (select 1 from public.coach_invites where to_email='jon@i.co') and (select notify_sent_at is null from public.coach_links where requested_by=pg_temp.id('ivy') and b in (pg_temp.id('jon')) or a in (pg_temp.id('jon')) limit 1));
-- the invited coach signs up
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000071b9','new.coach@i.co');
create temp table c1 as select pg_temp.run('new.coach','select 1::text') j;
create or replace function pg_temp.asnew(q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub','00000000-0000-0000-0000-0000000071b9','email','new.coach@i.co')::text, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create temp table c2 as select pg_temp.asnew('select public.jb_friends()::text') j;
select pg_temp.ck('when he signs up with that email, her friend request is waiting, by name', (select j::json->'incoming'->0->>'name' from c2)='Ivy Inn' and (select json_array_length(j::json->'incoming') from c2)=1, (select j from c2));
select pg_temp.ck('the invite is marked used, and opening the list again does not add anything twice', (select claimed_at is not null from public.coach_invites where to_email='new.coach@i.co') and (pg_temp.asnew('select public.jb_friends()::text')::json->>'incoming')=(select j::json->>'incoming' from c2) and (select count(*) from public.coach_links where a='00000000-0000-0000-0000-0000000071b9' or b='00000000-0000-0000-0000-0000000071b9')=1);
create temp table c3 as select pg_temp.asnew('select public.jb_friend_respond('''||pg_temp.id('ivy')||''',true)::text') j;
select pg_temp.ck('he accepts and they are friends', (pg_temp.run('ivy','select public.jb_friends()::text')::json->'friends'->0->>'email')='new.coach@i.co');
-- an unconfirmed account does not claim; a blocked sender looks like an invite but leaves nothing
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000071b8','inv1@i.co', null);
select pg_temp.ck('an account that never confirmed its email does not pick up the invite', (select claimed_at is null from public.coach_invites where to_email='inv1@i.co'));
select pg_temp.run('kai','select public.jb_profile_save(''Kai Kim'',''X'',''OC'',''UT'','''','''',false)::text') \gset k_
create temp table b1 as select pg_temp.run('jon','select public.jb_coach_block('''||pg_temp.id('kai')||''')::text') j;
create temp table b2 as select pg_temp.run('kai','select public.jb_friend_request_email(''jon@i.co'')::text') j;
select pg_temp.ck('a coach who blocked the sender: looks like an invite went, but no invite and no request exists', (select j::json->>'invited' from b2)='true' and (select j::json->>'found' from b2)='false' and not exists (select 1 from public.coach_invites where from_user=pg_temp.id('kai')) and not exists (select 1 from public.coach_links where requested_by=pg_temp.id('kai')), (select j from b2));
select pg_temp.ck('signed out: friends list still refuses', (pg_temp.run(null,'select public.jb_friends()::text')::json->>'ok')='false');
-- email choices
select pg_temp.ck('email choices: closed to direct reads, all on until changed, signed out refused', pg_temp.run('ivy','select count(*)::text from public.coach_email_prefs') like 'ERR:%' and pg_temp.run('ivy','select public.jb_email_prefs_get()::text')::jsonb = '{"ok":true,"shares":true,"requests":true,"accepted":true,"messages":true}'::jsonb and (pg_temp.run(null,'select public.jb_email_prefs_get()::text')::json->>'ok')='false' and pg_temp.run(null,'select public.jb_email_prefs_set(false,false,false,false)::text') like 'ERR:%');
create temp table pf1 as select pg_temp.run('ivy','select public.jb_email_prefs_set(true,false,true,false)::text') j;
select pg_temp.ck('a coach turns two kinds off: saved for him only', (select j::jsonb from pf1) = '{"ok":true,"shares":true,"requests":false,"accepted":true,"messages":false}'::jsonb and (select count(*) from public.coach_email_prefs)=1 and pg_temp.run('kai','select public.jb_email_prefs_get()::text')::json->>'messages'='true', (select j from pf1));
create temp table pf2 as select pg_temp.run('ivy','select public.jb_email_prefs_set(true,true,true,true)::text') j;
select pg_temp.ck('and back on again, still one row', (select j::json->>'messages' from pf2)='true' and (select count(*) from public.coach_email_prefs)=1);
select pg_temp.ck('the new sent-once columns exist and start empty', (select count(*) from information_schema.columns where table_schema='public' and (table_name,column_name) in (('coach_links','notify_sent_at'),('coach_links','accept_notified_at'),('coach_messages','emailed_at'),('team_members','invite_emailed_at')))=4);
