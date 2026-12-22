"""Editable PowerPoint: title and notes, or only the play card. python3 tools/test_pptxbare.py x [port] [screenshot.png]"""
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
    from pptx import Presentation
    load('field.pdf','kick.pdf');bring()
    def save(bare,scope):
        pg.click('#btnExportMenu') if pg.query_selector('#btnExportMenu') else pg.click('button:has-text("Export") >> nth=0');pg.wait_for_timeout(150);pg.click('#btnPptx');pg.wait_for_timeout(100);pg.click(f'#pptxScope [data-pxbare="{bare}"]');pg.wait_for_timeout(80)
        if len(sys.argv)>3: pg.screenshot(path=sys.argv[3])
        with pg.expect_download(timeout=60000) as d: pg.click(scope)
        f=f'/tmp/px{bare}.pptx';d.value.save_as(f);return Presentation(f)
    names=lambda s:[x.name for x in s.shapes]
    a=save(0,'#btnPptxOne');ok('with title and notes, as before','Notes panel' in names(a.slides[0]) and 'Play name' in names(a.slides[0]),names(a.slides[0]))
    c=save(1,'#btnPptxAll');S=c.slides;ok('one slide per card',len(S)==J("document.querySelectorAll('.lib-play').length") or len(S)==3,len(S))
    ok('no title, details, number or notes box',not any(n in ('Notes panel','Play name','Notes','Card number','Details') for s in S for n in names(s)))
    f=[x for x in S[0].shapes if x.name=='Field'][0];ok('the card fills the slide',abs(f.width-c.slide_width)<2e4 and abs(f.height-c.slide_height)<2e4,[f.width,c.slide_width,f.height,c.slide_height])
    ok('players are still shapes',sum(n.startswith('Offense') for n in names(S[0]))>=11,names(S[0]))
    k=[x for x in S[len(S)-1].shapes if x.name=='Field'][0];ok('a tall kick card keeps its shape',k.height>k.width and k.height<=c.slide_height+2e4,[k.width,k.height])
    ok('the choice is remembered',J("localStorage.getItem('jbPptxBare')")=='1')
    J("jbPickCards('pptx')") if J("typeof jbPickCards!=='undefined'") else None
    ok('no errors',not errs,errs);b.close()
sys.exit(1 if bad else 0)
