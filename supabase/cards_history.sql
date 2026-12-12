-- Daily history of each coach's library, kept for a week, so an overwritten library can be restored.
-- The copy saved is the row as it was BEFORE an update: the first update of a (UTC) day stores that
-- day's starting point, and any update that drops more than half the cards stores what it replaced.
create table if not exists public.cards_history (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  day date not null default current_date,
  kind text not null default 'daily',   -- 'daily' or 'drop-HH24MISS'
  cards int,
  cards_data jsonb not null,
  saved_at timestamptz not null default now(),
  unique (user_id, day, kind)
);
alter table public.cards_history enable row level security;
drop policy if exists "own history" on public.cards_history;
create policy "own history" on public.cards_history for select using (auth.uid() = user_id);

create or replace function public.jb_card_count(d jsonb) returns int language sql immutable as $$
  select coalesce(sum(case when jsonb_typeof(g->'cards')='array' then jsonb_array_length(g->'cards') else 0 end
                    + case when jsonb_typeof(g->'playDesigns')='array' then jsonb_array_length(g->'playDesigns') else 0 end),0)::int
  from jsonb_array_elements(case when jsonb_typeof(d->'games')='array' then d->'games' else '[]'::jsonb end) g
$$;

create or replace function public.jb_cards_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare oldn int; newn int;
begin
  if OLD.cards_data is null or OLD.cards_data::jsonb = NEW.cards_data::jsonb then return NEW; end if;
  oldn := public.jb_card_count(OLD.cards_data::jsonb);
  if not exists (select 1 from public.cards_history where user_id = OLD.user_id and day = current_date and kind = 'daily') then
    insert into public.cards_history (user_id, kind, cards, cards_data) values (OLD.user_id, 'daily', oldn, OLD.cards_data::jsonb) on conflict do nothing;
    delete from public.cards_history where user_id = OLD.user_id and day < current_date - 7;
  end if;
  if oldn >= 10 then
    newn := public.jb_card_count(NEW.cards_data::jsonb);
    if newn < oldn * 0.5 then
      insert into public.cards_history (user_id, kind, cards, cards_data) values (OLD.user_id, 'drop-' || to_char(now(), 'HH24MISS'), oldn, OLD.cards_data::jsonb) on conflict do nothing;
    end if;
  end if;
  return NEW;
exception when others then
  return NEW;  -- history must never block a save
end $$;

drop trigger if exists jb_cards_history on public.cards;
create trigger jb_cards_history before update on public.cards for each row execute function public.jb_cards_history();

-- Start the history with every library as it stands today.
insert into public.cards_history (user_id, kind, cards, cards_data)
  select distinct on (user_id) user_id, 'daily', public.jb_card_count(cards_data::jsonb), cards_data::jsonb from public.cards where cards_data is not null order by user_id, updated_at desc
  on conflict do nothing;
