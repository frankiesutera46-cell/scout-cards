# Offline mode: the app opens with no connection, keeps changes on the device, and sends them when back.
# Supabase is faked: no request leaves the machine. Usage: python3 tools/test_offline.py [site] [port]
import sys, json, time, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
SITE = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != 'x' else '/tmp/pdist'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8961
SUPA = open('/tmp/fonts/node_modules/@supabase/supabase-js/dist/umd/supabase.js').read()
REF = 'lstjgirrhyweokamvcid'
UID = '11111111-2222-3333-4444-555555555555'
USER = {'id': UID, 'email': 'coach@example.com', 'aud': 'authenticated', 'role': 'authenticated', 'app_metadata': {}, 'user_metadata': {}}
T0 = 1765000000000  # the account copy this device last saw (ms)
def iso(ms): return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(ms / 1000)) + '.000Z'
def card(i, name): return {'id': i, 'name': name, 'dd': '', 'formation': 'doubR', 'routes': {}, 'lines': []}
def lib(*files): return {'games': [{'name': n, 'cards': [card(i + 1, c) for i, c in enumerate(cs)], 'playDesigns': [], 'scoutReports': [], 'updatedAt': u} for n, cs, u in files], 'activeGame': 0}
BASE = lib(('Week 1 vs Central', ['Dagger', 'Flood'], T0 - 5000), ('Week 2 vs Eastside', ['Mesh'], T0 - 9000))
class Hd(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', PORT), functools.partial(Hd, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def ck(n, c, d=''):
    print(('PASS ' if c else 'FAIL ') + n + (' -> ' + str(d) if d != '' else '')); (None if c else fails.append(n))

class Fake:  # the account, as far as the app can tell
    def __init__(s): s.up = False; s.row = None; s.writes = []
    def handle(s, route):
        u = route.request.url
        if not s.up: return route.abort('internetdisconnected')
        if '/auth/v1/token' in u:
            exp = int(time.time()) + 3600
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'access_token': 'a2', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'refresh_token': 'r2', 'user': USER}))
        if '/auth/v1/user' in u: return route.fulfill(status=200, content_type='application/json', body=json.dumps(USER))
        if '/rest/v1/cards' in u:
            m = route.request.method
            if m == 'GET':
                rows = [] if not s.row else ([{'id': 1}] if 'select=id' in u else [{'cards_data': s.row[0], 'updated_at': iso(s.row[1]), 'id': 1, 'user_id': UID}])
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
            if m in ('PATCH', 'POST'):
                b = json.loads(route.request.post_data or '{}'); s.writes.append(b.get('cards_data'))
                return route.fulfill(status=204, body='')
        if '/rest/v1/rpc/' in u: return route.fulfill(status=404, content_type='application/json', body='{"message":"not set up"}')
        return route.fulfill(status=200, content_type='application/json', body='[]')

def start(b, seed, fake, sw='block'):
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, service_workers=sw)
    if seed:
        ses = {'access_token': 'a1', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) - 7200, 'refresh_token': 'r1', 'user': USER}
        js = "if(!sessionStorage.getItem('seeded')){localStorage.setItem('sb-%s-auth-token',%s);localStorage.setItem('%s_scoutCards2',%s);localStorage.setItem('%s_jbCloudStamp','%d');localStorage.setItem('v2libCollapsed','0');sessionStorage.setItem('seeded','1')}" % (
            REF, json.dumps(json.dumps(ses)), UID, json.dumps(json.dumps(seed)), UID, T0)
        ctx.add_init_script(js)
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=SUPA))
    ctx.route('**/cdnjs.cloudflare.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=''))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    ctx.route('**/*posthog*/**', lambda r: r.abort())
    ctx.route('**/*.supabase.co/**', fake.handle)
    pg = ctx.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    return ctx, pg
E = lambda pg, s: pg.evaluate("JBF._ev(%s)" % json.dumps(s))
names = lambda pg: E(pg, "games.map(function(g){return g.name})")
pill = lambda pg: pg.evaluate("(document.getElementById('libSync')||{}).textContent||''")
def wait(pg, cond, ms=8000):
    t = time.time()
    while time.time() - t < ms / 1000:
        if E(pg, cond): return True
        pg.wait_for_timeout(150)
    return False

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])

    # 1. No connection, sign-in expired on this device: the app opens his library from this device.
    f = Fake(); ctx, pg = start(b, BASE, f)
    pg.goto(f'http://127.0.0.1:{PORT}/'); wait(pg, '!!jbOffline', 9000); pg.wait_for_timeout(300)
    ck('opens signed in, not the landing page', E(pg, "!!currentUser&&currentUser.id") == UID and pg.evaluate("!document.body.classList.contains('show-landing')&&!document.querySelector('#landing:not(.hidden)')") is not False)
    ck('his files from this device', names(pg) == ['Week 1 vs Central', 'Week 2 vs Eastside'], names(pg))
    ck('library says Offline', pill(pg) == 'Offline', pill(pg))
    ck('offline toast', 'offline' in (pg.evaluate("(document.getElementById('appToast')||{}).textContent||''")).lower())
    # a change offline is kept on this device
    E(pg, "activeGameIdx=0;cards=games[0].cards;cards[0].name='Dagger Offline';autoSave();1"); pg.wait_for_timeout(900)
    loc = json.loads(pg.evaluate("localStorage.getItem('%s_scoutCards2')" % UID))
    ck('change kept on this device', loc['games'][0]['cards'][0]['name'] == 'Dagger Offline')
    ck('marked unsaved', bool(pg.evaluate("localStorage.getItem('%s_jbUnsaved')" % UID)))
    ck('nothing sent while offline', not f.writes)
    # practice mode still runs offline
    E(pg, "jbPracOpen&&jbPracOpen();1"); pg.wait_for_timeout(500)
    ck('practice mode opens offline', pg.evaluate("!!document.querySelector('.jb-prac')"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300); E(pg, "var x=document.querySelector('.jb-prac');if(x)x.remove();1")
    # 2. Back online, nobody else saved: his offline copy goes up as is.
    f.row = (BASE, T0); f.up = True
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    ok = wait(pg, "!jbOffline&&cloudLoaded&&!savingToCloud", 10000); pg.wait_for_timeout(600)
    ck('reconnects', ok, E(pg, "JSON.stringify(jbOffline)"))
    ck('sent his offline change', bool(f.writes) and f.writes[-1]['games'][0]['cards'][0]['name'] == 'Dagger Offline', len(f.writes))
    ck('no copy files when nothing conflicted', names(pg) == ['Week 1 vs Central', 'Week 2 vs Eastside'], names(pg))
    pg.wait_for_timeout(3000); ck('library says Saved', pill(pg) == 'Saved', [pill(pg), E(pg, 'JSON.stringify([!!autoSaveTimer,savingToCloud,saveAgain,jbSaveErr,len(f.writes)])'.replace('len(f.writes)','0'))])
    ck('unsaved marker cleared', not pg.evaluate("localStorage.getItem('%s_jbUnsaved')" % UID))
    ck('no page errors', not pg.errs, pg.errs[:2]); ctx.close()

    # 3. Changed on both sides: another device saved Week 1 while this one edited Week 1 and Week 2 offline.
    f = Fake(); ctx, pg = start(b, BASE, f)
    pg.goto(f'http://127.0.0.1:{PORT}/'); wait(pg, '!!jbOffline', 9000); pg.wait_for_timeout(300)
    E(pg, "activeGameIdx=0;cards=games[0].cards;cards[1].name='Flood iPad';autoSave();1"); pg.wait_for_timeout(800)
    E(pg, "switchGame(1);cards[0].name='Mesh iPad';autoSave();1"); pg.wait_for_timeout(800)
    other = lib(('Week 1 vs Central', ['Dagger', 'Flood laptop'], T0 + 60000), ('Week 2 vs Eastside', ['Mesh'], T0 - 9000), ('Week 3 vs Lone Peak', ['Stick'], T0 + 61000))
    f.row = (other, T0 + 61000); f.up = True
    E(pg, "jbTryReconnect();1")
    ok = wait(pg, "!jbOffline&&cloudLoaded&&!savingToCloud", 10000); pg.wait_for_timeout(600)
    n = names(pg); w = f.writes[-1] if f.writes else {'games': []}
    by = {g['name']: [c['name'] for c in g['cards']] for g in w['games']}
    ck('reconnects after conflict', ok)
    ck('other device\'s Week 1 kept', by.get('Week 1 vs Central') == ['Dagger', 'Flood laptop'], by.get('Week 1 vs Central'))
    ck('this device\'s Week 1 kept as offline copy', by.get('Week 1 vs Central (offline copy)') == ['Dagger', 'Flood iPad'], list(by))
    ck('Week 2 (only changed here) takes this device\'s edit', by.get('Week 2 vs Eastside') == ['Mesh iPad'], by.get('Week 2 vs Eastside'))
    ck('Week 3 (new on the other device) kept', by.get('Week 3 vs Lone Peak') == ['Stick'])
    ck('toast names the conflict', 'offline copy' in pg.evaluate("(document.getElementById('appToast')||{}).textContent||''"))
    ck('no page errors (conflict)', not pg.errs, pg.errs[:2]); ctx.close()

    # 4. Signal drops mid-session: the account loaded fine, then saves fail. Changes are not lost.
    f = Fake(); f.up = True; f.row = (BASE, T0)
    ctx, pg = start(b, None, f)
    ses = {'access_token': 'a1', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': 'r1', 'user': USER}
    ctx.add_init_script("if(!sessionStorage.getItem('s2')){localStorage.setItem('sb-%s-auth-token',%s);sessionStorage.setItem('s2','1')}" % (REF, json.dumps(json.dumps(ses))))
    pg.goto(f'http://127.0.0.1:{PORT}/'); ok = wait(pg, "cloudLoaded", 8000)
    ck('loads from the account online', ok and names(pg) == ['Week 1 vs Central', 'Week 2 vs Eastside'], names(pg))
    ck('load leaves a copy on this device', json.loads(pg.evaluate("localStorage.getItem('%s_scoutCards2')||'{}'" % UID)).get('games') is not None)
    f.up = False
    E(pg, "activeGameIdx=0;cards=games[0].cards;cards[0].name='Dagger Sideline';jbSaveNow();1")
    t1 = time.time(); ok = wait(pg, "!!jbOffline", 40000); print('  offline after', round(time.time() - t1, 1), 's')
    ck('a failed save switches to Offline', ok and pill(pg) == 'Offline', pill(pg))
    f.up = True; E(pg, "jbTryReconnect();1")
    ok = wait(pg, "!jbOffline&&!savingToCloud&&!jbSaveErr", 10000); pg.wait_for_timeout(500)
    ck('sends it when back', ok and f.writes and f.writes[-1]['games'][0]['cards'][0]['name'] == 'Dagger Sideline')
    ck('no page errors (mid-session)', not pg.errs, pg.errs[:2]); ctx.close()

    # 5. A signed-out visitor offline is not treated as signed in.
    f = Fake(); ctx, pg = start(b, None, f); pg.goto(f'http://127.0.0.1:{PORT}/'); pg.wait_for_timeout(2000)
    ck('signed out stays signed out', E(pg, "!currentUser&&!jbOffline")); ctx.close()

    # 6. Service worker: once visited, the page loads with no connection at all.
    f = Fake(); ctx, pg = start(b, None, f, sw='allow')
    pg.goto(f'http://127.0.0.1:{PORT}/'); pg.wait_for_timeout(1500)
    pg.evaluate("navigator.serviceWorker.ready.then(function(){return 1})"); pg.reload(); pg.wait_for_timeout(1500)
    ck('service worker controls the page', pg.evaluate("!!navigator.serviceWorker.controller"))
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(2000)
    ck('page loads with no connection', pg.evaluate("typeof JBF==='object'"))
    ck('supabase library served from cache', pg.evaluate("!!window.supabase"))
    ctx.close()
    b.close()
print('FAILS', fails)
