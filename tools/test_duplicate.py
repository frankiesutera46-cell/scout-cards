# Duplicate and Flipped copy keep the card's own view, its drawings, text and look.
# Usage: python3 tools/test_duplicate.py x [port]. Writes /tmp/dup_*.png to look at.
import sys,json
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    pg.on('dialog',lambda d:d.accept());errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    def setup(view):
        E("""(function(){var c=cards[activeIdx];c.dfk='43over';var V='%s';
          var k=V==='off'?'linesOff':'lines',t=V==='off'?'textBoxesOff':'textBoxes';
          c[k]=[{pts:[{x:200,y:300},{x:260,y:420}],arrow:1}];c[t]=[{x:300,y:350,text:'WK HOOK'}];c.fieldZone='own';c.oStyle='color';
          delete c.view;jbViewSet('%s');render();return 1})()"""%(view,view))
        pg.wait_for_timeout(500)
    for view in ['def','off']:
        setup(view)
        before=E("jbCardView(cards[activeIdx])")
        pg.screenshot(path='/tmp/dup_%s_src.png'%view)
        n0=E("cards.length")
        E("document.getElementById('btnD').click();1");pg.wait_for_timeout(500)
        ck(view+': Duplicate adds a card',E("cards.length")==n0+1)
        ck(view+': copy opens in that view on screen',E("viewPerspective")==view,E("viewPerspective"))
        ck(view+': copy keeps the view',E("jbCardView(cards[activeIdx])")==before,(before,E("jbCardView(cards[activeIdx])")))
        k='linesOff' if view=='off' else 'lines'; t='textBoxesOff' if view=='off' else 'textBoxes'
        ck(view+': copy keeps the drawn lines',E("JSON.stringify(cards[activeIdx].%s)===JSON.stringify(cards[activeIdx-1].%s)"%(k,k)))
        ck(view+': copy keeps the text labels',E("JSON.stringify(cards[activeIdx].%s)===JSON.stringify(cards[activeIdx-1].%s)"%(t,t)))
        ck(view+': copy has its own id and a copy name',E("cards[activeIdx].id!==cards[activeIdx-1].id&&/copy/i.test(cards[activeIdx].play||'')"),E("cards[activeIdx].play"))
        ck(view+': copy keeps the field zone',E("cards[activeIdx].fieldZone")=='own')
        pg.screenshot(path='/tmp/dup_%s_copy.png'%view)
        E("activeIdx--;render();1");pg.wait_for_timeout(300)
        E("document.getElementById('btnDF').click();1");pg.wait_for_timeout(500)
        ck(view+': flipped copy opens in that view on screen',E("viewPerspective")==view,E("viewPerspective"))
        ck(view+': flipped copy keeps the field zone',E("cards[activeIdx].fieldZone")=='own')
        ck(view+': flipped copy keeps the view',E("jbCardView(cards[activeIdx])")==before,(before,E("jbCardView(cards[activeIdx])")))
        ck(view+': flipped copy keeps lines and labels',E("(cards[activeIdx].%s||[]).length===1&&(cards[activeIdx].%s||[]).length===1"%(k,t)))
        ck(view+': flipped copy mirrors the line',E("cards[activeIdx].%s[0].pts[0].x"%k)!=200)
        pg.screenshot(path='/tmp/dup_%s_flip.png'%view)
        E("cards.splice(1);activeIdx=0;render();1");pg.wait_for_timeout(300)
    ck('no page errors',not errs,errs)
    print('ALL PASSED' if not fails else 'FAILS '+str(fails))
    b.close()
