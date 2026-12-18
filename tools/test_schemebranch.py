import sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
SITE='/home/claude/scout-cards/dist'; OUT='/tmp/op'; PORT=8871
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
    fails=[]
    def ck(n,c,d=''):
        print(('PASS ' if c else 'FAIL ')+n+(' -> '+str(d) if d!='' else ''));(None if c else fails.append(n))
    pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(400)
    # C: combo (block + climb branch)
    pg.click('[data-sbq=combo]');pg.wait_for_timeout(150)
    ck('combo makes a branch handle',pg.locator('[data-sbbp]').count()==1)
    # RG: draw a block by hand, then branch off its end point
    pg.click('[data-sbsel=RG]');pg.click('[data-sbsel=C]');pg.wait_for_timeout(150)
    bx=pg.locator('#sbSvg').bounding_box()
    def gp(x,y):  # yard -> page coords (viewBox 720x480 , X0=-9,Y1=8, S=40)
        W,H=720,480;sc=min(bx['width']/W,bx['height']/H);ox=bx['x']+(bx['width']-W*sc)/2;oy=bx['y']+(bx['height']-H*sc)/2
        return ox+(x+9)*40*sc, oy+(8-y)*40*sc
    rg=pg.evaluate("document.querySelector('[data-sbol=RG]').getAttribute('cx')");print('RG cx',rg)
    rgx=float(rg)/40-9
    pg.mouse.click(*gp(rgx-1,1));pg.wait_for_timeout(150)
    pg.click('[data-sbpt^=RG_]');pg.wait_for_timeout(150)
    ck('branch button',pg.locator('#sbBranch').count()==1)
    pg.click('#sbBranch');pg.wait_for_timeout(150)
    pg.mouse.click(*gp(rgx+1,4));pg.wait_for_timeout(150)
    ck('RG branch drawn',pg.locator('[data-sbbp^=RG_]').count()==1)
    pg.click('[data-sbend=arrow]');pg.wait_for_timeout(100)
    pg.click('#sbMain');pg.wait_for_timeout(100)
    pg.screenshot(path='/tmp/op/sbb_builder.png')
    pg.fill('#sbName','Combo test');pg.click('#sbSave');pg.wait_for_timeout(200)
    pg.click('#sbUse');pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/op/sbb_card.png',clip={'x':560,'y':470,'width':400,'height':170})
    # reopen from card: branches come back
    pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(400)
    pg.click('[data-sbsel=all]');pg.wait_for_timeout(150)
    ck('branches read back from card',pg.locator('[data-sbbp]').count()==2,pg.locator('[data-sbbp]').count())
    pg.click('[data-sbside=L]');pg.wait_for_timeout(150)
    ck('mirror keeps branches',pg.locator('[data-sbbp]').count()==2)
    pg.click('#sbClose')
    print('FAILED:',fails or 'none');print(errs);b.close()
