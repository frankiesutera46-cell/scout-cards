# Tendencies: the Hudl sheet's snaps are counted and kept with the file; the report shows each formation's run/pass
# split and top three plays, then every play by count, with the file's own cards as the pictures.
# Usage: python3 tools/test_tendencies.py x [port]. Writes /tmp/tend_*.jpg to look at.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
ROWS=[('Trips Rt','Mesh','Pass')]*6+[('Trips Rt','Inside Zone','Run')]*9+[('Trips Rt','Stick','Pass')]*3+[('Trips Rt','Bubble','Screen')]*2+[('Trips Rt','Counter','Run')]*1+\
     [('Doubles Rt','Inside Zone','Run')]*4+[('Doubles Rt','Mesh','Pass')]*2+[('Doubles Rt','Glance','RPO')]*2+[('Empty','Four Verts','Pass')]*1
csv='ODK,DN,DIST,HASH,OFF FORM,OFF PLAY,PLAY TYPE\n'+''.join('O,1,10,M,%s,%s,%s\n'%r for r in ROWS)+'D,1,10,M,,,\nK,4,5,M,Punt,Punt,\nO,2,5,L,Trips Rt,Penalty,\n'
open('/tmp/tend_test.csv','w').write(csv)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    # before any import the report explains itself
    pg.click('#btnCreateMenu') if pg.query_selector('#btnCreateMenu') else pg.evaluate("document.getElementById('btnTend2').click()")
    pg.wait_for_timeout(200);pg.evaluate("document.getElementById('btnTend2').click()");pg.wait_for_timeout(300)
    ck('no counts yet: says how to get them',pg.query_selector('#jbTend [data-t="import"]') is not None and 'no counts yet' in pg.inner_text('#jbTend').lower())
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    # bring the sheet in
    E("jbImpOpen()");pg.wait_for_timeout(300);pg.set_input_files('#jbImpFile','/tmp/tend_test.csv');pg.wait_for_timeout(600)
    go=pg.query_selector('[data-a="go"]') or pg.query_selector('.jb-imp .jb-pri');go.click();pg.wait_for_timeout(900)
    st=E("(function(){var g=games[activeGameIdx];return {rows:g.snapStats&&g.snapStats.rows,cards:g.cards.length,name:g.name}})()")
    ck('counts kept with the new file',st['rows'] is not None and len(st['rows'])==9,st)
    row={(r[0],r[1]):r[2:] for r in (st['rows'] or [])}
    ck('each formation + play counted, runs and passes split',row.get(('Trips Rt','Inside Zone'))==[9,9,0,0] and row.get(('Trips Rt','Mesh'))==[6,0,6,0] and row.get(('Trips Rt','Bubble'))==[2,0,2,0] and row.get(('Doubles Rt','Glance'))==[2,0,0,2],row)
    ck('defense, kicking and penalty rows are left out',sum(r[2] for r in st['rows'])==30 and ('Punt','Punt') not in row and ('Trips Rt','Penalty') not in row,sum(r[2] for r in st['rows']))
    ck('one card per play was still made (9 plays + the punt)',st['cards']==10,st['cards'])
    pg.keyboard.press('Escape');pg.wait_for_timeout(200);E("(function(){var o=document.querySelector('.jb-acct-ov');if(o&&o.jbClose)o.jbClose();else if(o)o.remove()})()")
    D=E("(function(){var D=jbTendData(games[activeGameIdx]);return {total:D.total,forms:D.forms.map(function(f){return [f.name,f.n,f.run,f.pass,f.rpo,f.plays.slice(0,3).map(function(p){return [p.name,p.n]})]}),plays:D.plays.map(function(p){return [p.name,p.n,p.forms.map(function(f){return [f.name,f.n]})]})}})()")
    ck('formations in order of use with their split',D['total']==30 and D['forms'][0][:5]==['Trips Rt',21,10,11,0] and D['forms'][1][:5]==['Doubles Rt',8,4,2,2] and D['forms'][2][:2]==['Empty',1],D['forms'])
    ck('top three plays per formation',D['forms'][0][5]==[['Inside Zone',9],['Mesh',6],['Stick',3]],D['forms'][0][5])
    ck('plays by name add up across formations',D['plays'][0]==['Inside Zone',13,[['Trips Rt',9],['Doubles Rt',4]]] and D['plays'][1][:2]==['Mesh',8],D['plays'][:2])
    # the report window: cover, one page per formation by itself, then the plays inside each formation
    E("(function(){var g=games[activeGameIdx],c=jbTendCard(g,'Trips Rt','Mesh');c.asgn.X='post';c.asgn.Z='go';render()})()")  # one play gets drawn
    pg.evaluate("document.getElementById('btnTend2').click()");pg.wait_for_timeout(700)
    kinds=pg.evaluate("[].map.call(document.querySelectorAll('#jbTendPages .tn-page'),function(p){return p.classList.contains('tn-cover')?'cover':p.querySelector('.tn-grid')?'plays':'form'})")
    ck('order: cover, the 3 formations alone, then plays by formation',kinds==['cover','form','form','form','plays','plays','plays'],kinds)
    cov=pg.inner_text('#jbTendPages .tn-cover')
    ck('cover: opponent, plays charted, formations',('TEND_TEST' in cov.upper()) and ('30 PLAYS CHARTED' in cov) and ('3 FORMATIONS' in cov),cov)
    f1=pg.evaluate("document.querySelectorAll('#jbTendPages .tn-page')[1].innerText")
    ck('formation page: name, plays, share of snaps',('TRIPS RT' in f1.upper()) and ('21 PLAYS' in f1) and ('70.0% OF SNAPS' in f1),f1[:200])
    ck('formation page: pass / run split with counts',('PASS' in f1) and ('52.4%' in f1) and ('(11)' in f1) and ('47.6%' in f1) and ('(10)' in f1),f1[:300])
    ck('formation page: top three plays',all(x in f1 for x in ['Inside Zone','Mesh','Stick']) and ('\u00d79' in f1) and 'Counter' not in f1,f1)
    alone=pg.evaluate("(function(){var p=document.querySelectorAll('#jbTendPages .tn-page')[1],d=p.querySelector('.tn-draw');return [!!d.querySelector('svg'),d.querySelectorAll('[data-route]').length,d.querySelectorAll('ellipse,circle').length]})()")
    ck('formation page: the formation drawn by itself (players, no routes)',alone[0] and alone[1]==0 and alone[2]>=6,alone)
    f2=pg.evaluate("document.querySelectorAll('#jbTendPages .tn-page')[2].innerText")
    ck('RPO gets its own slice',('RPO' in f2) and ('25.0%' in f2))
    pl=pg.evaluate("(function(){var p=document.querySelectorAll('#jbTendPages .tn-page')[4];return {head:p.querySelector('.tn-bar0').innerText,cards:[].map.call(p.querySelectorAll('.tn-c'),function(c){return [c.querySelector('.tn-cl b').innerText.trim(),c.querySelector('.tn-cl em').innerText.replace(/\\s+/g,' ').trim(),!!c.querySelector('.tn-nd'),c.querySelectorAll('[data-route]').length]})}})()")
    ck('plays page: that formation, its plays most-run first',('TRIPS RT PLAYS' in pl['head'].upper()) and [c[0] for c in pl['cards']]==['Inside Zone','Mesh','Stick','Bubble','Counter'],pl)
    ck('plays page: count and share of the formation',pl['cards'][0][1].startswith('\u00d79') and '42.9%' in pl['cards'][0][1],pl['cards'][0])
    ck('a drawn play shows its drawing and no button',pl['cards'][1][2]==False and pl['cards'][1][3]>=2,pl['cards'][1])
    ck('plays with no drawing get a No drawing button',[c[2] for c in pl['cards']]==[True,False,True,True,True],pl['cards'])
    ck('the bar says how many have no drawing','8 with no drawing' in pg.inner_text('.jb-tend-bar'),pg.inner_text('.jb-tend-bar'))
    pg.screenshot(path='/tmp/tend_window.jpg',type='jpeg',quality=80)
    for i,nm in ((1,'form'),(4,'plays')):
        pg.evaluate("document.querySelectorAll('#jbTendPages .tn-page')[%d].scrollIntoView()"%i);pg.wait_for_timeout(200);pg.screenshot(path='/tmp/tend_%s.jpg'%nm,type='jpeg',quality=80)
    # No drawing: asks first, Not now changes nothing, Create opens the card
    n0=E("cards.length");a0=E("activeIdx")
    pg.click('#jbTendPages .tn-page:nth-child(5) .tn-c:nth-child(3) .tn-nd');pg.wait_for_timeout(250)
    ask=pg.inner_text('.jb-tend-ask')
    ck('No drawing asks before doing anything',('No drawing for Stick' in ask) and ('create the drawing' in ask.lower()) and E("activeIdx")==a0,ask)
    pg.click('.jb-tend-ask [data-k="no"]');pg.wait_for_timeout(200)
    ck('Not now: the report stays, nothing changes',pg.query_selector('.jb-tend-ask') is None and pg.query_selector('#jbTend') is not None and E("activeIdx")==a0)
    pg.click('#jbTendPages .tn-page:nth-child(5) .tn-c:nth-child(3) .tn-nd');pg.wait_for_timeout(250);pg.click('.jb-tend-ask [data-k="yes"]');pg.wait_for_timeout(500)
    op=E("(function(){var c=cards[activeIdx];return [c.play,c.imp&&c.imp.f,cards.length,!!document.getElementById('jbTend'),viewPerspective]})()")
    ck('Create the drawing: opens that play\'s card in the editor',op==['Stick','Trips Rt',n0,False,'off'],op)
    # a play with no card at all gets one made in its formation
    E("(function(){var g=games[activeGameIdx],c=jbTendCard(g,'Trips Rt','Counter');cards.splice(cards.indexOf(c),1);activeIdx=0;syncActiveFile();render()})()")
    pg.evaluate("document.getElementById('btnTend2').click()");pg.wait_for_timeout(600)
    ck('a play whose card was deleted still shows, in its formation, with the button',pg.evaluate("(function(){var c=document.querySelectorAll('#jbTendPages .tn-page')[4].querySelectorAll('.tn-c')[4];return c.querySelector('.tn-cl b').innerText.trim()==='Counter'&&!!c.querySelector('.tn-nd')&&!!c.querySelector('svg')})()"))
    pg.click('#jbTendPages .tn-page:nth-child(5) .tn-c:nth-child(5) .tn-nd');pg.wait_for_timeout(250);pg.click('.jb-tend-ask [data-k="yes"]');pg.wait_for_timeout(500)
    op=E("(function(){var c=cards[activeIdx];return [c.play,c.imp&&c.imp.f,cards.length,c.fk]})()")
    ck('Create the drawing: makes the missing card in that formation',op[0]=='Counter' and op[1]=='Trips Rt' and op[2]==n0 and op[3]==E("jbTendFormCard(games[activeGameIdx],'Trips Rt').fk"),op)
    # options and print
    pg.evaluate("document.getElementById('btnTend2').click()");pg.wait_for_timeout(600)
    pg.click('#jbTend [data-t="min"]');pg.wait_for_timeout(400)
    ck('Skip plays run once drops them (and an emptied formation has no plays page)',pg.evaluate("document.querySelectorAll('#jbTendPages .tn-grid .tn-c').length")==7 and pg.evaluate("document.querySelectorAll('#jbTendPages .tn-grid').length")==2)
    pg.click('#jbTend [data-t="forms"]');pg.click('#jbTend [data-t="cover"]');pg.wait_for_timeout(400)
    ck('sections can be turned off',pg.evaluate("document.querySelectorAll('#jbTendPages .tn-draw,#jbTendPages .tn-cover').length")==0)
    with pg.expect_popup() as pop:pg.click('#jbTend [data-t="print"]')
    w=pop.value;w.wait_for_load_state();pr=w.evaluate("[document.querySelectorAll('.tn-page').length,document.querySelectorAll('.tn-c svg').length,document.querySelectorAll('button').length,document.querySelectorAll('span.tn-nd').length]")
    ck('Print: the pages in their own window, No drawing as a label not a button',pr[0]==2 and pr[1]==7 and pr[2]==0 and pr[3]>=4,pr);w.close()
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    # a second sheet added to the open file adds to the counts
    E("jbImpOpen()");pg.wait_for_timeout(300);pg.set_input_files('#jbImpFile','/tmp/tend_test.csv');pg.wait_for_timeout(600);pg.check('#jbImpAdd');pg.wait_for_timeout(300)
    (pg.query_selector('[data-a="go"]') or pg.query_selector('.jb-imp .jb-pri')).click();pg.wait_for_timeout(900)
    ck('adding a sheet to the open file adds its counts',E("jbTendData(games[activeGameIdx]).total")==60 and E("games[activeGameIdx].snapStats.rows.length")==9)
    ck('no page errors',not pg.errs,pg.errs[:3])
    b.close()
print('ALL PASSED' if not fails else 'FAILED: '+', '.join(fails))
