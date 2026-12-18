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
    pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(500)
    ck('builder open',pg.is_visible('#sbOv'))
    pg.click('[data-sbstart=power]');pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/op/sb_power.png')
    # edit all at once: select all, tap grid -> each gets a point
    n0=pg.evaluate("document.querySelectorAll('[data-sbpt]').length")
    pg.click('[data-sbsel=all]') if pg.evaluate("document.querySelectorAll('[data-sbsel].on').length")<6 else None
    bx=pg.locator('#sbSvg').bounding_box()
    pg.mouse.click(bx['x']+bx['width']*0.5,bx['y']+bx['height']*0.2);pg.wait_for_timeout(200)
    n1=pg.evaluate("document.querySelectorAll('[data-sbpt]').length")
    ck('tap adds a point for every picked lineman',n1-n0==5,(n0,n1))
    pg.click('#sbUndo');pg.wait_for_timeout(100)
    ck('undo',pg.evaluate("document.querySelectorAll('[data-sbpt]').length")==n0)
    # drag a point
    h=pg.locator('[data-sbpt]').first.bounding_box();pg.mouse.move(h['x']+h['width']/2,h['y']+h['height']/2);pg.mouse.down();pg.mouse.move(h['x']+60,h['y']-40,steps=4);pg.mouse.up();pg.wait_for_timeout(100)
    # quick block on C only
    pg.click('[data-sbsel=all]');pg.wait_for_timeout(100)
    pg.click('[data-sbsel=C]');pg.wait_for_timeout(100)
    pg.screenshot(path='/tmp/op/sb_edit.png')
    pg.fill('#sbName','Power Rt');pg.click('#sbSave');pg.wait_for_timeout(300)
    ck('saved',pg.evaluate("document.querySelectorAll('[data-sbload]').length")==1)
    pg.click('#sbUse');pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/op/sb_card.png')
    # player popup on C -> scheme tab -> flipped
    ck('builder closed',not pg.is_visible('#sbOv'))
    pg.mouse.click(758,578);pg.wait_for_timeout(400)
    ck('scheme tab',pg.locator('[data-pp-cat=scheme]').count()==1)
    ck('no block tab on OL',pg.locator('[data-pp-cat=block]').count()==0)
    pg.click('[data-pp-cat=scheme]');pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/op/sb_popup.png')
    pg.click('[data-pp-schflip="0"]');pg.wait_for_timeout(400)
    pg.screenshot(path='/tmp/op/sb_flip.png')
    pg.click('[data-pp-sclear]');pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/op/sb_clear.png')
    ck('cleared',pg.locator('[data-pp-sclear]').count()==0)
    print('FAILED:',fails or 'none');print(errs);b.close()
