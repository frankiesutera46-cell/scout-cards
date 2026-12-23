"""Text in a colored box. python3 tools/test_tbox.py x [port] [shot prefix]"""
import os,sys
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0])
bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1500,'height':950},service_workers='block',accept_downloads=True);pg=ctx.new_page();er=[];pg.on('pageerror',lambda e:er.append(str(e)));pg.on('console',lambda m:er.append(m.text) if 'Render crashed' in m.text else None)
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS));pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA));pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    J=pg.evaluate;shot=lambda n:pg.locator('#fSvg').screenshot(path=f'{sys.argv[3]}{n}.png') if len(sys.argv)>3 else None
    S=lambda x,y:J("([x,y])=>{const s=document.querySelector('#fSvg'),p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [p.x,p.y]}",[x,y])
    box=lambda:J("(()=>{const e=document.querySelector('#fSvg .tb-box');if(!e)return null;const t=e.nextElementSibling.getBBox(),r=e.getBBox(),g=n=>e.getAttribute(n);return {fill:g('fill'),line:g('stroke'),txt:e.nextElementSibling.getAttribute('fill'),r:[r.x,r.y,r.width,r.height],t:[t.x,t.y,t.width,t.height],n:e.nextElementSibling.querySelectorAll('tspan').length}})()")
    pg.click('#tbText');pg.click('[data-tbnew="#4a90e2"]');pg.mouse.click(*S(380,150));pg.wait_for_selector('.inline-edit-multi')
    ok('typing on the color it will have',J("getComputedStyle(document.querySelector('.inline-edit-multi')).backgroundColor")=='rgb(74, 144, 226)' and J("getComputedStyle(document.querySelector('.inline-edit-multi')).color")=='rgb(255, 255, 255)')
    pg.keyboard.type('IF PRESS');pg.keyboard.press('Enter');pg.keyboard.type('VERT STEM');pg.keyboard.press('Enter');pg.keyboard.type('THEN OUT');pg.keyboard.press('Control+Enter');pg.wait_for_timeout(300)
    x=box();ok('blue box, black border, white words, three lines',x and x['fill']=='#4a90e2' and x['line']=='#111111' and x['txt']=='#ffffff' and x['n']==3,x)
    r,t=x['r'],x['t'];ok('it fits the words, centered',4<t[0]-r[0]<12 and abs((t[0]+t[2]/2)-(r[0]+r[2]/2))<1 and t[1]>r[1] and t[1]+t[3]<r[1]+r[3],[r,t]);shot('new')
    a=S(r[0]+5,r[1]+5);pg.mouse.move(*a);pg.mouse.down();pg.mouse.move(a[0]+60,a[1]+30,steps=6);m=J("(()=>{const a=document.querySelector('#fSvg .tb-box').getBoundingClientRect(),b=document.querySelector('#fSvg .tb-box').nextElementSibling.getBoundingClientRect();return [a.x+a.width/2-b.x-b.width/2,b.y-a.y]})()");pg.mouse.up();pg.wait_for_timeout(200)
    ok('the words ride along while it drags',abs(m[0])<1.5 and m[1]>0,m);y=box();ok('and it lands there',y['r'][0]>r[0]+20 and abs(y['r'][2]-r[2])<.5,[r,y['r']])
    q=J("(()=>{const a=document.querySelector('#ppCard').getBoundingClientRect(),b=document.querySelector('#fSvg .tb-box').getBoundingClientRect();return [a.right>b.left&&b.right>a.left&&a.bottom>b.top&&b.bottom>a.top,a.width,a.height]})()");ok('the menu stays off the box',not q[0],q)
    ok('the menu has the box colors',pg.query_selector('#tbRtBar [data-tbrt=bx][data-c="#facc15"]') is not None);shot('menu')
    pg.click('#tbRtBar [data-tbrt=bx][data-c="#facc15"]');pg.wait_for_timeout(150);z=box();ok('yellow turns the words dark',z['fill']=='#facc15' and z['txt']=='#222',z)
    pg.click('#tbRtBar [data-tbrt=c][data-c="#cc0000"]');pg.wait_for_timeout(100);pg.click('#tbRtBar [data-tbrt=bx][data-c="#ffffff"]');pg.wait_for_timeout(100);ok('a color he picks for the words stays',box()['txt']=='#cc0000',box())
    pg.click('#tbRtBar [data-tbrt="s+"]');pg.wait_for_timeout(100);ok('bigger words, bigger box',box()['r'][2]>z['r'][2]+3)
    y0=J("document.querySelector('#fSvg .tb-box').nextElementSibling.getBBox().y");pg.click('#tbRtBar [data-tbrt=bx][data-c=""]');pg.wait_for_timeout(100);ok('None takes the box off and the words stay put',box() is None and abs(J("document.querySelector('#fSvg [data-tb]').nextElementSibling.getBBox().y")-y0)<.6)
    pg.click('#tbRtBar [data-tbrt=bx][data-c="#4a90e2"]');pg.wait_for_timeout(100)
    J("document.getElementById('btnGSlides').click()");pg.wait_for_timeout(200)
    from pptx import Presentation
    with pg.expect_download(timeout=60000) as d: pg.click('#jbGsOv [data-a=one]')
    d.value.save_as('/tmp/tbx.pptx');s=[q for q in Presentation('/tmp/tbx.pptx').slides[0].shapes if q.name.startswith('Text box')];ok('one real text box in the slides, lines kept',len(s)==1 and s[0].text_frame.text.replace('\x0b','\n')=='IF PRESS\nVERT STEM\nTHEN OUT',[q.text_frame.text for q in s])
    nm=[q.name for q in Presentation('/tmp/tbx.pptx').slides[0].shapes];ok('the purple handles stay out of the slides',pg.query_selector('#tbRtBar') is not None and not __import__('zipfile').ZipFile('/tmp/tbx.pptx').read('ppt/slides/slide1.xml').upper().count(b'8B5CF6"/></A:SOLIDFILL><A:PRSTDASH'),nm)
    ok('no errors',not er,er);b.close()
sys.exit(1 if bad else 0)
