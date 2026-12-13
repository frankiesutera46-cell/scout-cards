# Rewards database tests

Runs the billing and rewards migrations on a throwaway local Postgres and checks every money and
fraud rule (43 checks). Nothing here touches Supabase.

```
initdb -D /tmp/rwdb -A trust && pg_ctl -D /tmp/rwdb -o '-p 5546' -w start
psql -p 5546 -d postgres -v ON_ERROR_STOP=1 -q -f supabase/tests/rewards_setup.sql -f supabase/billing.sql -f supabase/rewards.sql
psql -p 5546 -d postgres -At -f supabase/tests/rewards_test.sql   # ends with ALL PASSED
```

# Ended-plan lock tests

Checks that the database refuses saves from an ended plan and lets every other save through (14 checks):

```
psql -p 5546 -d postgres -q -c 'create table public.cards (id bigint generated always as identity primary key, user_id uuid not null, cards_data json, updated_at timestamptz)' -f supabase/plan_lock.sql
psql -p 5546 -d postgres -At -f supabase/tests/plan_lock_test.sql   # every line starts with pass:
```

# Server function tests

The billing, webhook and daily-job functions run offline against a mocked Stripe and database:

```
cd supabase/tests/edge && for f in billing webhook cron emails; do node --experimental-strip-types $f.test.mjs; done
```
