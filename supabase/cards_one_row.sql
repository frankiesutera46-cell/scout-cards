-- One library row per coach.
--
-- The app keeps a coach's whole library in one row of public.cards and saves with
-- "update ... where user_id = me". Nothing stopped a second row being created when two tabs made
-- their first save at the same moment (sign-up tab plus the tab the confirmation link opens), and
-- every later save then wrote the library twice. Applied live on 2026-12-15 (UTC): five accounts had
-- identical extra copies (six rows); they were removed and the rule below was added.
--
-- Safe to run again. It only removes a copy that is identical to the coach's oldest row, and stops
-- without changing anything if two rows for one coach differ.
do $$
declare left_ int;
begin
  with ranked as (
    select id, md5(cards_data::text) h,
           row_number() over (partition by user_id order by created_at, id) rn,
           first_value(md5(cards_data::text)) over (partition by user_id order by created_at, id) h1
    from public.cards where user_id is not null)
  delete from public.cards c using ranked r where c.id = r.id and r.rn > 1 and r.h = r.h1;
  select count(*) into left_ from (select user_id from public.cards where user_id is not null group by user_id having count(*) > 1) x;
  if left_ > 0 then raise exception 'duplicates that differ remain: %', left_; end if;
  create unique index if not exists cards_one_row_per_user on public.cards(user_id);
end $$;
