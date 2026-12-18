# Capture the on-screen field markup through a fixed set of edits, to compare two builds. usage: dump_screen.py <dist> <port> <out.json>
import sys,json
DUMPTO=sys.argv[3]
src=open("/home/claude/tools/test_labels.py").read().split("\nwith sync_playwright() as p:")[0]
exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1280,'height':800},device_scale_factor=1,service_workers='block')
    ctx.add_init_script("(function(){var s=12345;Math.random=function(){s=(s*1103515245+12345)%2147483648;return s/2147483648};var t=1700000000000;Date.now=function(){return t+=7}})();try{localStorage.setItem('v2libCollapsed','1')}catch(e){}")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS))
    pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/cdnjs.cloudflare.com/**',lambda r:r.fulfill(status=200,body=''))
    pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(1000)
    out={}
    def snap(name):
        pg.wait_for_timeout(250)
        out[name]=pg.evaluate("(()=>{var s=document.getElementById('fSvg');return s?s.innerHTML:''})()")
        out[name+'#card']=pg.evaluate("JSON.stringify(JBF.card())")
    def at(dp):
        return pg.evaluate("""(dp)=>{var best=null;[].forEach.call(document.querySelectorAll('#fSvg [data-dp="'+dp+'"]'),e=>{var r=e.getBoundingClientRect();if(!best||r.width>best.w)best={x:r.left+r.width/2,y:r.top+r.height/2,w:r.width}});return best}""",dp)
    def drag(x,y,dx,dy,steps=6):
        pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+dx,y+dy,steps=steps);pg.mouse.up()
    snap('open')
    a=at('o_RT');drag(a['x'],a['y'],40,-30);snap('drag RT')
    a=at('o_X');drag(a['x'],a['y'],-15,25);snap('drag X')
    a=at('d_M') or at('d_W');drag(a['x'],a['y'],25,10);snap('drag LB')
    a=at('o_H');pg.mouse.click(a['x'],a['y']);snap('select H')
    wp=pg.evaluate("(()=>{var e=document.querySelector('#fSvg [data-wp]');if(!e)return null;var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    if wp: drag(wp[0],wp[1],20,-18);snap('drag waypoint')
    pg.keyboard.press('Escape');snap('escape')
    bb=pg.query_selector('#fSvg').bounding_box();F=lambda fx,fy:(bb['x']+bb['width']*fx,bb['y']+bb['height']*fy)
    pg.click('#tbText');pg.mouse.click(*F(.3,.3));pg.wait_for_timeout(300);pg.keyboard.type('Read');pg.keyboard.press('Escape');pg.wait_for_timeout(200);pg.mouse.click(*F(.9,.9));snap('text')
    pg.click('#tbText') if pg.evaluate("document.getElementById('tbText').classList.contains('on')") else None
    t=pg.evaluate("(()=>{var e=document.querySelector('#fSvg [data-tb]');if(!e)return null;var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    if t: pg.mouse.click(t[0],t[1]);pg.wait_for_timeout(200);drag(t[0],t[1],50,30);snap('drag text')
    pg.keyboard.press('Escape')
    PEN='#tbPen'
    if pg.query_selector(PEN):
        pg.click(PEN);x,y=F(.25,.45);pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x+60,y-40,steps=8);pg.mouse.move(x+120,y-30,steps=8);pg.mouse.up();snap('pen')
        if pg.query_selector(PEN): pg.click(PEN)
    pg.keyboard.press('Escape')
    for sel in ('#tbViewOff','#tbViewDef'):
        if pg.query_selector(sel): pg.click(sel);snap('view '+sel)
    pg.keyboard.press('Control+z');snap('undo')
    out['errors']=errs;out['ids']=pg.evaluate("[].map.call(document.querySelectorAll('.tb-btn,[id^=tb]'),e=>e.id).filter(Boolean)")
    json.dump(out,open(sys.argv[3],'w'));print(len(out),'snapshots',sorted(k for k in out if '#' not in k),errs)
    b.close()
srv.shutdown()
