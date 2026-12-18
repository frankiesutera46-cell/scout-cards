PINALL=False
src=open("/home/claude/tools/test_labels.py").read().split("\nwith sync_playwright() as p:")[0]
exec(src)
import urllib.parse as U,re
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    pg=start(b,False);J=lambda e:pg.evaluate(e)
    before=J("JSON.stringify(JBF.cards())")
    # card 1 on the left hash, card 2 on the right hash, card 0 middle; card 2 condensed
    J("""(()=>{var c=JBF.cards();[['L',1],['R',2]].forEach(function(a){var k=a[1],x=c[k];JBF.openFile&&0;});})()""")
    def sethash(i,h):
        pg.click('.pt-tab[data-ci="%d"]'%i);pg.wait_for_timeout(300);pg.click('[data-sphash="%s"]'%h);pg.wait_for_timeout(300)
    sethash(1,'L');sethash(2,'R')
    J("JBF.cards()[2].cond=1");pg.click('.pt-tab[data-ci="0"]');pg.wait_for_timeout(300)
    edited=J("JSON.stringify(JBF.cards())")
    pg.click('#btnCreateMenu');pg.click('#btnInstallSheet');pg.wait_for_timeout(800)
    pg.click('#jbsAddPlays');pg.wait_for_timeout(900)
    J("[].forEach.call(document.querySelectorAll('.jbsp-t:not(.on)'),t=>t.click())")
    J("(()=>{var b=[].find.call(document.querySelectorAll('#jbsPkOv button'),x=>/^Add/.test(x.textContent.trim()));b&&b.click()})()");pg.wait_for_timeout(1200)
    S=lambda:[U.unquote(x.split(',',1)[1]) for x in J("[].map.call(document.querySelectorAll('.jbs-img img'),i=>i.src)")]
    def center(svg):
        # x of the ball: the center's square (rect drawn for C). Use the snap's x from the first <rect ... of the OL
        m=re.findall(r'<rect[^>]*x="([\d.]+)"[^>]*width="([\d.]+)"',svg)
        return None
    sv=S()
    ck('three plays on the sheet',len(sv)==3,len(sv))
    ck('Center plays is on by default and Layout starts on As each card',J("document.getElementById('jbsCtr').getAttribute('aria-pressed')")=='true' and J("document.querySelector('[data-jbs-lay=\"\"]').getAttribute('aria-pressed')")=='true')
    # the same play drawn from each card: with Center on, the three drawings use the same ball spot
    bx=J("""(()=>{return [].map.call(document.querySelectorAll('.jbs-img img'),function(i){var t=decodeURIComponent(i.src.split(',')[1]);var m=t.match(/class="jb-cond" transform="translate\\(([\\d.]+)/);return m?+m[1]:null})})()""")
    ck('with Center on, the condensed play is drawn around the middle of the field, not the right hash',bx[2] is not None and abs(bx[2]-J("JBF.ballX()"))<1,bx)
    ck('only the condensed card is condensed (As each card)',[('jb-cond' in x) for x in sv]==[False,False,True])
    pg.click('[data-jbs-lay="cond"]');pg.wait_for_timeout(800);sv=S()
    ck('Layout Condensed draws every play condensed, centered',[('jb-cond' in x) for x in sv]==[True,True,True] and len(set(J("""[].map.call(document.querySelectorAll('.jbs-img img'),function(i){var t=decodeURIComponent(i.src.split(',')[1]);var m=t.match(/class="jb-cond" transform="translate\\(([\\d.]+)/);return m?m[1]:null})""")))==1)
    pg.screenshot(path='/home/claude/out/Install sheet condensed centered.png')
    pg.click('[data-jbs-lay="scale"]');pg.wait_for_timeout(800);sv=S()
    ck('Layout To scale draws none condensed',[('jb-cond' in x) for x in sv]==[False,False,False])
    pg.click('[data-jbs-lay="cond"]');pg.wait_for_timeout(500)
    pg.click('#jbsCtr');pg.wait_for_timeout(800)
    bx2=J("""[].map.call(document.querySelectorAll('.jbs-img img'),function(i){var t=decodeURIComponent(i.src.split(',')[1]);var m=t.match(/class="jb-cond" transform="translate\\(([\\d.]+)/);return m?+m[1]:null})""")
    ck('Center off: each play is back on its own hash (left, middle... right)',bx2[1]<bx2[0]<bx2[2],bx2)
    pg.click('#jbsCtr');pg.wait_for_timeout(500)
    ck('no card was changed by any of this',J("JSON.stringify(JBF.cards())")==edited)
    # saved with the sheet
    J("(()=>{var b=[].find.call(document.querySelectorAll('#jbSheetOv button'),x=>/^Save/.test(x.textContent.trim()));b&&b.click()})()");pg.wait_for_timeout(400)
    rec=J("JSON.stringify((JBF.games()[0].installs||[]).slice(-1)[0]||null)")
    ck('the sheet remembers Layout (and Center on is the default, so nothing to store)',rec!='null' and '"lay":"cond"' in rec and '"ctr"' not in rec,rec[:300])
    ck('no page errors',not pg.errs,pg.errs)
    b.close()
print('\nFAILS',fails);srv.shutdown()
