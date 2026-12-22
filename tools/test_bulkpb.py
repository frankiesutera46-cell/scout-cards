"""Many cards into the Playbook at once: after an import and from Select in the Library.
python3 tools/test_bulkpb.py x [port] [screenshot.png]"""
import os,sys,json
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0])
from make_import_fixtures import make
FX='/tmp/pbfix';make(FX);PDFJS=os.environ.get('PDFJS','/tmp/pj/package/build');bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1280,'height':850},service_workers='block')
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));up=[]
    pg.on('request',lambda r:up.append(r.url) if r.method in('POST','PUT') else None)
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS))
    pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/cdnjs.cloudflare.com/**',lambda r:r.fulfill(status=200,content_type='application/javascript',headers={'Access-Control-Allow-Origin':'*'},body=open(PDFJS+('/pdf.worker.min.js' if 'worker' in r.request.url else '/pdf.min.js')).read() if 'pdf' in r.request.url else ''))
    pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    J=pg.evaluate;C=lambda:J("JBF.card()")
    def load(*f): pg.click('#btnBuildMenu');pg.click('#btnImportPb');pg.set_input_files('#jbPbFile',[f'{FX}/{x}' for x in f]);pg.wait_for_selector('.jb-pb-list',timeout=60000);pg.wait_for_timeout(300)
    def bring(): pg.click('.jb-pb-foot [data-a=make]');pg.wait_for_selector('.jb-pb-stats');pg.click('.jb-pri[data-a=close]');pg.wait_for_timeout(300)
    store=lambda:J("JSON.parse(localStorage.getItem('jbCallPlaybook')||'{}')")
    load('field.pdf','slide.pdf','kick.pdf');pg.click('.jb-pb-foot [data-a=make]');pg.wait_for_selector('.jb-pb-stats')
    pg.click('[data-a=topb]');pg.wait_for_selector('.jb-bp');ok('import offers the whole file','Add 4 plays' in pg.inner_text('.jb-bp h2'),pg.inner_text('.jb-bp h2'))
    if len(sys.argv)>3: pg.screenshot(path=sys.argv[3])
    pg.click('[data-side=off]');pg.select_option('#jbBpTy','Pass');pg.click('.jb-bp [data-a=go]');pg.wait_for_selector('.jb-bp [data-a=open]',timeout=60000)
    ok('says how many','4 new plays' in pg.inner_text('.jb-bp'),pg.inner_text('.jb-bp'));o=store()['ocalls'];N=[c['name'] for c in o]
    ok('four calls, in order',N[-4:]==['TRIPS RT FALCON','ACE LT 24 RIVER','Under Falcon Fire','KICKOFF DEEP RIGHT'],N)
    ok('type, formation, one picture each',all(c['type']=='Pass' and len(c['imgs'])==1 for c in o[-4:]) and o[-4]['front']=='TRIPS RT',o[-4:])
    ok('each remembers its card',all(list(c['src'].values())[0]['kind']=='card' for c in o[-4:]),o[-1]['src'])
    pg.click('.jb-bp [data-a=open]');pg.wait_for_timeout(600);ok('opens the Playbook with them in it','TRIPS RT FALCON' in pg.inner_text('#pbkMain'))
    if len(sys.argv)>3: pg.screenshot(path=sys.argv[3].replace('.png','2.png'))
    J('JBPlaybook.close()');pg.wait_for_timeout(200)
    if not pg.locator('#btnSelMode').is_visible(): J("libCollapsed=false;render()") if J("typeof libCollapsed!=='undefined'") else pg.click('.lib-tab, #libTab, [title*=Library]')
    pg.wait_for_timeout(300);pg.click('#btnSelMode');pg.click('#selAll');pg.wait_for_timeout(100);ok('Select all','4 SELECTED' in pg.inner_text('.lib-actions'))
    if len(sys.argv)>3: pg.screenshot(path=sys.argv[3].replace('.png','3.png'))
    pg.click('#selPbk');pg.click('[data-side=off]');pg.click('.jb-bp [data-a=go]');pg.wait_for_selector('.jb-bp [data-a=open]');ok('same names are skipped','4 plays skipped' in pg.inner_text('.jb-bp') and len(store()['ocalls'])==len(N),pg.inner_text('.jb-bp'))
    pg.click('.jb-bp .jb-acct-f [data-a=close]');ok('select mode is off after',pg.inner_text('#btnSelMode').lower()=='select')
    def again(how,side='off'):
        pg.click('#btnSelMode');pg.click('#selAll');pg.click('#selPbk');pg.click(f'[data-side={side}]');pg.select_option('#jbBpSame',how);pg.click('.jb-bp [data-a=go]');pg.wait_for_selector('.jb-bp [data-a=open]');pg.click('.jb-bp .jb-acct-f [data-a=close]')
    again('add');ok('or go on as another sheet',[len(c['imgs']) for c in store()['ocalls'][-4:]]==[2]*4)
    again('replace');ok('or replace the picture',[len(c['imgs']) for c in store()['ocalls'][-4:]]==[1]*4)
    again('skip','def');d=store()['calls'];ok('Defense side is its own list',[c['name'] for c in d[-4:]]==N[-4:] and d[-1]['type']=='Base',d[-1])
    pg.click('#btnSelMode');pg.click('#selAll');pg.click('#selPbk');pg.click('[data-side=st]');ok('Special teams: unit from the name','play\u2019s name' in pg.inner_text('#jbBpTy'),pg.inner_text('#jbBpTy'));pg.click('.jb-bp [data-a=go]');pg.wait_for_selector('.jb-bp [data-a=open]')
    st=store()['scalls'];ok('kickoff lands in Kickoff',[c['type'] for c in st if c['name']=='KICKOFF DEEP RIGHT']==['Kickoff'] and len(st)==4,st);pg.click('.jb-bp [data-a=open]');pg.wait_for_timeout(500)
    ok('opens on the Special teams side',pg.inner_text('.pbk-side .on').lower()=='special teams' and 'KICKOFF' in pg.inner_text('#pbkMain').upper())
    if len(sys.argv)>3: pg.screenshot(path=sys.argv[3].replace('.png','4.png'))
    n0=len(store()['ocalls']);pg.click('[data-act=side][data-v=off]');pg.click('[data-act=selmode]');pg.click('[data-act=selshown]');pg.click('[data-act=movesel]');pg.wait_for_timeout(150)
    if len(sys.argv)>3: pg.screenshot(path=sys.argv[3].replace('.png','5.png'))
    pg.click('[data-act=movego][data-v=st]');pg.wait_for_timeout(300);s=store();ok('moved to Special teams with pictures',len(s['ocalls'])==0 and len(s['scalls'])==4+n0 and all(c['imgs'] for c in s['scalls']),[len(s['ocalls']),len(s['scalls'])])
    for k in ('list','table','cards'): pg.click(f'[data-act=layout][data-v={k}]');pg.wait_for_timeout(100)
    pg.click('[data-act=dict]');pg.click('[data-act=dside][data-v=st]');pg.wait_for_timeout(150);ok('its own Dictionary words','special teams dictionary' in pg.inner_text('#pbkMain').lower())
    pg.reload();pg.wait_for_timeout(800);J('JBPlaybook.open()');pg.wait_for_timeout(500);ok('still there after a reload','KICKOFF DEEP RIGHT' in pg.inner_text('#pbkMain'),pg.inner_text('#pbkMain')[:200])
    ok('no errors',not errs,errs);b.close()
sys.exit(1 if bad else 0)
