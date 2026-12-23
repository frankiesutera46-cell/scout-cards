"""Shifts: where he was, the path, where he is. python3 tools/test_shift.py x [port] [shot]   (needs /tmp/tdist with the _ev hook)"""
import os,sys
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0].replace("SITE='/tmp/pdist'","SITE='/tmp/tdist'"))
bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1500,'height':950},service_workers='block',accept_downloads=True);pg=ctx.new_page();er=[];pg.on('pageerror',lambda e:er.append(str(e)));pg.on('dialog',lambda d:d.accept())
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS));pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA));pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    E=lambda s:pg.evaluate("s=>JBF._ev(s)",s)
    shot=lambda n:pg.locator('#fSvg').screenshot(path=f'{sys.argv[3]}{n}.png') if len(sys.argv)>3 else None
    S=lambda x,y:pg.evaluate("([x,y])=>{const s=document.querySelector('#fSvg'),p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [p.x,p.y]}",[x,y])
    at=lambda k:E("(function(){var q=getCurOffPlayers(cards[activeIdx]).%s;return [q.x,q.y]})()"%k)
    G=lambda k:pg.evaluate("k=>{const e=document.querySelector('#fSvg [data-ghost='+k+']');if(!e)return null;const b=e.getBBox();return [b.x+b.width/2,b.y+b.height/2]}",k)
    def drag(a,b,steps=8):
        a=S(*a);b=S(*b);pg.mouse.move(*a);pg.mouse.down();pg.mouse.move((a[0]+b[0])/2,(a[1]+b[1])/2,steps=steps);pg.mouse.move(*b,steps=steps);pg.mouse.up();pg.wait_for_timeout(250)
    near=lambda a,b,t=1.5:a and b and abs(a[0]-b[0])<t and abs(a[1]-b[1])<t
    ks=E("Object.keys(getCurOffPlayers(cards[activeIdx])).filter(function(k){var q=getCurOffPlayers(cards[activeIdx])[k];return q.side==='wr'||q.side==='te'||q.side==='rb'})");k='H' if 'H' in ks else ks[0];dp='o_'+k
    E("(function(){var c=cards[activeIdx];c.asgn['%s']='custom';var q=getCurOffPlayers(c)['%s'];c.routePts['%s']=[{x:q.x,y:q.y},{x:q.x,y:q.y-60}];render();return 1})()"%(k,k,k))
    p0=at(k);pg.mouse.click(*S(*p0));pg.wait_for_timeout(250);pg.click('#ppCard [data-pp-cat=shift]') if pg.query_selector('#ppCard [data-pp-cat=shift]') else pg.get_by_text('Shift',exact=True).first.click()
    pg.click('[data-pp-shift=on]');pg.wait_for_timeout(200);ok('the menu says what to do next','Now drag him' in pg.inner_text('#ppCard'));shot('a_on')
    p1=[p0[0]-90 if p0[0]>250 else p0[0]+90,p0[1]+45];drag(p0,p1);n=at(k)
    ok('he moves',not near(n,p0,30),[p0,n]);ok('the dotted circle stays where he was',near(G(dp),p0),[G(dp),p0]);shot('b_moved')
    ok('dotted path drawn',pg.locator('#fSvg .jb-shift').count()==1);r=E("cards[activeIdx].routePts['%s'][0]"%k);ok('his route came along',near([r['x'],r['y']],n),[r,n])
    m=pg.evaluate("(()=>{const b=document.querySelector('#fSvg [data-shmid]').getBBox();return [b.x+b.width/2,b.y+b.height/2]})()");drag(m,[m[0],m[1]+38]);ok('pulling the small dot bends it',E("cards[activeIdx].shift['%s'].v.length"%dp)==1 and pg.locator('#fSvg [data-shpt]').count()==1);shot('c_bent')
    g=G(dp);drag(g,[g[0]+20,g[1]+25]);ok('the circle drags',near(G(dp),[g[0]+20,g[1]+25],3),[g,G(dp)]);ok('and he stays put',near(at(k),n))
    # flip, hash, other view, condensed, tall
    R=lambda:[G(dp)[0]-at(k)[0],G(dp)[1]-at(k)[1]];d0=R()
    pg.click('#bFlip');pg.wait_for_timeout(200);d=R();ok('Flip mirrors it',near(d,[-d0[0],d0[1]]),[d0,d]);pg.click('#bFlip');pg.wait_for_timeout(200)
    h=E("cards[activeIdx].hash");E("(function(){var c=cards[activeIdx];pushUndo();var a=getHashX;return 1})()") if E("typeof getHashX==='function'") else None
    b4=at(k)
    for sel in ['[data-tbhash=L]','[data-hash=L]']:
        if pg.query_selector(sel) and pg.locator(sel).first.is_visible(): pg.locator(sel).first.click();break
    pg.wait_for_timeout(200);ok('the hash moves both',abs(at(k)[0]-b4[0])>5 and near(R(),d0,2.5),[b4,at(k),d0,R()])
    E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()");pg.wait_for_timeout(200);d=R();ok('the other view turns it over',near(d,[d0[0],-d0[1]],2.5),[d0,d]);shot('d_view');E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()")
    sv=E("buildFullSVG(cards[activeIdx])");ok('it prints',sv.count('jb-shift')==1 and 'data-shmid' not in sv and 'data-shpt' not in sv)
    E("(function(){var c=JSON.parse(JSON.stringify(cards[activeIdx]));JBTEST=c;return 1})()") if False else None
    q=at(k);pg.mouse.click(*S(*q));pg.wait_for_timeout(250);b=None if pg.query_selector('[data-pp-shift]') else pg.query_selector('#ppCard [data-pp-cat=shift]') or pg.get_by_text('Shift',exact=True).first;b and b.click();pg.wait_for_timeout(150)
    if pg.query_selector('[data-pp-shift=straight]'): pg.click('[data-pp-shift=straight]');pg.wait_for_timeout(150)
    ok('Straighten takes the bend out',not E("cards[activeIdx].shift['%s'].v"%dp))
    E("(function(){cards[activeIdx].shift['%s'].v=[[40,40]];render();return 1})()"%dp);pg.wait_for_timeout(600);z=pg.locator('#fSvg [data-shpt]').bounding_box();pg.mouse.dblclick(z['x']+5,z['y']+5);pg.wait_for_timeout(250);ok('double-tap a bend takes it out',not E("cards[activeIdx].shift['%s'].v"%dp))
    pg.evaluate("document.getElementById('btnGSlides').click()");pg.wait_for_timeout(200)
    from pptx import Presentation
    with pg.expect_download(timeout=60000) as D: pg.click('#jbGsOv [data-a=one]')
    D.value.save_as('/tmp/shift.pptx');s=[x for x in Presentation('/tmp/shift.pptx').slides[0].shapes if x.name.startswith('Before shift')];ok('one dotted circle with his letter in slides',len(s)==1 and s[0].text_frame.text.strip()!='',[(x.name,x.has_text_frame and x.text_frame.text) for x in Presentation('/tmp/shift.pptx').slides[0].shapes][:40])
    pg.keyboard.press('Escape');pg.wait_for_timeout(200);E("(function(){document.querySelectorAll('#jbGsOv').forEach(function(e){e.remove()});return 1})()")
    pg.mouse.click(*S(*at(k)));pg.wait_for_timeout(250);b=None if pg.query_selector('[data-pp-shift]') else pg.query_selector('#ppCard [data-pp-cat=shift]') or pg.get_by_text('Shift',exact=True).first;b and b.click();pg.wait_for_timeout(150);pg.click('[data-pp-shift=""]');pg.wait_for_timeout(200);ok('Remove takes it all off',G(dp) is None and pg.locator('#fSvg .jb-shift').count()==0)
    pg.keyboard.press('Control+z');pg.wait_for_timeout(200);ok('Undo brings it back',G(dp) is not None)
    # a defender
    kd=E("Object.keys(getCurDefPlayers(cards[activeIdx]))[5]");E("(function(){var c=cards[activeIdx];c.shift['d_%s']={s:[70,-30],v:[[20,-30]]};render();return 1})()"%kd);ok('defenders too',G('d_'+kd) is not None and pg.locator('#fSvg .jb-shift').count()==2);shot('e_def')
    ok('no errors',not er,er);b=None
sys.exit(1 if bad else 0)
