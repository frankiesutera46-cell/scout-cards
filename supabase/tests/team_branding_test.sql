-- Run on a scratch database after billing.sql ... comp_staff.sql and team_branding.sql.
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000b701','hc@tb.co'),('00000000-0000-0000-0000-00000000b702','dan@tb.co'),
 ('00000000-0000-0000-0000-00000000b703','out@tb.co'),('00000000-0000-0000-0000-00000000b704','hc2@tb.co'),
 ('00000000-0000-0000-0000-00000000b705','solo@tb.co'),('00000000-0000-0000-0000-00000000b706','old@tb.co'),
 ('00000000-0000-0000-0000-00000000b707','oldstaff@tb.co'),('00000000-0000-0000-0000-00000000b708','invited@tb.co'),
 ('00000000-0000-0000-0000-00000000b709','nobrand@tb.co'),('00000000-0000-0000-0000-00000000b710','nbstaff@tb.co');
insert into public.teams (id, owner, name, status, seats, trial_ends, current_period_end) values
 ('20000000-0000-0000-0000-00000000b701','00000000-0000-0000-0000-00000000b701','Chargers','active',10, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-00000000b704','00000000-0000-0000-0000-00000000b704','Other','active',5, now()-interval '30 days', now()+interval '20 days'),
 ('20000000-0000-0000-0000-00000000b706','00000000-0000-0000-0000-00000000b706','Lapsed','canceled',5, now()-interval '60 days', now()-interval '20 days'),
 ('20000000-0000-0000-0000-00000000b709','00000000-0000-0000-0000-00000000b709','Plain','active',5, now()-interval '30 days', now()+interval '20 days');
insert into public.team_members (team_id, email, user_id, joined_at) values
 ('20000000-0000-0000-0000-00000000b701','dan@tb.co','00000000-0000-0000-0000-00000000b702', now()),
 ('20000000-0000-0000-0000-00000000b704','out@tb.co','00000000-0000-0000-0000-00000000b703', now()),
 ('20000000-0000-0000-0000-00000000b706','oldstaff@tb.co','00000000-0000-0000-0000-00000000b707', now()),
 ('20000000-0000-0000-0000-00000000b709','nbstaff@tb.co','00000000-0000-0000-0000-00000000b710', now());
insert into public.team_members (team_id, email) values ('20000000-0000-0000-0000-00000000b701','invited@tb.co');
delete from public.cards where user_id in (select id from auth.users where email like '%@tb.co');
insert into public.cards (user_id, cards_data) values
 ('00000000-0000-0000-0000-00000000b701','{"games":[{"name":"SECRET FILE","cards":[{"play":"SECRET PLAY"}]}],"settings":{"branding":{"teamName":"Corner Canyon","logoUrl":"https://x.org/cc.png","logoData":"data:image/png;base64,AAAA","primaryColor":"#0b1f3a","extra":"nope"},"quickTexts":["SECRET TEXT"],"prefs":{"secret":1}}}'),
 ('00000000-0000-0000-0000-00000000b702','{"games":[],"settings":{"branding":{"teamName":"Dan Own","primaryColor":"#ff0000"}}}'),
 ('00000000-0000-0000-0000-00000000b704','{"games":[],"settings":{"branding":{"teamName":"Other Team","primaryColor":"#00ff00"}}}'),
 ('00000000-0000-0000-0000-00000000b706','{"games":[],"settings":{"branding":{"teamName":"Lapsed Team"}}}'),
 ('00000000-0000-0000-0000-00000000b709','{"games":[],"settings":{"branding":{"teamName":"","logoUrl":"","primaryColor":"#8b5cf6"}}}');
create or replace function pg_temp.ck(name text, ok boolean, detail text default '') returns text language sql as $$ select case when ok then 'pass: ' else 'FAIL: ' end || name || case when ok then '' else ' -> '||coalesce(detail,'') end $$;
create or replace function pg_temp.run(who text, q text) returns text language plpgsql as $$
declare j text;
begin
  perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub',(select id from auth.users where email=who||'@tb.co'),'email',who||'@tb.co')::text end, true);
  if who is null then set local role anon; else set local role authenticated; end if;
  begin execute q into j; exception when others then reset role; perform set_config('request.jwt.claims','',true); return 'ERR: '||sqlerrm; end;
  reset role; perform set_config('request.jwt.claims','',true); return j;
end $$;
create temp table d as select pg_temp.run('dan','select public.jb_team_branding()::text') j;
select pg_temp.ck('a coach on a staff gets the head coach''s team name, logo and color', (select j::json->'branding'->>'teamName' from d)='Corner Canyon' and (select j::json->'branding'->>'primaryColor' from d)='#0b1f3a' and (select j::json->'branding'->>'logoUrl' from d)='https://x.org/cc.png' and (select j::json->'branding'->>'logoData' from d) like 'data:image/png%', (select j from d));
select pg_temp.ck('only those four things: nothing else from his settings, and none of his plays', (select j from d) not like '%SECRET%' and (select j from d) not like '%nope%' and (select count(*) from json_object_keys((select j::json->'branding' from d)))=4, (select j from d));
select pg_temp.ck('the head coach himself is told to use his own', pg_temp.run('hc','select public.jb_team_branding()::text')::json->>'ok'='false');
select pg_temp.ck('a coach on another staff gets that staff''s, not this one', pg_temp.run('out','select public.jb_team_branding()::text')::json->'branding'->>'teamName'='Other Team');
select pg_temp.ck('a coach with no staff gets none', pg_temp.run('solo','select public.jb_team_branding()::text')::json->>'ok'='false');
select pg_temp.ck('invited but never signed in: none', pg_temp.run('invited','select public.jb_team_branding()::text')::json->>'ok'='false');
select pg_temp.ck('when the head coach''s plan has ended his staff go back to their own', pg_temp.run('oldstaff','select public.jb_team_branding()::text')::json->>'ok'='false');
create temp table nb as select pg_temp.run('nbstaff','select public.jb_team_branding()::text') j;
select pg_temp.ck('a head coach who has set no branding: staff are told there is none and keep their own', (select j::json->>'ok' from nb)='true' and (select j::json->>'branding' from nb) is null, (select j from nb));
select pg_temp.ck('signed out: refused', pg_temp.run(null,'select public.jb_team_branding()::text') like 'ERR:%');
select pg_temp.ck('nobody''s saved settings were changed', (select (cards_data::jsonb)->'settings'->'branding'->>'teamName' from public.cards where user_id='00000000-0000-0000-0000-00000000b702')='Dan Own' and (select (cards_data::jsonb)->'settings'->'branding'->>'extra' from public.cards where user_id='00000000-0000-0000-0000-00000000b701')='nope');
