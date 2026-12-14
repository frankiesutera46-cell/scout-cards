-- Run on a scratch database after coach_network.sql and coach_messages.sql.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000a1','mia@m.co'),('00000000-0000-0000-0000-0000000000a2','ned@m.co'),
 ('00000000-0000-0000-0000-0000000000a3','oli@m.co'),('00000000-0000-0000-0000-0000000000a4','pat@m.co');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000a5','unc@m.co', null);
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@m.co'),'email',who||'@m.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns text language sql as $$ select id::text from auth.users where email = who||'@m.co' $$;

select pg_temp.ck('messages table is closed to direct reads', pg_temp.run('mia','select count(*)::text from public.coach_messages') like 'ERR:%');
select pg_temp.run('mia','select public.jb_profile_save(''Mia Moss'',''Alta'',''HC'',''UT'','''','''',false)::text') \gset a_
-- add by email
select pg_temp.ck('add by email needs my own profile first', pg_temp.run('ned','select public.jb_friend_request_email(''mia@m.co'')::text') like 'ERR: Set up your own profile first%');
select pg_temp.ck('a bad address and my own address are refused', pg_temp.run('mia','select public.jb_friend_request_email(''nope'')::text') like 'ERR: That does not look like%' and pg_temp.run('mia','select public.jb_friend_request_email(''MIA@m.co'')::text') like 'ERR: That is you%');
create temp table e1 as select pg_temp.run('mia','select public.jb_friend_request_email('' Ned@M.co '')::text') j;
select pg_temp.ck('Mia adds Ned by email though he is not listed and has no profile: request waiting', (select j::json->>'found' from e1)='true' and (select j::json->>'rel' from e1)='sent' and (select status from public.coach_links where requested_by=pg_temp.id('mia')::uuid)='pending', (select j from e1));
select pg_temp.ck('an address with no account, or one never confirmed, says not found and makes nothing', (pg_temp.run('mia','select public.jb_friend_request_email(''ghost@m.co'')::text')::json->>'found')='false' and (pg_temp.run('mia','select public.jb_friend_request_email(''unc@m.co'')::text')::json->>'found')='false' and (select count(*) from public.coach_links where requested_by=pg_temp.id('mia')::uuid)=1);
create temp table e2 as select pg_temp.run('ned','select public.jb_friends()::text') j;
select pg_temp.ck('Ned sees her request with her name', (select j::json->'incoming'->0->>'name' from e2)='Mia Moss' and (select j::json->>'unread' from e2)='0', (select j from e2));
select pg_temp.ck('Mia sees it waiting even though he has no profile (blank name, no email)', (pg_temp.run('mia','select public.jb_friends()::text')::json->'outgoing'->0->>'name')='' and pg_temp.run('mia','select public.jb_friends()::text') not like '%ned@m.co%');
select pg_temp.ck('not friends yet: no messages either way', pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',''hi'')::text') like 'ERR: You can only message coaches you are friends with%' and pg_temp.run('ned','select public.jb_msg_send('''||pg_temp.id('mia')||''',''hi'')::text') like 'ERR: You can only message%');
create temp table e3 as select pg_temp.run('ned','select public.jb_friend_respond('''||pg_temp.id('mia')||''',true)::text') j;
select pg_temp.ck('Ned accepts: he shows in her friends list with his email even with no profile', (pg_temp.run('mia','select public.jb_friends()::text')::json->'friends'->0->>'email')='ned@m.co');
-- messages
select pg_temp.ck('empty and over-long messages are refused', pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',''   '')::text') like 'ERR: Write something first%' and pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',repeat(''x'',2001))::text') like 'ERR: That message is too long%');
create temp table m1 as select pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',''  How do you play trips? '')::text') j;
create temp table m2 as select pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',''<b>second</b>'')::text') j;
select pg_temp.ck('Mia writes twice', (select j::json->>'ok' from m1)='true' and (select count(*) from public.coach_messages where from_user=pg_temp.id('mia')::uuid)=2 and (select body from public.coach_messages where from_user=pg_temp.id('mia')::uuid order by id limit 1)='How do you play trips?');
select pg_temp.ck('Ned has 2 unread, shown on his friends count and on the conversation', (pg_temp.run('ned','select public.jb_friends()::text')::json->>'unread')='2' and (pg_temp.run('ned','select public.jb_msg_threads()::text')::json->0->>'unread')='2' and (pg_temp.run('ned','select public.jb_msg_threads()::text')::json->0->>'last')='<b>second</b>' and (pg_temp.run('ned','select public.jb_msg_threads()::text')::json->0->>'lastMine')='false');
select pg_temp.ck('Mia''s side shows no unread and that the last line was hers', (pg_temp.run('mia','select public.jb_msg_threads()::text')::json->0->>'unread')='0' and (pg_temp.run('mia','select public.jb_msg_threads()::text')::json->0->>'lastMine')='true');
select pg_temp.ck('Mia opening the conversation does not mark her own messages read', (pg_temp.run('mia','select public.jb_msg_thread('''||pg_temp.id('ned')||''')::text')::json->'messages'->0->>'read')='false');
create temp table m3 as select pg_temp.run('ned','select public.jb_msg_thread('''||pg_temp.id('mia')||''')::text') j;
select pg_temp.ck('Ned opens it: both messages oldest first, hers not marked mine', (select json_array_length(j::json->'messages') from m3)=2 and (select j::json->'messages'->0->>'body' from m3)='How do you play trips?' and (select j::json->'messages'->0->>'mine' from m3)='false' and (select j::json->'coach'->>'name' from m3)='Mia Moss', (select j from m3));
select pg_temp.ck('and that clears his unread', (pg_temp.run('ned','select public.jb_friends()::text')::json->>'unread')='0' and (select count(*) from public.coach_messages where read_at is null and to_user=pg_temp.id('ned')::uuid)=0);
create temp table m4 as select pg_temp.run('ned','select public.jb_msg_send('''||pg_temp.id('mia')||''',''Box it'')::text') j;
select pg_temp.ck('Ned replies; Mia sees 1 unread and all three in order', (pg_temp.run('mia','select public.jb_friends()::text')::json->>'unread')='1' and (select string_agg(x->>'body','|' order by (x->>'id')::int) from json_array_elements(pg_temp.run('mia','select public.jb_msg_thread('''||pg_temp.id('ned')||''')::text')::json->'messages') x)='How do you play trips?|<b>second</b>|Box it');
-- outsiders
select pg_temp.ck('a third coach cannot read their conversation or write into it', (pg_temp.run('oli','select public.jb_msg_thread('''||pg_temp.id('mia')||''')::text')::json->>'ok')='false' and pg_temp.run('oli','select public.jb_msg_send('''||pg_temp.id('mia')||''',''x'')::text') like 'ERR:%' and pg_temp.run('oli','select public.jb_msg_threads()::text')='[]');
select pg_temp.ck('signed out: nothing', pg_temp.run(null,'select public.jb_msg_threads()::text')='[]' and (pg_temp.run(null,'select public.jb_msg_thread('''||pg_temp.id('mia')||''')::text')::json->>'ok')='false');
-- older page
insert into public.coach_messages (from_user, to_user, body, read_at) select pg_temp.id('mia')::uuid, pg_temp.id('ned')::uuid, 'bulk '||g, now() from generate_series(1,70) g;
create temp table p1 as select pg_temp.run('ned','select public.jb_msg_thread('''||pg_temp.id('mia')||''')::text') j;
select pg_temp.ck('a long conversation comes 60 at a time, newest page first, and the page before it on request', (select json_array_length(j::json->'messages') from p1)=60 and (select j::json->'messages'->59->>'body' from p1)='bulk 70' and json_array_length(pg_temp.run('ned','select public.jb_msg_thread('''||pg_temp.id('mia')||''','||(select j::json->'messages'->0->>'id' from p1)||')::text')::json->'messages')=13);
-- block and unfriend
create temp table b1 as select pg_temp.run('ned','select public.jb_coach_block('''||pg_temp.id('mia')||''')::text') j;
select pg_temp.ck('Ned blocks Mia: she cannot write or read the conversation, and it leaves both lists', pg_temp.run('mia','select public.jb_msg_send('''||pg_temp.id('ned')||''',''hello?'')::text') like 'ERR: You can only message%' and (pg_temp.run('mia','select public.jb_msg_thread('''||pg_temp.id('ned')||''')::text')::json->>'ok')='false' and pg_temp.run('mia','select public.jb_msg_threads()::text')='[]' and pg_temp.run('ned','select public.jb_msg_threads()::text')='[]');
select pg_temp.ck('adding a coach who blocked you by email says not found, same as no account', (pg_temp.run('mia','select public.jb_friend_request_email(''ned@m.co'')::text')::json->>'found')='false');
select pg_temp.run('oli','select public.jb_profile_save(''Oli Orr'',''X'',''OC'',''UT'','''','''',false)::text') \gset o_
create temp table u1 as select pg_temp.run('oli','select public.jb_friend_request_email(''pat@m.co'')::text') j;
create temp table u2 as select pg_temp.run('pat','select public.jb_friend_request_email(''oli@m.co'')::text') j;
select pg_temp.ck('Pat has no profile, so cannot add back by email; accepting from his list works', (select j from u2) like 'ERR: Set up your own profile first%' and (pg_temp.run('pat','select public.jb_friend_respond('''||pg_temp.id('oli')||''',true)::text')::json->>'ok')='true');
create temp table u3 as select pg_temp.run('oli','select public.jb_msg_send('''||pg_temp.id('pat')||''',''yo'')::text') j;
create temp table u4 as select pg_temp.run('pat','select public.jb_friend_remove('''||pg_temp.id('oli')||''')::text') j;
select pg_temp.ck('after unfriending, neither can write, and the unread count no longer includes him', pg_temp.run('oli','select public.jb_msg_send('''||pg_temp.id('pat')||''',''again'')::text') like 'ERR:%' and (pg_temp.run('pat','select public.jb_friends()::text')::json->>'unread')='0');
