-- Run on a scratch database after coach_shares.sql and coach_network.sql.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000f1','ann@n.co'),('00000000-0000-0000-0000-0000000000f2','bob@n.co'),
 ('00000000-0000-0000-0000-0000000000f3','cal@n.co'),('00000000-0000-0000-0000-0000000000f4','dee@n.co'),
 ('00000000-0000-0000-0000-0000000000f5','eve@n.co');
insert into public.teams (owner, name, status, seats, trial_ends, current_period_end)
 select id, 'Team '||split_part(email,'@',1), 'active', 1, now()-interval '30 days', now()+interval '20 days' from auth.users where email like '%@n.co';
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@n.co'),'email',who||'@n.co')::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create or replace function pg_temp.id(who text) returns text language sql as $$ select id::text from auth.users where email = who||'@n.co' $$;
\set CARDS '''{"games":[{"name":"F","cards":[{"play":"A"}]}]}'''

select pg_temp.ck('the four new tables are closed to direct reads', pg_temp.run('ann','select count(*)::text from public.coach_profiles') like 'ERR:%' and pg_temp.run('ann','select count(*)::text from public.coach_links') like 'ERR:%' and pg_temp.run('ann','select count(*)::text from public.coach_blocks') like 'ERR:%' and pg_temp.run('ann','select count(*)::text from public.coach_reports') like 'ERR:%');
create temp table n1 as select pg_temp.run('ann','select public.jb_profile_get()::text') j;
select pg_temp.ck('before saving: profile is empty, not listed, school starts as the team name', (select j::json->>'saved' from n1)='false' and (select j::json->>'listed' from n1)='false' and (select j::json->>'school' from n1)='Team ann', (select j from n1));
select pg_temp.ck('a name is required, and < > are refused', pg_temp.run('ann','select public.jb_profile_save('' '',''S'',''DC'',''ut'','''','''',true)::text') like 'ERR: Add your name%' and pg_temp.run('ann','select public.jb_profile_save(''<b>Ann'',''S'',''DC'',''ut'','''','''',true)::text') like 'ERR: Names cannot%');
create temp table n2 as select pg_temp.run('ann','select public.jb_profile_save(''  Ann   Adams '',''Lone Peak'',''Defensive coordinator'',''ut'',''#112233'',''data:image/png;base64,AAAA'',true)::text') j;
select pg_temp.ck('profile saves cleaned up (spaces, state upper case) and listed', (select j::json->>'name' from n2)='Ann Adams' and (select j::json->>'state' from n2)='UT' and (select j::json->>'listed' from n2)='true' and (select j::json->>'logo' from n2)='data:image/png;base64,AAAA' and (select j::json->>'color' from n2)='#112233', (select j from n2));
create temp table n3 as select pg_temp.run('bob','select public.jb_profile_save(''Bob Brown'',''Skyridge'',''OC'',''UT'',''red'',''javascript:alert(1)'',false)::text') j;
select pg_temp.ck('a picture that is not a small png or jpeg, and a color that is not a hex color, are dropped', (select j::json->>'logo' from n3)='' and (select j::json->>'color' from n3)='' and (select j::json->>'listed' from n3)='false', (select j from n3));
select pg_temp.run('cal','select public.jb_profile_save(''Cal Cole'',''Lehi'',''HC'',''UT'','''','''',true)::text') \gset c_
select pg_temp.run('dee','select public.jb_profile_save(''Dee Dunn'',''Bingham'',''DC'',''ID'','''','''',true)::text') \gset d_
create temp table n4 as select pg_temp.run('bob','select public.jb_coach_search('''')::text') j;
select pg_temp.ck('directory shows listed coaches only, never emails, never me', (select string_agg(x->>'name', ',' order by x->>'name') from json_array_elements((select j from n4)::json) x)='Ann Adams,Cal Cole,Dee Dunn' and (select j from n4) not like '%@n.co%' and (select j from n4) not like '%Bob%', (select j from n4));
select pg_temp.ck('search by school and by state', (pg_temp.run('bob','select public.jb_coach_search(''lone'')::text')::json->0->>'name')='Ann Adams' and json_array_length(pg_temp.run('bob','select public.jb_coach_search(''lone'')::text')::json)=1 and json_array_length(pg_temp.run('bob','select public.jb_coach_search('''',''id'')::text')::json)=1);
select pg_temp.ck('a % in the search is just a character, not a wildcard', json_array_length(pg_temp.run('bob','select public.jb_coach_search(''%'')::text')::json)=0);
select pg_temp.ck('signed out: directory is empty', pg_temp.run(null,'select public.jb_coach_search('''')::text')='[]');
select pg_temp.ck('an unlisted coach cannot be found or asked', (pg_temp.run('ann','select public.jb_coach_search(''bob'')::text'))='[]' and pg_temp.run('ann','select public.jb_friend_request('''||pg_temp.id('bob')||''')::text') like 'ERR: That coach is not available%');
select pg_temp.ck('a coach with no profile cannot send requests', pg_temp.run('eve','select public.jb_friend_request('''||pg_temp.id('ann')||''')::text') like 'ERR: Set up your own profile first%');
create temp table f1 as select pg_temp.run('bob','select public.jb_friend_request('''||pg_temp.id('ann')||''')::text') j;
select pg_temp.ck('Bob asks Ann: pending', (select j::json->>'rel' from f1)='sent' and (select status from public.coach_links)='pending', (select j from f1));
create temp table f2 as select pg_temp.run('ann','select public.jb_friends()::text') j;
select pg_temp.ck('Ann sees it under incoming with his name (he is unlisted but asked her), no email yet', (select j::json->'incoming'->0->>'name' from f2)='Bob Brown' and (select json_array_length(j::json->'friends') from f2)=0 and (select j from f2) not like '%bob@n.co%', (select j from f2));
select pg_temp.ck('Bob sees it under outgoing', (pg_temp.run('bob','select public.jb_friends()::text')::json->'outgoing'->0->>'name')='Ann Adams');
select pg_temp.ck('Bob cannot accept his own request', (pg_temp.run('bob','select public.jb_friend_respond('''||pg_temp.id('ann')||''',true)::text')::json->>'ok')='false' and (select status from public.coach_links)='pending');
select pg_temp.ck('a third coach cannot accept it either', (pg_temp.run('cal','select public.jb_friend_respond('''||pg_temp.id('bob')||''',true)::text')::json->>'ok')='false' and (select status from public.coach_links)='pending');
create temp table f3 as select pg_temp.run('ann','select public.jb_friend_respond('''||pg_temp.id('bob')||''',true)::text') j;
select pg_temp.ck('Ann accepts: friends both ways, each now has the other''s email', (select j::json->>'ok' from f3)='true' and (pg_temp.run('ann','select public.jb_friends()::text')::json->'friends'->0->>'email')='bob@n.co' and (pg_temp.run('bob','select public.jb_friends()::text')::json->'friends'->0->>'email')='ann@n.co');
select pg_temp.ck('directory now marks her as a friend for Bob', (pg_temp.run('bob','select public.jb_coach_search(''ann'')::text')::json->0->>'rel')='friend');
create temp table f4 as select pg_temp.run('cal','select public.jb_friend_request('''||pg_temp.id('dee')||''')::text') j;
create temp table f5 as select pg_temp.run('dee','select public.jb_friend_request('''||pg_temp.id('cal')||''')::text') j;
select pg_temp.ck('asking a coach who already asked you accepts it', (select j::json->>'rel' from f5)='friend', (select j from f5));
select pg_temp.ck('Send window contacts: friends by name', (select string_agg((x->>'email')||'='||(x->>'rel')||'='||(x->>'name'), ',' order by x->>'email') from json_array_elements(pg_temp.run('bob','select public.jb_share_contacts()::text')::json) x)='ann@n.co=friend=Ann Adams', pg_temp.run('bob','select public.jb_share_contacts()::text'));
-- shares: name in the inbox, recent contacts
select pg_temp.run('cal', 'select public.jb_share_send(array[''ann@n.co'',''stranger@x.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') \gset s_
select pg_temp.ck('inbox carries the sender''s profile name and school', (pg_temp.run('ann','select public.jb_share_inbox()::text')::json->0->>'fromName')='Cal Cole' and (pg_temp.run('ann','select public.jb_share_inbox()::text')::json->0->>'fromSchool')='Lehi', pg_temp.run('ann','select public.jb_share_inbox()::text'));
select pg_temp.ck('coaches traded with show as recent contacts on both sides (one with no account has no name)', (select string_agg((x->>'email')||'='||(x->>'rel')||'='||(x->>'name'), ',' order by x->>'email') from json_array_elements(pg_temp.run('cal','select public.jb_share_contacts()::text')::json) x)='ann@n.co=recent=Ann Adams,dee@n.co=friend=Dee Dunn,stranger@x.co=recent=' and pg_temp.run('ann','select public.jb_share_contacts()::text') like '%cal@n.co%', pg_temp.run('cal','select public.jb_share_contacts()::text'));
-- block
create temp table b1 as select pg_temp.run('ann','select public.jb_coach_block('''||pg_temp.id('cal')||''')::text') j;
select pg_temp.ck('Ann blocks Cal: he vanishes from her directory and contacts, and she from his', pg_temp.run('ann','select public.jb_coach_search(''cal'')::text')='[]' and pg_temp.run('cal','select public.jb_coach_search(''ann'')::text')='[]' and pg_temp.run('ann','select public.jb_share_contacts()::text') not like '%cal@n.co%' and pg_temp.run('cal','select public.jb_share_contacts()::text') not like '%ann@n.co%');
select pg_temp.ck('Cal cannot ask her, and is told only that she is not available', pg_temp.run('cal','select public.jb_friend_request('''||pg_temp.id('ann')||''')::text') like 'ERR: That coach is not available%');
create temp table b2 as select pg_temp.run('cal', 'select public.jb_share_send(array[''ann@n.co''], ''cards'', ''Blocked send'', '||:'CARDS'||'::jsonb)::text') j;
select pg_temp.ck('Cal sends to her anyway: it looks sent to him, never reaches her list, and is marked so no email goes', (select j::json->>'ok' from b2)='true' and pg_temp.run('ann','select public.jb_share_inbox()::text') not like '%Blocked send%' and (select removed_at is not null and email_sent_at is not null from public.coach_shares where title='Blocked send'), (select j from b2));
select pg_temp.ck('a normal send still gets no such mark', (select removed_at is null and email_sent_at is null from public.coach_shares where title='T' and to_email='ann@n.co'));
create temp table b3 as select pg_temp.run('ann','select public.jb_coach_block('''||pg_temp.id('bob')||''')::text') j;
select pg_temp.ck('blocking a friend ends the friendship', (select j::json->>'ok' from b3)='true' and not exists (select 1 from public.coach_links where a=least(pg_temp.id('ann')::uuid,pg_temp.id('bob')::uuid) and b=greatest(pg_temp.id('ann')::uuid,pg_temp.id('bob')::uuid)) and (pg_temp.run('bob','select public.jb_friends()::text')::json->>'friends')='[]');
select pg_temp.ck('unblocking lets him be found again (she is listed), but they are not friends again by itself', (pg_temp.run('ann','select public.jb_coach_block('''||pg_temp.id('bob')||''',false)::text')::json->>'ok')='true' and (pg_temp.run('bob','select public.jb_coach_search(''ann'')::text')::json->0->>'rel')='none');
-- remove, report, unlist
select pg_temp.ck('unfriend works from either side', (pg_temp.run('dee','select public.jb_friend_remove('''||pg_temp.id('cal')||''')::text')::json->>'ok')='true' and (pg_temp.run('cal','select public.jb_friends()::text')::json->>'friends')='[]');
create temp table b4 as select pg_temp.run('dee','select public.jb_coach_report('''||pg_temp.id('cal')||''',''spam'')::text') j;
select pg_temp.ck('report is recorded with who and why', (select j::json->>'ok' from b4)='true' and (select reason from public.coach_reports)='spam' and (select reporter::text||'>'||reported::text from public.coach_reports)=pg_temp.id('dee')||'>'||pg_temp.id('cal') and pg_temp.run('dee','select public.jb_coach_report('''||pg_temp.id('dee')||''',''x'')::text') like 'ERR:%');
create temp table u1 as select pg_temp.run('dee','select public.jb_profile_save(''Dee Dunn'',''Bingham'',''DC'',''ID'','''','''',false)::text') j;
select pg_temp.ck('turning Listed off takes her out of the directory at once', pg_temp.run('bob','select public.jb_coach_search(''dee'')::text')='[]');
insert into auth.users (id, email) select ('10000000-0000-0000-0000-'||lpad(g::text,12,'0'))::uuid, 'bulk'||g||'@n.co' from generate_series(1,21) g;
insert into public.coach_profiles (user_id, name, listed) select id, 'Bulk '||email, true from auth.users where email like 'bulk%';
create temp table r1 as select g, pg_temp.run('eve','select 1::text') j from generate_series(1,1) g;
select pg_temp.run('eve','select public.jb_profile_save(''Eve Ely'',''X'',''HC'',''UT'','''','''',false)::text') \gset e_
create temp table r2 as select g, pg_temp.run('eve','select public.jb_friend_request('''||('10000000-0000-0000-0000-'||lpad(g::text,12,'0'))||''')::text') j from generate_series(1,21) g;
select pg_temp.ck('request limit: 20 in a day go through, the 21st is refused', (select count(*) from r2 where j not like 'ERR:%')=20 and (select j from r2 where g=21) like 'ERR: That is the limit for one day%', (select string_agg(left(j,30),'|') from r2 where j like 'ERR:%'));
select pg_temp.ck('nothing here touched teams or staff lists', (select count(*) from public.teams where name like 'Team %')=5);
