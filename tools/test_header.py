"""Header: formation and down & distance can be left off. python3 tools/test_header.py x [port] [shot]   (needs /tmp/tdist with the _ev hook)"""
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
    T=lambda s='buildFullSVG(cards[activeIdx])':[x for x in E("(function(){var d=document.createElement('div');d.innerHTML="+s+";return [].map.call(d.querySelectorAll('text'),function(t){return t.textContent})})()")]
    H=lambda s='buildFullSVG(cards[activeIdx])':' / '.join(x for x in T(s) if 'Dagger' in x or '3rd' in x or 'Trips' in x)
    ok('starts with everything',H()=='Trips Rt \u00b7 Middle | Dagger / 3rd & 7 \u00b7 Pass',H())
    ok('the names fit',E("[].every.call(document.querySelectorAll('[data-sphdrp]'),function(b){return b.scrollWidth<=b.clientWidth})"))
    pg.click('[data-sphdrp=form]');pg.wait_for_timeout(150);ok('formation off',H()=='Dagger / 3rd & 7 \u00b7 Pass',H())
    pg.click('[data-sphdrp=dd]');pg.wait_for_timeout(150);ok('play name only',H()=='Dagger',H());pg.mouse.move(700,500);pg.wait_for_timeout(200);pg.locator('.setup-panel').screenshot(path=sys.argv[3]+'panel.png') if len(sys.argv)>3 else None;pg.locator('#fSvg').screenshot(path=sys.argv[3]+'card.png') if len(sys.argv)>3 else None
    ok('every card in the file',E("cards.every(function(c){return c.hdrNoForm&&c.hdrNoDd})"))
    ok('same on the slide and print picture','Trips' not in E("buildFullSVG(cards[1])"))
    b0=pg.locator('#fSvg [data-dp=t_play]').bounding_box();pg.mouse.click(b0['x']+20,b0['y']+6);pg.wait_for_timeout(250);v=pg.evaluate("(document.activeElement||{}).value");ok('tapping it edits the play name',v=='Dagger',v);pg.keyboard.press('Escape')
    n=E("cards.length");pg.click('#btnA');pg.wait_for_timeout(300);ok('a new card keeps it',E("cards.length")==n+1 and E("!!cards[activeIdx].hdrNoForm"));E("(function(){activeIdx=0;render();return 1})()")
    pg.locator('#btnDF').first.click();pg.wait_for_timeout(300);ok('a flipped copy keeps it',E("!!cards[activeIdx].hdrNoDd"));E("(function(){activeIdx=0;render();return 1})()")
    pg.click('[data-sphdrp=form]');pg.click('[data-sphdrp=dd]');pg.wait_for_timeout(150);ok('checking them brings it all back',H()=='Trips Rt \u00b7 Middle | Dagger / 3rd & 7 \u00b7 Pass',H())
    ok('no errors',not er,er)
sys.exit(1 if bad else 0)
