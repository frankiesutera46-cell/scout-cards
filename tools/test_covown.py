"""My coverages keep the defenders' own lines. python3 tools/test_covown.py x [port] [shot]   (needs /tmp/tdist with the _ev hook)"""
import os,sys
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0].replace("SITE='/tmp/pdist'","SITE='/tmp/tdist'"))
bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1500,'height':950},service_workers='block');pg=ctx.new_page();er=[];pg.on('pageerror',lambda e:er.append(str(e)));pg.on('dialog',lambda d:d.accept())
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS));pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA));pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    E=lambda s:pg.evaluate("s=>JBF._ev(s)",s)
    if pg.get_attribute('[data-spsec=cov]','aria-expanded')!='true': pg.click('[data-spsec=cov]')
    E("""(function(){var c=cards[activeIdx],P=getCurDefPlayers(c);c.lines=[];['routeStyle','routeCurves','routePts','routeSegStyle'].forEach(function(f){c[f]=c[f]||{}});
     function put(k,x,y,m,st){var q=P[k];c.asgn[k]='custom';c.routePts[k]=[{x:q.x,y:q.y},{x:x,y:y}];c.routeStyle[k]=st;if(m)c.routeCurves[k]={0:routeSegDecompose(c.routePts[k][0],c.routePts[k][1],m[0],m[1])}}
     put('BS',190,110,[212,205],{style:'solid',width:'med',end:'bubble',bub:{s:'oval',w:92,h:34}});put('M',480,240,null,{style:'dashed',width:'med',end:'arrow'});render();return 1})()""")
    pic=lambda:pg.evaluate("[].map.call(document.querySelectorAll('#fSvg [data-route=BS],#fSvg [data-route=M],#fSvg .jb-zone-bub'),e=>e.getAttribute('d')||['cx','cy','rx','ry'].map(a=>e.getAttribute(a)).join())")
    a=pic();pg.click('[data-sec=cov] [data-spsave]') if pg.query_selector('[data-sec=cov] [data-spsave]') else None
    pg.fill('#covName','Quarters');pg.click('#btnSaveCov');pg.wait_for_timeout(300)
    ok('saves with only his own lines on the card',E("customCoverages.length&&customCoverages[customCoverages.length-1].own.length")==2,E("JSON.stringify(customCoverages)"))
    E("(function(){var c=cards[activeIdx];['BS','M'].forEach(function(k){JB_OWNLINE.forEach(function(f){if(c[f])delete c[f][k]})});render();return 1})()");ok('off the card',len(pic())==0)
    pg.locator('[data-spcov="0"]').click();pg.wait_for_timeout(250);ok('one tap puts them back exactly',pic()==a,[a,pic()])
    pg.locator('#fSvg').screenshot(path=sys.argv[3]+'cov.png') if len(sys.argv)>3 else None
    ok('the panel shows it is on',pg.query_selector('[data-spcov="0"].on') is not None and pg.query_selector('[data-spcov=clear]') is not None)
    pg.locator('[data-spcov="0"]').click();pg.wait_for_timeout(150);ok('tapping it twice does not double it',pic()==a)
    pg.click('[data-spcov=clear]');pg.wait_for_timeout(150);ok('Clear coverage takes them off',len(pic())==0 and not E("cards[activeIdx].asgn.BS"))
    pg.keyboard.press('Control+z');pg.wait_for_timeout(200);ok('Undo brings them back',pic()==a);pg.click('[data-spcov=clear]')
    E("(function(){var c=cards[activeIdx];c.asgn.W='custom';var q=getCurDefPlayers(c).W;c.routePts.W=[{x:q.x,y:q.y},{x:300,y:380}];render();return 1})()")
    pg.locator('[data-spcov="0"]').click();pg.click('[data-spcov=clear]');pg.wait_for_timeout(150);ok('a line he drew himself is left alone',E("cards[activeIdx].asgn.W")=='custom')
    R="(()=>{const s=document.querySelector('#fSvg'),e=s.querySelector('[data-route=BS]'),L=e.getTotalLength(),m=e.getPointAtLength(L/2),b=s.querySelector('.jb-zone-bub').getBBox();return [m.x,m.y,b.x+b.width/2,b.y+b.height/2]})()"
    pg.locator('[data-spcov="0"]').click();pg.wait_for_timeout(150);r0=pg.evaluate(R);pg.click('[data-spcov=clear]');pg.click('#bFlip');pg.wait_for_timeout(200);pg.locator('[data-spcov="0"]').click();pg.wait_for_timeout(200);r1=pg.evaluate(R)
    ok('to a left formation it mirrors, bend and all',abs(r0[2]+r1[2]-720)<2 and abs(r0[0]+r1[0]-720)<14 and abs(r0[1]-r1[1])<5,[r0,r1]);pg.click('[data-spcov=clear]');pg.click('#bFlip');pg.wait_for_timeout(200)
    pg.click('#btnViewOff');pg.wait_for_timeout(200);pg.locator('[data-spcov="0"]').click();pg.wait_for_timeout(250)
    G=pg.evaluate("""(()=>{const s=document.querySelector('#fSvg'),e=s.querySelector('[data-route=BS]'),p=s.querySelector('[data-dp=d_BS]').getBBox(),o=s.querySelector('[data-dp=o_C]').getBBox(),b=s.querySelector('.jb-zone-bub').getBBox(),L=e.getTotalLength(),m=e.getPointAtLength(L/2),a=e.getPointAtLength(0),z=e.getPointAtLength(L);
      const chordY=(a.y+z.y)/2;return {away:Math.sign(b.y+b.height/2-(p.y+p.height/2)),off:Math.sign(o.y-p.y),bend:Math.sign(m.y-chordY)}})()""")
    ok('Defense view: the area is still deep and the bend still sags toward the ball',G['away']==-G['off'] and G['bend']==G['off'],G)
    pg.locator('#fSvg').screenshot(path=sys.argv[3]+'covdef.png') if len(sys.argv)>3 else None
    ok('no errors',not er,er);b.close()
sys.exit(1 if bad else 0)
