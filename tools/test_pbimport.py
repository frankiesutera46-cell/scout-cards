"""Import your playbook: made-up PDFs and a picture go in, cards come out. python3 tools/test_pbimport.py x [port]
Needs pdfjs-dist 3.11.174 (PDFJS=/path/to/build, default /tmp/pj/package/build), reportlab and pdftoppm."""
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
    load('field.pdf','slide.pdf','photo.png','notes.pdf')
    it=J("[...document.querySelectorAll('.jb-pb-it')].map(e=>[e.querySelector('.jb-pb-nm').value,e.querySelector('em').className,e.querySelector('input').checked,e.querySelector('.jb-pb-w').textContent])")
    ok('five pages, plays first',[i[0] for i in it]==['TRIPS RT FALCON','ACE LT 24 RIVER','Under Falcon Fire','photo','Page 1'],it)
    ok('picture and unread page are marked',[i[1] for i in it]==['ok','ok','ok','chk','no'] and [i[2] for i in it]==[True]*4+[False],it)
    ok('22 men on the full plays',it[1][3].startswith('11 players on offense, 11 on defense') and it[2][3].startswith('11 players on offense, 11 on defense'),it)
    ok('card drawn beside the page',J("!!document.querySelector('.jb-pb-b svg')"))
    pg.fill('[data-pbnm="3"]','Falcon again');pg.fill('#jbPbName','Falcon book');bring()
    c=C();ok('name, formation',c['play']=='TRIPS RT FALCON' and c['_offName']=='TRIPS RT',c.get('_offName'))
    near=lambda q,x,y:abs(q['x']-x)<2 and abs(q['y']-y)<2
    ok('spots are to scale',near(c['opos']['C'],12+(305.4-32.3)*696/547.1,365+10.1*14/10.262) and near(c['opos']['X'],12+(80-32.3)*696/547.1,378.8),c['opos'])
    ok('routes on their men',len(c['routePts'])==7 and c['routeStyle']['X']['end']=='arrow' and c['routeStyle']['LT']['end']=='block' and c['routeStyle']['H']=={'style':'dashed','end':'arrow','color':'#0000ff'},c['routeStyle'])
    x0=c['routePts']['X'][-1]['x'];q=pg.query_selector('[data-dp="o_X"]').bounding_box();X,Y=q['x']+q['width']/2,q['y']+q['height']/2
    pg.mouse.move(X,Y);pg.mouse.down();pg.mouse.move(X+50,Y,steps=6);pg.mouse.up();pg.wait_for_timeout(250);ok('drag him and his route goes too',C()['routePts']['X'][-1]['x']-x0>25)
    J("document.querySelectorAll('[data-cidx]').length");L=J("JBF.cards?JBF.cards().map(c=>c.play):null")
    if L: ok('four cards in a new file',L==['TRIPS RT FALCON','ACE LT 24 RIVER','Under Falcon Fire','Falcon again'],L)
    pg.keyboard.press('Escape');pg.keyboard.press('ArrowRight')
    load('slide.pdf');pg.check('#jbPbAdd');bring();c=C()
    ok('slide: offense on top, notes in their boxes',c['view']=='off' and c['frontTitle']=='FRONT:' and 'Contain' in c['frontNotes'] and c['covTitle']=='COVERAGE:' and c['play']=='Under Falcon Fire',[c['view'],c.get('frontTitle'),c.get('frontNotes')])
    ok('slide: five lines, all on a defender',len(c['routePts'])==5 and set(c['routePts'])<=set(c['dpos']),list(c['routePts']))
    tb=(c.get('textBoxes') or [])+(c.get('textBoxesOff') or []);ok('shadowed letters come in once',not [x for x in tb if len(x['text'])<2],tb)
    px=[q for r in c['routePts'].values() for q in r]+[q for l in (c.get('linesOff') or []) for q in l['pts']];ok('nothing runs off the card',all(8<=q['x']<=712 for q in px),px)
    ok('colors kept',c['cl']['_pc'].get('X','')=='#00994c',c['cl'])
    load('kick.pdf');J("document.querySelector('#jbPbBw').click()");pg.wait_for_timeout(200);sv=J("document.querySelector('.jb-pb-b svg').outerHTML");ok('black and white preview','#cc1a1a' not in sv.lower() and '#0000ff' not in sv.lower())
    J("document.querySelector('#jbPbBw').click()");ok('and back to color','#cc1a1a' in J("document.querySelector('.jb-pb-b svg').outerHTML").lower());bring();c=C()
    ok('kickoff: long field, ball on the 40',[c['fieldType'],c.get('tall'),c['ballOn'],c['_offName'],c['play']]==['full',1,40,'Special teams','KICKOFF DEEP RIGHT'],c)
    ys=[q['y'] for r in c['routePts'].values() for q in r]+[v['y'] for v in list(c['opos'].values())+list(c['dpos'].values())];ok('all of it is on the card',min(ys)>34 and max(ys)<505 and len(c['routePts'])==10,[min(ys),max(ys),len(c['routePts'])])
    ok('kicker and both returners (triangles)',len(c['opos'])+len(c.get('xOff') or {})==11 and len(c['dpos'])==2,[c['opos'],c['dpos']])
    load('kick.pdf');J("document.querySelector('#jbPbBw').click()");bring();c=C();ok('imported in black and white',not c['cl']['_pc'] and not any(r.get('color') for r in c['routeStyle'].values()),c['cl']);J("localStorage.removeItem('jbPbBw')")
    load('notes.pdf');ok('nothing picked: import is off',pg.is_disabled('.jb-pb-foot [data-a=make]'));pg.check('[data-pbon="0"]');bring()
    ok('page to trace sits behind the card',J("!!document.querySelector('.jb-trace')") and C()['trace']['pic'])
    pg.click('#tbTrace');pg.wait_for_timeout(150);ok('hide it',J("!document.querySelector('.jb-trace')"));pg.click('#tbTraceDel');pg.wait_for_timeout(150);ok('remove it',not C().get('trace'));pg.keyboard.press('Control+z');pg.wait_for_timeout(200);ok('undo',bool(C().get('trace')))
    pg.click('#btnBuildMenu');pg.click('#btnImportPb');open('/tmp/pbfix/deck.pptx','w').write('x');pg.set_input_files('#jbPbFile','/tmp/pbfix/deck.pptx');pg.wait_for_timeout(200);ok('PowerPoint file: told to save a PDF','PDF' in pg.inner_text('#jbPbMsg'))
    ok('nothing uploaded',not [u for u in up if '127.0.0.1' in u or 'supabase' in u],up);ok('no errors',not errs,errs);b.close()
sys.exit(1 if bad else 0)
