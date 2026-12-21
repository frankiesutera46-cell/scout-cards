import sys, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

SITE = sys.argv[1]; PORT = 8797
socketserver.TCPServer.allow_reuse_address = True
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE); H.log_message = lambda *a: None
srv = socketserver.TCPServer(('127.0.0.1', PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
SUPA = open('/tmp/fonts/node_modules/@supabase/supabase-js/dist/umd/supabase.js').read()
fails = []
def check(name, cond, detail=''):
    print(('PASS ' if cond else 'FAIL ') + name + (('  -> ' + str(detail)) if detail != '' else ''))
    if not cond: fails.append(name)

OLD_DEF = {'calls': [
    {'name': 'Base 4', 'front': 'Base', 'coverage': 'C4', 'type': 'Base', 'who': '', 'snaps': 12},
    {'name': 'Load Favre 3', 'front': 'Load', 'coverage': 'C3', 'type': 'Sim', 'who': 'Nickel', 'snaps': 5},
    {'name': 'Crash', 'front': 'Ace', 'coverage': 'C0', 'type': 'Blitz', 'who': 'LB', 'snaps': 3}]}
OFF_CSV = ('Call,Formation,Concept,Play type,Personnel,Snaps,Tag,Slide,Link,Notes\n'
           'Trips Rt Dagger,Trips Rt,Dagger,Pass,11,8,3rd down,4,,\n'
           'Trips Rt Mesh,Trips Rt,Mesh,Pass,11,3,,5,,\n'
           'Deuce Lt Inside Zone,Deuce Lt,Inside Zone,Run,12,14,,7,,\n'
           'Doubles Bubble Read,Doubles,IZ / Bubble,RPO,11,6,,,,"Two concepts"\n'
           'Trey Rt Power,Trey Rt,Power,Run,12,9,Red zone,,,\n')
open('/tmp/off.csv', 'w').write(OFF_CSV)

def wire(pg, share=None):
    pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=SUPA))
    pg.route('**/cdnjs.cloudflare.com/**', lambda r: r.fulfill(status=200, body=''))
    def supa(r):
        if share is not None and '/rest/v1/shares' in r.request.url:
            r.fulfill(status=200, content_type='application/json', body=json.dumps({'data': share}))
        else:
            r.abort()
    pg.route('**/*.supabase.co/**', supa)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block', accept_downloads=True)
    ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('jbCallPlaybook', %s);sessionStorage.setItem('seeded','1')}" % json.dumps(json.dumps(OLD_DEF)))
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); wire(pg)
    pg.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle')
    pg.evaluate("location.search='?demo'"); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400); pg.wait_for_timeout(500)
    # a sheet on its way in: pick New or an existing call
    ADD = "(function(){var c=document.createElement('canvas');c.width=80;c.height=50;var x=c.getContext('2d');x.fillStyle='#ccc';x.fillRect(0,0,80,50);return new Promise(function(ok){c.toBlob(function(b){window.JBPlaybook.addSheet({blob:b,side:'def',name:'%s',label:'play sheet'});ok(1)})})})()"
    pg.evaluate(ADD % 'Something New'); pg.wait_for_timeout(900)
    dlg = pg.inner_text('.pbk-dlg')
    check('picker opens first', 'New call, or add it to one you have?' in dlg, dlg[:160])
    check('lists the 3 defense calls', pg.locator('[data-act="pendto"]').count() == 3)
    pg.fill('#pbkPendQ', 'load'); pg.wait_for_timeout(200)
    check('search narrows the list', pg.locator('[data-act="pendto"]').count() == 1 and 'Load Favre 3' in pg.inner_text('#pbkPendL'))
    pg.fill('#pbkPendQ', 'zzz'); pg.wait_for_timeout(200)
    check('no match says so', 'No call matches' in pg.inner_text('#pbkPendL'))
    pg.fill('#pbkPendQ', ''); pg.wait_for_timeout(200)
    pg.click('[data-act="pendto"]:has-text("Crash")'); pg.wait_for_timeout(400)
    check('picking a call opens it', pg.input_value('#pfName') == 'Crash' and pg.is_checked('input[name="pfHow"][value="add"]'))
    pg.screenshot(path='/tmp/pbpend_form.png')
    pg.click('[data-act="pendback"]'); pg.wait_for_timeout(300)
    check('Back returns to the list', pg.locator('[data-act="pendto"]').count() == 3)
    pg.click('[data-act="pendnew"]'); pg.wait_for_timeout(300)
    check('New call opens a blank call with the sheet name', pg.input_value('#pfName') == 'Something New' and pg.locator('input[name="pfHow"]').count() == 0)
    pg.click('[data-act="mclose"]'); pg.wait_for_timeout(300)
    # same name goes to the top
    pg.evaluate(ADD % 'Crash'); pg.wait_for_timeout(900)
    first = pg.inner_text('[data-act="pendto"] >> nth=0')
    check('call with the same name is first and marked', 'Crash' in first and 'Same name' in first, first)
    pg.screenshot(path='/tmp/pbpend_pick.png')
    # add to the existing call and save
    pg.click('[data-act="pendto"] >> nth=0'); pg.wait_for_timeout(400)
    pg.fill('#pfFront', 'Ace'); pg.fill('#pfCov', 'C0'); pg.click('#pfSave'); pg.wait_for_timeout(1200)
    n = pg.evaluate("(function(){var d=JSON.parse(localStorage.getItem('jbCallPlaybook')||'{}');var c=(d.calls||[]).filter(function(x){return x.name==='Crash'});return [c.length,c[0]?(c[0].imgs||[]).length:-1]})()")
    check('sheet saved on the existing call, no new call made', n == [1, 1], n)
    # empty side: straight to a new call
    pg.evaluate("(function(){var c=document.createElement('canvas');c.width=8;c.height=8;return new Promise(function(ok){c.toBlob(function(b){window.JBPlaybook.addSheet({blob:b,side:'off',name:'Trips Rt Dagger',label:'card'});ok(1)})})})()"); pg.wait_for_timeout(900)
    check('a side with no plays goes straight to a new play', pg.locator('#pfName').count() == 1 and pg.locator('[data-act="pendto"]').count() == 0)
    check('no page errors', not errs, errs)
    print('FAILED: ' + (', '.join(fails) if fails else 'none'))
    b.close()
srv.shutdown()
