# Type a call: a typed call is matched by name to saved and built-in pieces, and the card draws itself.
# Usage: python3 tools/test_typecall.py x [port]. Writes /tmp/typecall_*.jpg to look at.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    # teach it: a concept, a saved formation, a scheme, a coverage, drawn on made-up cards
    E("""(function(){var c=cards[activeIdx];jbSetOffForm(c,'doubR');c.opos=null;c.mir=false;
      var o=getOffPlayers(c);c.asgn.X='post';c.asgn.Z='go';c.asgn.H='custom';c.routePts.H=[{x:o.H.x,y:o.H.y},{x:o.H.x,y:o.H.y-60},{x:o.H.x+80,y:o.H.y-60}];
      customConcepts.push(jbConceptFromCard(c,'91 Bump'));
      offPresets.push({name:'Gun Twins Rt',data:{fk:'doubR',bx:CX,opos:JSON.parse(JSON.stringify(getOffPlayers(c))),cl:{}}});
      customSchemes.push({name:'Zone',side:'R',ol:{C:{pts:[[1,1]],style:'solid',end:'block'},RG:{pts:[[1,1]],style:'solid',end:'block'}}});
      customCoverages.push({name:'C3',v:2,zones:[{shape:'circle',x1:-60,x2:60,d1:-150,d2:-90,color:'#3b82f6'}],drops:[],rules:{}});
      c.asgn={};c.routePts={};render()})()""")
    P=lambda t:E("(function(){var P=jbCallParse(%s);return {parts:P.parts.map(function(p){return [p.kind,p.kind==='none'?p.txt:p.label,!!p.flip]}),off:P.off,def:P.def,drawn:P.drawn,have:P.drawnCard?[P.drawnCard.label,P.drawnCard.from,!!P.drawnCard.flip]:null}})()"%json.dumps(t))
    r=P('Gun Twins Rt 91 Bump');ck('saved formation + concept',r['parts']==[['form','Gun Twins Rt',False],['concept','91 Bump',False]],r)
    r=P('gun twins lt 91 bump');ck('other side of a saved formation flips it',r['parts'][0]==['form','Gun Twins Rt',True] and r['parts'][1][0]=='concept',r)
    r=P('Trips Rt 91 Bump');ck('built-in formation by its everyday name',r['parts'][0][0]=='form' and 'Rt' in r['parts'][0][1] and r['parts'][1]==['concept','91 Bump',False],r)
    r=P('Doubles Rt Zone Lt');ck('scheme run the other way',r['parts'][1]==['scheme','Zone',True],r)
    r=P('Doubles Rt Zone');ck('scheme as saved',r['parts'][1]==['scheme','Zone',False],r)
    r=P('Doubles Rt Zorro');ck('a word nothing draws is kept and flagged',r['parts'][1]==['none','ZORRO',False] and r['drawn']==1,r)
    FR=E("(function(){var k=Object.keys(DEF_FRONTS).filter(function(k){return k!=='none'&&!DEF_FRONTS[k].st&&!DEF_FRONTS[k].old&&k!==cards[activeIdx].dfk})[0];return [k,DEF_FRONTS[k].name]})()")
    r=P(FR[1]+' C3');ck('defense: front + coverage',[x[0] for x in r['parts']]==['front','cov'] and r['parts'][0][1]==FR[1] and r['def'] and not r['off'],r)
    r=P('zzz qqq');ck('nothing known: one blank chunk',r['parts']==[['none','ZZZ QQQ',False]] and r['drawn']==0,r)
    # the card it builds
    c=E("(function(){var P=jbCallParse('Gun Twins Rt 91 Bump'),c=jbCallBuild('Gun Twins Rt 91 Bump',P,true);return {play:c.play,asgn:c.asgn,h:c.routePts.H&&c.routePts.H.length,preset:c._offPreset}})()")
    ck('card: named, routes on, saved formation loaded',c['play']=='Gun Twins Rt 91 Bump' and c['asgn'].get('X')=='post' and c['asgn'].get('Z')=='go' and c['h']==3 and c['preset']==0,c)
    c=E("(function(){var a=jbCallBuild('x',jbCallParse('Gun Twins Rt 91 Bump'),true),b=jbCallBuild('x',jbCallParse('Gun Twins Lt 91 Bump'),true),A=getOffPlayers(a),B=getOffPlayers(b);return [A.Z.x,B.Z.x,A.X.x,B.X.x,b._offName]})()")
    ck('card: Lt is the mirror of Rt',abs((720-c[0])-c[1])<1.5 and abs((720-c[2])-c[3])<1.5 and c[4]=='GUN TWINS LT',c)
    c=E("(function(){var P=jbCallParse(%s+' C3'),c=jbCallBuild('x',P,true);return {view:c.view,tags:c.tags,zones:(c.lines||[]).concat(c.linesOff||[]).filter(function(l){return l.cov}).length,dfk:c.dfk}})()"%json.dumps(FR[1]))
    ck('card: defense view, front set, coverage drawn',c['view']=='def' and 'Defense' in c['tags'] and c['zones']==1 and c['dfk']==FR[0],c)
    # the window: type, preview, Enter adds one card and nothing else changes
    n0=E("cards.length");before=E("JSON.stringify(cards)")
    pg.click('#btnBuildMenu');pg.wait_for_timeout(200);pg.click('#btnTypeCall');pg.wait_for_timeout(300)
    ck('Build menu opens the window',pg.query_selector('#jbCallIn') is not None)
    pg.keyboard.type('Gun Twins Lt 91 Bump',delay=15);pg.wait_for_timeout(300)
    chips=pg.evaluate("[].map.call(document.querySelectorAll('#jbCallOut .jb-call-chip'),function(c){return c.textContent})")
    ck('chips say what each chunk became',len(chips)==2 and 'Formation' in chips[0] and 'flipped' in chips[0] and 'Concept' in chips[1],chips)
    ck('a preview of the card shows',pg.evaluate("(function(){var i=document.querySelector('.jb-call-prev img');return !!i&&i.naturalWidth>100})()"))
    ck('typing changed no card yet',E("JSON.stringify(cards)")==before)
    pg.screenshot(path='/tmp/typecall_window.jpg',type='jpeg',quality=80)
    pg.keyboard.press('Enter');pg.wait_for_timeout(500)
    a=E("(function(){var c=cards[activeIdx];return {n:cards.length,play:c.play,x:c.asgn.X,open:!!document.getElementById('jbCall'),rest:JSON.stringify(cards.slice(0,-1))}})()")
    ck('Enter adds one card, opens it, closes the window',a['n']==n0+1 and a['play']=='Gun Twins Lt 91 Bump' and a['x'] in ('post','go') and not a['open'],a)
    strip=lambda L:[{k:v for k,v in c.items() if k!='lastView'} for c in L]
    ck('the other cards are untouched',strip(json.loads(a['rest']))==strip(json.loads(before)),[k for x,y in zip(json.loads(a['rest']),json.loads(before)) for k in set(x)|set(y) if x.get(k)!=y.get(k)])
    pg.screenshot(path='/tmp/typecall_card.jpg',type='jpeg',quality=80)
    # a call that is already drawn is copied whole
    r=P('gun twins lt 91 bump');ck('already drawn: found in this file',r['have'] and r['have'][0]=='Gun Twins Lt 91 Bump' and r['have'][2]==False,r)
    r=P('Gun Twins Rt 91 Bump');ck('already drawn: the other side is offered flipped',r['have'] and r['have'][2]==True,r)
    E("(function(){cards[activeIdx].notes='MARK';render()})()")
    pg.keyboard.press('Control+k');pg.wait_for_timeout(300)
    ck('Ctrl+K opens the window',pg.query_selector('#jbCallIn') is not None)
    pg.keyboard.type('gun twins lt 91 bump',delay=10);pg.wait_for_timeout(300)
    ck('window says it is already drawn',pg.evaluate("!!document.querySelector('#jbCallOut .k-card')") and pg.inner_text('#jbCallGo')=='Add a copy')
    pg.keyboard.press('Enter');pg.wait_for_timeout(400)
    ck('the copy carries everything on the first card',E("cards[activeIdx].notes")=='MARK' and E("cards.length")==n0+2 and E("cards[activeIdx].id!==cards[activeIdx-1].id"))
    # a suggestion chip fills the word in
    pg.keyboard.press('Control+k');pg.wait_for_timeout(300);pg.keyboard.type('Doubles Rt 9',delay=10);pg.wait_for_timeout(250)
    sug=pg.evaluate("[].map.call(document.querySelectorAll('.jb-call-sug'),function(c){return c.getAttribute('data-sug')})")
    ck('suggestions start with what is typed, mine first',sug[:1]==['91 Bump'],sug)
    pg.click('.jb-call-sug');pg.wait_for_timeout(250)
    ck('tapping one finishes the word',pg.input_value('#jbCallIn').strip()=='Doubles Rt 91 Bump',pg.input_value('#jbCallIn'))
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    ck('Escape closes without adding',pg.query_selector('#jbCall') is None and E("cards.length")==n0+2)
    E("undo&&undo()") if E("typeof undo==='function'") else None
    ck('no page errors',not pg.errs,pg.errs[:3])
    b.close()
print('ALL PASSED' if not fails else 'FAILED: '+', '.join(fails))
