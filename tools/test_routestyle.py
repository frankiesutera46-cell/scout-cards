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
    pg.click('#btnBuildMenu');pg.click('#btnRouteEditor');pg.wait_for_timeout(500)
    def scr(x,y): return pg.evaluate("([x,y])=>{const s=document.getElementById('reSvg');const p=s.createSVGPoint();p.x=(x+15)*22;p.y=(26-y)*22;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y]}",[x,y])
    def tap(x,y): p=scr(x,y);pg.mouse.click(p[0]+3,p[1]-2);pg.wait_for_timeout(150)
    tap(0,4);tap(0,10);tap(5,14)
    pg.click('[data-re-whole="dashed"]');pg.wait_for_timeout(200)
    aa=scr(0,0);bb2=scr(0,4);pg.mouse.click((aa[0]+bb2[0])/2,(aa[1]+bb2[1])/2+8);pg.wait_for_timeout(200)
    pg.click('[data-re-leg="zig"]');pg.wait_for_timeout(200)
    pg.click('[data-re-width="thick"]');pg.wait_for_timeout(200)
    pg.fill('#reName','Motion Post');pg.screenshot(path='/tmp/op/re3.png')
    pg.click('#reSave');pg.wait_for_timeout(300);pg.click('#reClose')
    el=pg.query_selector('[data-dp="o_Z"]');bb=el.bounding_box();pg.mouse.click(bb['x']+bb['width']/2,bb['y']+bb['height']/2);pg.wait_for_timeout(400)
    if not pg.query_selector('[data-pp-saved]'): pg.click('[data-pp-cat="route"]');pg.wait_for_timeout(300)
    pg.click('[data-pp-saved="0"]');pg.wait_for_timeout(500)
    c=pg.evaluate("window.JBF.card()");print(c['routeSegStyle'].get('Z'),c['routeStyle'].get('Z'))
    pg.keyboard.press('Escape');pg.mouse.click(5,300);pg.wait_for_timeout(300);pg.screenshot(path='/tmp/op/re4.png')
    print(errs);b.close()
