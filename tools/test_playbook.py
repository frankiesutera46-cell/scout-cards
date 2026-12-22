import sys, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

SITE = sys.argv[1]; PORT = 8796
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
    pg.evaluate('window.JBPlaybook.open()'); pg.wait_for_timeout(500)
    txt = pg.inner_text('#pbkMain').lower()
    check('old defense data loads', '3 calls' in txt, txt[:120])
    check('defense labels', 'pressure' in txt and 'front, then coverage' in txt and 'pick a front' in txt)
    check('side switch shown, with Dictionary after the sides', pg.evaluate("[].map.call(document.querySelectorAll('.pbk-side button'),b=>b.textContent)") == ['Offense','Defense','Special teams','Dictionary'])

    pg.click('[data-act="side"][data-v="off"]'); pg.wait_for_timeout(300)
    txt = pg.inner_text('#pbkMain').lower()
    check('offense empty state', 'build your offense playbook' in txt and 'play type, formation, concept' in txt, txt[:150])

    pg.click('#pbkMain [data-act="import"]'); pg.wait_for_timeout(300)
    imp = pg.inner_text('.pbk-dlg')
    check('import says offense', 'Import offense' in imp and 'Formation, Concept, Play type, Personnel' in imp, imp[:200])
    with pg.expect_download() as d:
        pg.click('[data-act="tpl"]')
    tpl = open(d.value.path()).read()
    check('offense template headers', tpl.splitlines()[0] == 'Call,Formation,Concept,Play type,Personnel,Snaps,Tag,Slide,Link,Notes', tpl.splitlines()[0])
    check('offense template name', d.value.suggested_filename == 'juice-box-offense-playbook-template.csv', d.value.suggested_filename)
    pg.set_input_files('#pbkCsv', '/tmp/off.csv'); pg.wait_for_timeout(500)
    check('offense import message', '5 added' in pg.inner_text('#pbkImpMsg'), pg.inner_text('#pbkImpMsg'))
    pg.click('[data-act="mclose"]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#pbkMain').lower()
    check('offense count and labels', '5 plays' in txt and 'play type' in txt and 'formation, then concept' in txt and 'pick a formation' in txt, txt[:200])
    chips = pg.eval_on_selector_all('.pbk-step:nth-of-type(1) .pbk-chip', 'e=>e.map(x=>x.textContent.trim())')
    check('play type chips in order', chips[:4] == ['All 5', 'Run 2', 'Pass 2', 'RPO 1'], chips)
    pg.click('[data-act="ty"][data-v="Pass"]'); pg.click('[data-act="a"][data-v="Trips Rt"]'); pg.click('[data-act="b"][data-v="Dagger"]'); pg.wait_for_timeout(200)
    names = pg.eval_on_selector_all('.pbk-card-n', 'e=>e.map(x=>x.textContent)')
    check('filter Pass > Trips Rt > Dagger', names == ['Trips Rt Dagger'], names)
    check('pass pill colour class', pg.evaluate("!!document.querySelector('.pbk-card .pbk-ty-pass')"))
    pg.click('.pbk-card'); pg.wait_for_timeout(200)
    dl = pg.inner_text('.pbk-dlg').lower()
    check('card details use offense labels', all(k in dl for k in ['formation', 'concept', 'play type', 'personnel', '11']) and '3rd down' not in dl and 'snaps' not in dl and all(1 for _ in [0]), dl[:200])
    pg.click('[data-act="mclose"]')
    # concept-first order, and multi-concept split
    pg.click('[data-act="mode"][data-v="cf"]'); pg.click('[data-act="ty"][data-v=""]'); pg.wait_for_timeout(150)
    concepts = pg.eval_on_selector_all('.pbk-step:nth-of-type(2) .pbk-chip', 'e=>e.map(x=>x.textContent.trim().replace(/ \\d+$/,""))')
    check('concept-first lists split concepts', 'IZ' in concepts and 'Bubble' in concepts, concepts)
    # add a play by hand: form labels
    pg.click('.pbk-top [data-act="add"]'); pg.wait_for_timeout(200)
    labels = pg.eval_on_selector_all('#pbkForm .pbk-f > span', 'e=>e.map(x=>x.textContent)')
    check('form labels are offense', all(k in labels for k in ['Formation', 'Concept', 'Play type', 'Personnel']), labels)
    pg.fill('#pfName', 'Empty Stick'); pg.fill('#pfFront', 'Empty'); pg.fill('#pfCov', 'Stick'); pg.fill('#pfType', 'Pass')
    pg.click('#pfSave'); pg.wait_for_timeout(400)
    check('hand-added play counted', '6 plays' in pg.inner_text('#pbkMain').lower())
    with pg.expect_download() as d2:
        pg.click('.pbk-top [data-act="import"]'); pg.wait_for_timeout(200); pg.click('[data-act="export"]')
    exp = open(d2.value.path()).read().splitlines()
    check('offense export', exp[0].startswith('Call,Formation,Concept') and len(exp) == 7 and d2.value.suggested_filename == 'my-offense-playbook.csv', (exp[0], len(exp)))
    pg.click('[data-act="mclose"]')

    # back to defense: untouched
    pg.click('[data-act="side"][data-v="def"]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#pbkMain').lower()
    check('defense untouched after offense work', '3 calls' in txt and 'pressure' in txt)
    pg.click('#pbkMain [data-act="import"]' if pg.query_selector('#pbkMain [data-act="import"]') else '.pbk-top [data-act="import"]'); pg.wait_for_timeout(200)
    with pg.expect_download() as d3:
        pg.click('[data-act="tpl"]')
    check('defense template unchanged', open(d3.value.path()).read().splitlines()[0] == 'Call,Front,Coverage,Pressure,Who,Snaps,Tag,Slide,Link,Notes')
    pg.click('[data-act="mclose"]')
    saved = json.loads(pg.evaluate("localStorage.getItem('jbCallPlaybook')"))
    check('saved shape has both sides', len(saved.get('calls', [])) == 3 and len(saved.get('ocalls', [])) == 6 and saved.get('side') == 'def', {k: (len(v) if isinstance(v, list) else v) for k, v in saved.items()})

    # reload remembers side and both lists
    pg.click('[data-act="side"][data-v="off"]'); pg.wait_for_timeout(200)
    pg.reload(wait_until='networkidle'); pg.evaluate("location.search='?demo'"); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(400); pg.wait_for_timeout(400)
    pg.evaluate('window.JBPlaybook.open()'); pg.wait_for_timeout(400)
    check('reload opens on offense', '6 plays' in pg.inner_text('#pbkMain').lower())
    check('no page errors (owner)', not errs, errs)
    ctx.close()

    # View-only link: new snapshot with both sides
    share = {'kind': 'playbook', 'side': 'off',
             'calls': [{'name': 'Base 4', 'front': 'Base', 'coverage': 'C4', 'type': 'Base'}],
             'ocalls': [{'name': 'Trips Rt Dagger', 'front': 'Trips Rt', 'coverage': 'Dagger', 'type': 'Pass', 'who': '11', 'us': ['https://example.com/a.jpg']}]}
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block'); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); wire(pg, share)
    pg.goto(f'http://127.0.0.1:{PORT}/?playbook=abc', wait_until='networkidle'); pg.wait_for_timeout(800)
    txt = pg.inner_text('#pbkMain').lower()
    check('viewer opens on owner side (offense)', '1 plays' in txt or '1 play' in txt, txt[:120])
    check('viewer can switch sides when both exist', pg.evaluate("document.querySelectorAll('.pbk-side button').length") == 2)
    check('viewer offense picture attached', pg.evaluate("!!document.querySelector('.pbk-card img')"))
    pg.click('[data-act="side"][data-v="def"]'); pg.wait_for_timeout(200)
    check('viewer defense side', 'base 4' in pg.inner_text('#pbkMain').lower())
    check('viewer cannot edit', pg.query_selector('.pbk-top [data-act="add"]') is None)
    ctx.close()
    # Old share snapshot (defense only, no ocalls): no switch, defense shown
    old = {'kind': 'playbook', 'calls': [{'name': 'Crash', 'front': 'Ace', 'coverage': 'C0', 'type': 'Blitz'}]}
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block'); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); wire(pg, old)
    pg.goto(f'http://127.0.0.1:{PORT}/?playbook=old', wait_until='networkidle'); pg.wait_for_timeout(800)
    check('old share link still works', 'crash' in pg.inner_text('#pbkMain').lower())
    check('old share has no side switch', pg.evaluate("document.querySelectorAll('.pbk-side button').length") == 0)
    pg.screenshot(path='/tmp/shots/pb-viewer-old.png')
    check('no page errors (viewer)', not errs, errs)
    b.close()
srv.shutdown()
print('FAILED:', fails if fails else 'none')
