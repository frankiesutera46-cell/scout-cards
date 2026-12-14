-- Run on a scratch database after the team files and coach_shares.sql (with a stand-in storage.objects).
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000e1','shead@x.co'),('00000000-0000-0000-0000-0000000000e2','sstaff@x.co'),
 ('00000000-0000-0000-0000-0000000000e3','sstaff2@x.co'),('00000000-0000-0000-0000-0000000000e4','solo@y.co'),
 ('00000000-0000-0000-0000-0000000000e5','other@z.co'),('00000000-0000-0000-0000-0000000000e6','lapsed@z.co');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000e7','unconfirmed@z.co', null);
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('50000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000e1','Share Head','active',10, now()-interval '30 days', now()+interval '20 days'),
 ('50000000-0000-0000-0000-0000000000e4','00000000-0000-0000-0000-0000000000e4','Solo Team','active',1, now()-interval '30 days', now()+interval '20 days'),
 ('50000000-0000-0000-0000-0000000000e6','00000000-0000-0000-0000-0000000000e6','','canceled',1, now()-interval '60 days', now()-interval '20 days');
insert into public.team_members (team_id, email, user_id, joined_at) values
 ('50000000-0000-0000-0000-0000000000e1','sstaff@x.co','00000000-0000-0000-0000-0000000000e2', now()),
 ('50000000-0000-0000-0000-0000000000e1','sstaff2@x.co','00000000-0000-0000-0000-0000000000e3', now());
insert into storage.objects (bucket_id, name) values
 ('playbook-cards','00000000-0000-0000-0000-0000000000e2/shared/k/a.jpg'),('playbook-cards','00000000-0000-0000-0000-0000000000e2/private.jpg'),
 ('playbook-cards','00000000-0000-0000-0000-0000000000e1/headpic.jpg');

create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'null') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who),'email',who)::text end, true);
  set local role authenticated;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
\set CARDS '''{"games":[{"name":"Skyridge","cards":[{"play":"Base 4"},{"play":"Load 3"}],"playDesigns":[{"play":"PD1"}]}]}'''
\set CALLS '''{"side":"def","calls":[{"name":"Tite Mint","imgs":["00000000-0000-0000-0000-0000000000e2/shared/k/a.jpg"]}]}'''

select pg_temp.ck('direct table access is closed to a signed-in coach', pg_temp.run('sstaff@x.co','select count(*)::text from public.coach_shares') like 'ERR:%');
create temp table a1 as select pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''SHead@x.co '',''other@z.co'',''new@nowhere.co'',''sstaff@x.co''], ''cards'', ''Skyridge'', '||:'CARDS'||'::jsonb, ''look at these'')::text') j;
select pg_temp.ck('staff coach sends cards to 3 coaches (his own address dropped, case and spaces cleaned)', (select j::json->>'ok' from a1)='true' and (select json_array_length(j::json->'sent') from a1)=3 and (select count(*) from public.coach_shares)=3, (select j from a1));
select pg_temp.ck('it knows which of them have an account', (select string_agg((x->>'email')||'='||(x->>'hasAccount'), ',' order by x->>'email') from json_array_elements((select j::json->'sent' from a1)) x)='new@nowhere.co=false,other@z.co=true,shead@x.co=true', (select j from a1));
select pg_temp.ck('card count is 3 (2 cards + 1 play design)', (select min(items)=3 and max(items)=3 from public.coach_shares));
create temp table a2 as select pg_temp.run('other@z.co','select public.jb_share_inbox()::text') j;
select pg_temp.ck('the other coach sees it in Shared with me, with who sent it, unread, and without the plays', (select json_array_length(j::json) from a2)=1 and (select j::json->0->>'from' from a2)='sstaff@x.co' and (select j::json->0->>'seen' from a2)='false' and (select j::json->0->>'title' from a2)='Skyridge' and (select j from a2) not like '%Base 4%', (select j from a2));
create temp table a3 as select pg_temp.run('other@z.co','select public.jb_share_open('''||(select (j::json->0->>'id') from a2)||''')::text') j;
select pg_temp.ck('opening it returns the cards and marks it seen', (select j::json->>'ok' from a3)='true' and (select j::json->'payload'->'games'->0->'cards'->1->>'play' from a3)='Load 3' and (select seen_at is not null from public.coach_shares where to_email='other@z.co'), (select j from a3));
select pg_temp.ck('a coach it was not sent to cannot open it', (pg_temp.run('solo@y.co','select public.jb_share_open('''||(select id from public.coach_shares where to_email='other@z.co')||''')::text')::json->>'ok')='false');
select pg_temp.ck('nor can the sender open it as an inbox item, or a signed-out visitor', (pg_temp.run('sstaff@x.co','select public.jb_share_open('''||(select id from public.coach_shares where to_email='other@z.co')||''')::text')::json->>'ok')='false' and pg_temp.run(null,'select public.jb_share_inbox()::text')='[]');
select pg_temp.ck('solo coach''s inbox is empty', pg_temp.run('solo@y.co','select public.jb_share_inbox()::text')='[]');
-- sent to an address with no account, then that coach signs up
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e8','new@nowhere.co');
create temp table a4 as select pg_temp.run('new@nowhere.co','select public.jb_share_inbox()::text') j;
select pg_temp.ck('a coach who signs up later with that email finds it waiting', (select json_array_length(j::json) from a4)=1 and (select to_user from public.coach_shares where to_email='new@nowhere.co')='00000000-0000-0000-0000-0000000000e8', (select j from a4));
-- unconfirmed email cannot claim
select pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''unconfirmed@z.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') \gset u_
select pg_temp.ck('an account that never confirmed its email does not receive it', pg_temp.run('unconfirmed@z.co','select public.jb_share_inbox()::text')='[]' and (select to_user is null from public.coach_shares where to_email='unconfirmed@z.co'));
-- mark / remove / sent / revoke
select pg_temp.ck('marking added shows on the sender''s Sent list', (pg_temp.run('other@z.co','select public.jb_share_mark('''||(select id from public.coach_shares where to_email='other@z.co')||''',''added'')::text')::json->>'ok')='true'
  and (select string_agg((x->>'to')||':'||(x->>'seen')||':'||(x->>'added'), ',' order by x->>'to') from json_array_elements(pg_temp.run('sstaff@x.co','select public.jb_share_sent()::text')::json) x)='new@nowhere.co:false:false,other@z.co:true:true,shead@x.co:false:false,unconfirmed@z.co:false:false', pg_temp.run('sstaff@x.co','select public.jb_share_sent()::text'));
select pg_temp.ck('a coach cannot mark or revoke someone else''s share', (pg_temp.run('solo@y.co','select public.jb_share_mark('''||(select id from public.coach_shares where to_email='shead@x.co')||''',''removed'')::text')::json->>'ok')='false' and (pg_temp.run('other@z.co','select public.jb_share_revoke('''||(select id from public.coach_shares where to_email='shead@x.co')||''')::text')::json->>'ok')='false' and (select removed_at is null and revoked_at is null from public.coach_shares where to_email='shead@x.co'));
select pg_temp.ck('sender takes one back: it leaves the other coach''s list and cannot be opened', (pg_temp.run('sstaff@x.co','select public.jb_share_revoke('''||(select id from public.coach_shares where to_email='shead@x.co')||''')::text')::json->>'ok')='true' and pg_temp.run('shead@x.co','select public.jb_share_inbox()::text')='[]' and (pg_temp.run('shead@x.co','select public.jb_share_open('''||(select id from public.coach_shares where to_email='shead@x.co')||''')::text')::json->>'ok')='false');
select pg_temp.ck('removing from my list hides it for me only', (pg_temp.run('other@z.co','select public.jb_share_mark('''||(select id from public.coach_shares where to_email='other@z.co')||''',''removed'')::text')::json->>'ok')='true' and pg_temp.run('other@z.co','select public.jb_share_inbox()::text')='[]' and (select count(*) from public.coach_shares where to_email='other@z.co')=1);
-- limits and bad input
select pg_temp.ck('no coaches: refused', pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''sstaff@x.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: Add at least one coach%');
select pg_temp.ck('a bad address: refused, nothing sent', pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''good@a.co'',''not-an-email''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: not-an-email does not look like%' and not exists (select 1 from public.coach_shares where to_email='good@a.co'));
select pg_temp.ck('more than 10 coaches at once: refused', pg_temp.run('sstaff@x.co', 'select public.jb_share_send((select array_agg(''c''||g||''@a.co'') from generate_series(1,11) g), ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: Send to 10 coaches or fewer%');
select pg_temp.ck('empty payload and unknown kind: refused', pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''a@a.co''], ''cards'', ''T'', ''{"games":[{"name":"x","cards":[]}]}''::jsonb)::text') like 'ERR: Nothing to send%' and pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''a@a.co''], ''settings'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: Nothing to send%');
select pg_temp.ck('too big: refused', pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''a@a.co''], ''cards'', ''T'', jsonb_build_object(''games'', jsonb_build_array(jsonb_build_object(''name'',''x'',''cards'', jsonb_build_array(jsonb_build_object(''play'', repeat(''x'', 2100000)))))))::text') like 'ERR: That is too much%');
select pg_temp.ck('a coach whose plan ended cannot send', pg_temp.run('lapsed@z.co', 'select public.jb_share_send(array[''a@a.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: Sending plays needs an active plan%');
select pg_temp.ck('signed out cannot send', pg_temp.run(null, 'select public.jb_share_send(array[''a@a.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR:%');
create temp table d1 as select pg_temp.run('solo@y.co', 'select public.jb_share_send((select array_agg(''d''||g||''@a.co'') from generate_series(1,10) g), ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') j from generate_series(1,4);
select pg_temp.ck('40 in a day go through, the 41st is refused', (select count(*) from public.coach_shares where from_user='00000000-0000-0000-0000-0000000000e4')=40 and pg_temp.run('solo@y.co', 'select public.jb_share_send(array[''one@more.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: That is the limit for one day%');
-- playbook calls and pictures
create temp table c1 as select pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''solo@y.co''], ''calls'', ''Mint package'', '||:'CALLS'||'::jsonb, '''', array[''00000000-0000-0000-0000-0000000000e2/shared/k/a.jpg''])::text') j;
select pg_temp.ck('playbook calls send with their picture', (select j::json->>'ok' from c1)='true', (select j from c1));
select pg_temp.ck('he cannot name someone else''s picture in a share', pg_temp.run('sstaff@x.co', 'select public.jb_share_send(array[''solo@y.co''], ''calls'', ''x'', '||:'CALLS'||'::jsonb, '''', array[''00000000-0000-0000-0000-0000000000e1/headpic.jpg''])::text') like 'ERR: Those pictures are not yours%');
select pg_temp.ck('the coach it was sent to can read that one picture and nothing else of the sender''s', pg_temp.run('solo@y.co','select coalesce(string_agg(name,'','' order by name),''none'') from storage.objects')='00000000-0000-0000-0000-0000000000e2/shared/k/a.jpg', pg_temp.run('solo@y.co','select coalesce(string_agg(name,'','' order by name),''none'') from storage.objects'));
select pg_temp.ck('another coach cannot read it', pg_temp.run('other@z.co','select coalesce(string_agg(name,'','' order by name),''none'') from storage.objects')='none');
select pg_temp.ck('he cannot delete or change the sender''s picture', pg_temp.run('solo@y.co','with d as (delete from storage.objects where name like ''%/shared/k/a.jpg'' returning 1) select count(*)::text from d')='0' and (select count(*) from storage.objects where name like '%/shared/k/a.jpg')=1);
select pg_temp.ck('once taken back, the picture closes too', (pg_temp.run('sstaff@x.co','select public.jb_share_revoke('''||(select id from public.coach_shares where title='Mint package')||''')::text')::json->>'ok')='true' and pg_temp.run('solo@y.co','select coalesce(string_agg(name,'','' order by name),''none'') from storage.objects')='none');
-- the head coach's switch
create temp table h1 as select pg_temp.run('sstaff@x.co','select public.jb_share_people()::text') j;
select pg_temp.ck('staff coach: Send window lists the head coach and the other staff coach, outside allowed by default', (select j::json->>'staff' from h1)='["shead@x.co", "sstaff2@x.co"]' and (select j::json->>'outside' from h1)='true', (select j from h1));
select pg_temp.ck('head coach: lists his two staff, and his switch reads on', (pg_temp.run('shead@x.co','select public.jb_share_people()::text')::json->>'staff')='["sstaff2@x.co", "sstaff@x.co"]' and (pg_temp.run('shead@x.co','select public.jb_share_people()::text')::json->>'shareOutside')='true' and (pg_temp.run('shead@x.co','select public.jb_share_people()::text')::json->>'hasStaff')='true', pg_temp.run('shead@x.co','select public.jb_share_people()::text'));
select pg_temp.ck('a staff coach cannot flip the head coach''s switch', pg_temp.run('sstaff2@x.co','select public.jb_set_share_outside(false)::text') like 'ERR: No team%' and (select share_outside from public.teams where id='50000000-0000-0000-0000-0000000000e1'));
create temp table h2 as select pg_temp.run('shead@x.co','select public.jb_set_share_outside(false)::text') j;
select pg_temp.ck('head coach turns outside sharing off', (select j::json->>'shareOutside' from h2)='false' and not (select share_outside from public.teams where id='50000000-0000-0000-0000-0000000000e1'), (select j from h2));
select pg_temp.ck('staff coach now told he cannot send outside', (pg_temp.run('sstaff@x.co','select public.jb_share_people()::text')::json->>'outside')='false');
select pg_temp.ck('staff to outside: refused, naming who is not on the staff, and nothing sent', pg_temp.run('sstaff2@x.co', 'select public.jb_share_send(array[''sstaff@x.co'',''other@z.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text') like 'ERR: Your head coach has turned off sending outside the staff. Not on your staff: other@z.co' and not exists (select 1 from public.coach_shares where from_user='00000000-0000-0000-0000-0000000000e3'));
select pg_temp.ck('staff to staff and to the head coach: still fine', (pg_temp.run('sstaff2@x.co', 'select public.jb_share_send(array[''sstaff@x.co'',''shead@x.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text')::json->>'ok')='true');
select pg_temp.ck('the head coach himself can still send outside', (pg_temp.run('shead@x.co', 'select public.jb_share_send(array[''other@z.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text')::json->>'ok')='true');
select pg_temp.ck('a coach on no staff is not affected by someone else''s switch', (pg_temp.run('other@z.co', 'select public.jb_share_send(array[''anyone@a.co''], ''cards'', ''T'', '||:'CARDS'||'::jsonb)::text')::json->>'ok')='true');
select pg_temp.ck('nothing else in the database moved: teams and staff lists as they were', (select count(*) from public.team_members where team_id='50000000-0000-0000-0000-0000000000e1')=2);
