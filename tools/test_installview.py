src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0]
exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);J=lambda e:pg.evaluate(e)
    E=lambda s:J("JBF._ev(%s)"%json.dumps(s))
    for v in ['off','def']:
        r=E("""viewPerspective='%s';var c=cards[activeIdx],out=[];
        jbSheet.lay='';var hadC=c.cond;c.cond=1;var a=jbsCardSvg(c);if(hadC)c.cond=hadC;else delete c.cond;
        jbSheet.lay='cond';var b=jbsCardSvg(c);jbSheet.lay='';
        var o=cards[(activeIdx+1)%%cards.length];var hc=o.cond;o.cond=1;var a2=jbsCardSvg(o);if(hc)o.cond=hc;else delete o.cond;jbSheet.lay='cond';var b2=jbsCardSvg(o);jbSheet.lay='';
        [a===b,a2===b2,jbCardView(c),a.length,b.length]"""%v)
        ck('Condensed on the sheet draws the open card exactly as the card set to condensed would (editor view %s), and another card too'%v,r[0] and r[1],r)
    r=E("""var c=cards[activeIdx];c.linesOff=[{type:'line',pts:[{x:300,y:200},{x:340,y:160}]}];c.lines=[];c.textBoxes=[];c.opos=null;c.dpos=null;c.lastView='off';viewPerspective='def';
        jbSheet.lay='';c.cond=1;var a=jbsCardSvg(c);delete c.cond;jbSheet.lay='cond';var b=jbsCardSvg(c);jbSheet.lay='';[jbCardView(c),a===b]""")
    ck('the open card shown in the other view than it was built in still keeps the on-screen view when condensed on the sheet',r[0]=='off' and r[1],r)
    r=E("""var c=JSON.parse(JSON.stringify(cards[1]));c.id=99901;c.hash='L';c.dposOff={CB1:{x:200,y:240}};c.dpos={CB1:{x:200,y:350}};jbSheet.ctr=true;var x=jbsDrawCard(c);[getHashOffset(c),x.dposOff.CB1.x,x.dpos.CB1.x]""")
    ck('Center plays moves the players of both views',abs(r[1]-(200-r[0]))<0.01 and abs(r[2]-(200-r[0]))<0.01,r)
    # long title: equal columns
    E("cards[0].play='Show mug smoke eyes exchange plus a much longer name here';jbSheetNew('T');jbSheet.per=6;cards.slice(0,4).forEach(function(c){jbSheetAdd(c)});jbOpenInstallSheet&&0")
    pg.click('#btnCreateMenu');pg.click('#btnInstallSheet');pg.wait_for_timeout(900)
    ws=J("[].map.call(document.querySelectorAll('.jbs-cell'),e=>Math.round(e.getBoundingClientRect().width))")
    ck('all boxes the same width even with a long play name',len(set(ws))==1,ws)
    ck('no page errors',not pg.errs,pg.errs)
    b.close()
print('FAILS',fails);srv.shutdown()
