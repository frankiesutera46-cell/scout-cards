"""Joins the database setup files, in the order they went live, into one file for the TEST database.
Leaves out every scheduled job and web call, so the test database can never email anyone.
Usage: python3 scripts/make_test_schema.py > /tmp/test_schema.sql"""
import re, sys, pathlib
S = pathlib.Path(__file__).resolve().parent.parent / 'supabase'
ORDER = '''playbook billing welcome comped_invites plan_price trial_emails comps leads processes cards_history
rewards plan_lock team_roles comp_staff team_playbook coach_shares coach_network coach_messages coach_invites
coach_request_email coach_thread_shares cards_one_row coach_push coach_sheets saved_sheets team_files
team_branding staff_view coach_scripts week_files'''.split()
missing = {p.stem for p in S.glob('*.sql')} - set(ORDER) - {'test_base', 'test_schema'}
if missing: sys.exit('New setup files not in ORDER yet: ' + ', '.join(sorted(missing)))
out = ["do $$ begin if exists (select 1 from pg_class where relname='cards' and relnamespace='public'::regnamespace) "
       "then raise exception 'This database already has Juice Box in it. Stopping.'; end if; end $$;",
       (S / 'test_base.sql').read_text()]
for n in ORDER:
    t = (S / (n + '.sql')).read_text()
    t = re.sub(r"select cron\.unschedule\([^;]*;", '', t)
    t = re.sub(r"select cron\.schedule\(.*?\$\$\s*\);", '', t, flags=re.S)
    t = re.sub(r"perform cron\.unschedule\([^;]*;", '', t)
    t = re.sub(r"perform cron\.schedule\(.*?\$job\$\s*\);", 'null;', t, flags=re.S)
    t = re.sub(r"create extension if not exists pg_(cron|net)[^;]*;", '', t)
    t = re.sub(r"insert into public\.jb_comps [^;]*;", '', t)  # real coaches stay out of the test database
    out.append(f'-- ===== {n}.sql =====\n' + t)
sql = '\n'.join(out)
bad = [l for l in sql.splitlines() if not l.strip().startswith('--') and re.search(r'cron\.schedule|net\.http|lstjgirrhyweokamvcid', l)]
if bad: sys.exit('Scheduled job or live address still in the test schema:\n' + '\n'.join(bad))
print(sql)
