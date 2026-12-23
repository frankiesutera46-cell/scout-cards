"""Option routes pulled from the player's own line. python3 tools/test_option.py x [port] [shot]   (needs /tmp/tdist with the _ev hook)"""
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
    def drag(a,b,steps=8):
        a=S(*a);b=S(*b);pg.mouse.move(*a);pg.mouse.down();pg.mouse.move((a[0]+b[0])/2,(a[1]+b[1])/2,steps=steps);pg.mouse.move(*b,steps=steps);pg.mouse.up();pg.wait_for_timeout(250)
    near=lambda a,b,t=1.5:a and b and abs(a[0]-b[0])<t and abs(a[1]-b[1])<t
    P=lambda sel,i=0:pg.evaluate("([s,i])=>{const e=document.querySelectorAll('#fSvg '+s)[i];if(!e)return null;const r=e.getBoundingClientRect(),q=new DOMPoint(r.x+r.width/2,r.y+r.height/2).matrixTransform(document.querySelector('#fSvg').getScreenCTM().inverse());return [q.x,q.y]}",[sel,i])
    O=lambda:E("jbOpts(cards[activeIdx],'X')")
    L=lambda:pg.locator('#fSvg [data-optline]').count()
    A=lambda:pg.evaluate("document.querySelectorAll('#fSvg polygon').length")
    E("(function(){var c=cards[activeIdx];['asgn','routePts','routeStyle','routeSegStyle','routeCurves'].forEach(function(f){c[f]={}});c.textBoxes=[];c.lines=[];render();return 1})()")
    x=at('X');pg.mouse.click(*S(*x));pg.wait_for_timeout(250);g=P('[data-routebuild]');drag(g,[x[0],x[1]-170])
    br=E("cards[activeIdx].routePts.X[1]");br=[br['x'],br['y']];ok('the Option tab shows at the break',P('[data-optbuild]') is not None);n0=A();shot('a_tab')
    drag(P('[data-optbuild]'),[br[0]+3,br[1]-110]);ok('one pull, one dashed option',L()==1 and O()[0]['st']=='dashed',O());ok('nearly straight lands straight',abs(O()[0]['p'][0][0])<.5,O());ok('the arrow moved to the option',A()==n0,[n0,A()])
    drag(P('[data-optbuild]'),[br[0]+85,br[1]-70]);drag(P('[data-optbuild]'),[br[0]+32,br[1]+34]);ok('three ways to go',L()==3);shot('b_three')
    ok('one arrow each, none on the stem',A()==n0+2,[n0,A()])
    d=O()[2]['p'][0];pg.mouse.click(*S(br[0]+d[0]*.55,br[1]+d[1]*.55*(-1 if E("jbShiftY()")<0 else 1)));pg.wait_for_timeout(250);ok('tapping one opens its own menu',pg.query_selector('[data-pp-opt=solid]') is not None);shot('c_menu')
    pg.click('[data-pp-opt=solid]');pg.wait_for_timeout(150);ok('and makes it solid',O()[2]['st']=='solid')
    ob=P('[data-optbuild]');drag(ob,[ob[0]+40,ob[1]]);ok('its green dot adds a leg',len(O()[2]['p'])==2,O());pg.keyboard.press('Control+z');pg.wait_for_timeout(200);ok('undo',len(O()[2]['p'])==1)
    pg.mouse.click(*S(*at('X')));pg.wait_for_timeout(250);b4=O();w=P('[data-optpt]',1);drag(w,[w[0]+20,w[1]-5]);ok('an end drags',abs(O()[1]['p'][0][0]-b4[1]['p'][0][0]-20)<3,[b4,O()]);
    w=P('[data-wp=X_1]');drag(w,[w[0],w[1]+30]);ok('they follow the break',O()[0]==b4[0] and L()==3)
    p0=at('X');drag(p0,[p0[0]+30,p0[1]]);ok('and the player',O()[0]==b4[0] and abs(at('X')[0]-p0[0]-30)<4)
    c=P('[data-optcv]',1);drag(c,[c[0]+18,c[1]+22]);ok('the grey dot curves it',bool(O()[1].get('cv')) and not O()[0].get('cv'),O());shot('g_curve')
    ok('the menu can straighten it',pg.query_selector('[data-pp-opt=straight]') is not None);pg.click('[data-pp-opt=straight]');pg.wait_for_timeout(150);ok('and does',not O()[1].get('cv'));pg.keyboard.press('Control+z');pg.wait_for_timeout(150);ok('undo brings the curve back',bool(O()[1].get('cv')))
    pg.mouse.click(*S(*at('X')));pg.wait_for_timeout(600);c=P('[data-optcv]',1);pg.mouse.dblclick(*S(*c));pg.wait_for_timeout(250);ok('double-tap straightens',not O()[1].get('cv'));pg.keyboard.press('Control+z');pg.wait_for_timeout(200)
    pg.keyboard.press('Escape');E("(function(){selPlayer=null;render();return 1})()");pg.wait_for_timeout(200);shot('d_clean')
    q=lambda:pg.evaluate("[].map.call(document.querySelectorAll('#fSvg [data-optline]'),e=>{const L=e.getTotalLength(),a=e.getPointAtLength(0),b=e.getPointAtLength(L),m=e.getPointAtLength(L/2);return [b.x-a.x,b.y-a.y,m.x-a.x,m.y-a.y]})")
    v0=q();pg.click('#bFlip');pg.wait_for_timeout(200);v1=q();ok('Flip mirrors them',all(abs(a[0]+b[0])<1 and abs(a[1]-b[1])<1 and abs(a[2]+b[2])<1 and abs(a[3]-b[3])<1 for a,b in zip(v0,v1)),[v0,v1]);pg.click('#bFlip');pg.wait_for_timeout(150)
    E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()");v1=q();ok('they show in the other view, turned over',len(v1)==3 and all(abs(a[0]-b[0])<1 and abs(a[1]+b[1])<1 and abs(a[2]-b[2])<1 and abs(a[3]+b[3])<1 for a,b in zip(v0,v1)),[v0,v1]);shot('e_view');E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()")
    cc=E("JSON.stringify(jbConceptFromCard(cards[activeIdx],'Opt').roles)");ok('saved with a concept',cc.count('"st":')==3)
    E("(function(){var c=cards[activeIdx],k=jbConceptFromCard(c,'Opt');c.routeStyle={};c.routePts={};c.asgn={};jbApplyConcept(c,k,true);render();return 1})()");v1=q();ok('and comes back the same',len(v1)==3 and all(abs(a[0]-b[0])<1.5 and abs(a[1]-b[1])<1.5 and abs(a[2]-b[2])<1.5 and abs(a[3]-b[3])<1.5 for a,b in zip(v0,v1)),[v0,v1])
    n=E("cards.length");pg.get_by_text('Flipped copy').first.click();pg.wait_for_timeout(400);v1=q();ok('Flipped copy keeps them',E("cards.length")==n+1 and len(v1)==3 and all(abs(a[0]+b[0])<1 and abs(a[2]+b[2])<1 for a,b in zip(v0,v1)),[v0,v1])
    ok('it prints',E("buildFullSVG(cards[activeIdx])").count('data-optline')==3 and 'data-optbuild' not in E("buildFullSVG(cards[activeIdx])"))
    pg.evaluate("document.getElementById('btnGSlides').click()");pg.wait_for_timeout(200)
    with pg.expect_download(timeout=60000) as D: pg.click('#jbGsOv [data-a=one]')
    D.value.save_as('/tmp/opt.pptx');from pptx import Presentation
    nm=[s.name for s in Presentation('/tmp/opt.pptx').slides[0].shapes];ok('arrows in the slides',sum(m.startswith('Arrowhead') or m.startswith('Shape') for m in nm)>=3,nm)
    pg.reload();pg.wait_for_timeout(900)
    # an earlier break, and removing
    E("(function(){var c=cards[activeIdx],p=getCurOffPlayers(c).X;['asgn','routePts','routeStyle'].forEach(function(f){c[f]=c[f]||{}});c.asgn.X='custom';c.routeStyle.X={style:'solid',width:'med',end:'arrow',opt:[{at:2,p:[[0,-50]],st:'dashed'}]};c.routePts.X=[{x:p.x,y:p.y},{x:p.x,y:p.y-90},{x:p.x+60,y:p.y-150}];selSide='off';selPlayer='X';render();return 1})()");pg.wait_for_timeout(200)
    pg.mouse.click(*S(*P('[data-wp=X_1]')));pg.wait_for_timeout(250);ok('tapping an earlier break moves the tab there',(pg.get_attribute('#fSvg [data-optbuild]','data-optbuild') or '').split(',')[1:]==['1','-1'],pg.get_attribute('#fSvg [data-optbuild]','data-optbuild'));shot('f_early')
    pg.mouse.dblclick(*S(*P('[data-optpt]')));pg.wait_for_timeout(250);ok('double-tap its end takes it off',len(O())==0,O());ok('and the route gets its arrow back',A()>0)
    pg.wait_for_timeout(500);pg.mouse.dblclick(*S(*P('[data-wp=X_1]')));pg.wait_for_timeout(250);ok('double-tap a break takes just that one out',E("cards[activeIdx].routePts.X.length")==2,E("cards[activeIdx].routePts.X.length"))
    ok('no errors',not er,er)
sys.exit(1 if bad else 0)
