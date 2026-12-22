import sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
SITE='/tmp/pdist'; OUT='/tmp/op'; PORT=int(sys.argv[2]) if len(sys.argv)>2 else 8873
FONTS='/tmp/fonts/node_modules/@fontsource'
SUPA=open('/tmp/fonts/node_modules/@supabase/supabase-js/dist/umd/supabase.js').read()
CSS='\n'.join(f"@font-face{{font-family:'{f}';font-weight:{w};src:url(http://127.0.0.1:{PORT}/__fonts/{k}/files/{k}-latin-{w}-normal.woff2) format('woff2')}}" for f,k in [('JetBrains Mono','jetbrains-mono'),('Space Grotesk','space-grotesk'),('Inter Tight','inter-tight')] for w in [400,500,600,700])
class Hd(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def translate_path(self,path):
        if path.startswith('/__fonts/'): return FONTS+path[len('/__fonts'):].split('?')[0]
        return super().translate_path(path)
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(('127.0.0.1',PORT),functools.partial(Hd,directory=SITE));threading.Thread(target=srv.serve_forever,daemon=True).start()
OFF_FRONT="-Line- Big on big, back checks the Will\n-X- Go route, win outside\n-Z- Dig at 12, settle in the window vs zone\n-H- Seam, bend away from the safety\n-Y- Hitch at 5, sit in the hole"
OFF_COV="-Pre-snap- Find the post safety\n-Read- Seam to dig to Y hitch\n-vs Quarters- Hold the safety with your eyes, dig behind him\n-vs Cover 0- Throw hot to the hitch"
PLAYS=[('#1 Dagger','Trips Rt','Dagger','Pass'),('#2 Flood Rt','Trips Rt','Flood','Pass'),('#3 Inside Zone','Doubles','Inside Zone','Run')]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1280,'height':800},device_scale_factor=1,service_workers='block',accept_downloads=True)
    ctx.add_init_script("try{localStorage.setItem('v2libCollapsed','1')}catch(e){}")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS))
    pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/cdnjs.cloudflare.com/**',lambda r:r.fulfill(status=200,body=''))
    pg.route('**/*.supabase.co/**',lambda r:r.abort())
    pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle')
    pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(1000)
    import base64
    fails=[]
    def ck(n,c,d=''):
        print(('PASS ' if c else 'FAIL ')+n+(' -> '+str(d) if d!='' else ''));(None if c else fails.append(n))
    pg.click('#btnCreateMenu');pg.click('#btnPlaySheet');pg.wait_for_timeout(1500)
    ck('1 play landscape tile listed',pg.locator('#psLay [data-v=one]').count()==1)
    pg.click('#psLay [data-v=one]');pg.wait_for_timeout(900)
    ck('1 play picker',pg.locator('[data-psplay]').count()==1)
    ck('bar title prefilled',pg.input_value('[data-pscap="0"]').startswith('PLAY: '),pg.input_value('[data-pscap="0"]'))
    pg.fill('[data-pscap="0"]','PLAY: Base 4 vs 3x1');pg.wait_for_timeout(1200)
    dims=pg.evaluate("[document.querySelector('#psCanvas').width,document.querySelector('#psCanvas').height]")
    ck('preview is landscape',dims[0]>dims[1],dims)
    pg.locator('#psCanvas').screenshot(path='/tmp/op/sheet_one.png')
    with pg.expect_download() as dl0: pg.click('[data-ps=pdf]')
    dl0.value.save_as('/tmp/op/sheet_one.pdf')
    import subprocess
    ck('pdf page is 720 x 540','720 x 540' in subprocess.run(['pdfinfo','/tmp/op/sheet_one.pdf'],capture_output=True,text=True).stdout)
    txt=subprocess.run(['pdftotext','/tmp/op/sheet_one.pdf','-'],capture_output=True,text=True).stdout
    ck('pdf has the bar title','PLAY: Base 4 vs 3x1' in txt)
    pg.click('#psLay [data-v=two]');pg.wait_for_timeout(900)
    dims=pg.evaluate("[document.querySelector('#psCanvas').width,document.querySelector('#psCanvas').height]")
    ck('2 plays still portrait with 2 pickers',dims[0]<dims[1] and pg.locator('[data-psplay]').count()==2,dims)
    print('errors',errs);print('FAILS',fails)
    b.close()
srv.shutdown()
