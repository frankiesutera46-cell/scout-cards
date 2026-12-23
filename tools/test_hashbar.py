"""Hash under View and in the toolbar. python3 tools/test_hashbar.py x [port] [shot prefix]"""
import os,sys
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0])
bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=b.new_page(viewport={'width':1440,'height':900});errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS));pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    J=pg.evaluate;shot=lambda n:pg.screenshot(path=f'{sys.argv[3]}{n}.png') if len(sys.argv)>3 else None
    if pg.get_attribute('[data-spsec=view]','aria-expanded')!='true': pg.click('[data-spsec=view]')
    ok('hash is under View, not Details',pg.locator('[data-sec=view] [data-sphash]').count()==3 and pg.locator('[data-sec=details] [data-sphash]').count()==0)
    cx=lambda:J("(()=>{const r=document.querySelector('#fSvg [data-dp=o_C]').getBoundingClientRect(),f=document.querySelector('#fSvg').getBoundingClientRect();return (r.left+r.width/2-f.left)/f.width})()")
    on=lambda:J("[[].map.call(document.querySelectorAll('[data-tbhash].on'),e=>e.textContent).join(),[].map.call(document.querySelectorAll('[data-sphash].on'),e=>e.textContent).join()]")
    pos={}
    for h in 'LMR': pg.click(f'[data-tbhash={h}]');pg.wait_for_timeout(150);pos[h]=cx();ok('toolbar '+h+' moves the ball and both controls agree',on()==[h,h],on())
    ok('left, middle, right',pos['L']<pos['M']<pos['R'],pos);shot('wide')
    pg.click('[data-sphash=M]');pg.wait_for_timeout(150);ok('the panel moves the toolbar too',on()==['M','M'],on())
    for w in (1440,1280,1180,1024,900,820,768):
        pg.set_viewport_size({'width':w,'height':900});J("window.dispatchEvent(new Event('resize'))");pg.wait_for_timeout(250)
        z=J("(()=>{const v=s=>{const e=document.querySelector(s);return !!e&&e.offsetWidth>0},a=document.querySelector('.fc-tc').getBoundingClientRect(),b=document.querySelector('.fc-tr').getBoundingClientRect(),l=document.querySelector('.fc-tl'),t=l?l.getBoundingClientRect():null,hit=(p,q)=>p&&q&&p.right>q.left+1&&q.right>p.left+1&&p.bottom>q.top+1&&q.bottom>p.top+1;return [v('[data-tbhash]'),v('#tbFlip'),v('#tbViewDef'),hit(a,b)||hit(t,b)]})()")
        ok(f'nothing overlaps at {w}',not z[3],z);print('   hash, flip, O/D showing:',z[:3])
        if w in (1024,820): shot(str(w))
    ok('no errors',not errs,errs);b.close()
sys.exit(1 if bad else 0)
