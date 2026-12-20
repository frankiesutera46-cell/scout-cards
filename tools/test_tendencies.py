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
    # the report window
    pg.evaluate("document.getElementById('btnTend2').click()");pg.wait_for_timeout(500)
    txt=pg.inner_text('#jbTendPages')
    ck('formation block: snaps, share, run / pass',('21 plays' in txt) and ('70% of their snaps' in txt) and ('Run 48% (10)' in txt) and ('Pass 52% (11)' in txt),txt[:300])
    ck('RPO shows as its own slice',('RPO 25% (2)' in txt))
    ck('top play label has count and share of the formation',('9x' in txt) and ('43%' in txt))
    n=pg.evaluate("[document.querySelectorAll('#jbTendPages .tn-page').length,document.querySelectorAll('#jbTendPages .tn-c svg').length,document.querySelectorAll('#jbTendPages .tn-nocard').length,document.querySelectorAll('#jbTendPages .tn-top .tn-c').length,document.querySelectorAll('#jbTendPages .tn-grid .tn-c').length]")
    ck('every block has a card drawn (no blanks)',n[2]==0 and n[1]==n[3]+n[4],n)
    ck('3 + 3 + 1 top plays, then 7 plays by name',n[3]==7 and n[4]==7,n)
    ck('pages: 2 formations a page, 6 plays a page',n[0]==2+2,n)
    pg.screenshot(path='/tmp/tend_window.jpg',type='jpeg',quality=80)
    pg.evaluate("document.querySelector('#jbTendPages').scrollTop=1500");pg.wait_for_timeout(200);pg.screenshot(path='/tmp/tend_window2.jpg',type='jpeg',quality=80)
    pg.click('#jbTend [data-t="min"]');pg.wait_for_timeout(300)
    ck('Skip plays run once drops them',pg.evaluate("document.querySelectorAll('#jbTendPages .tn-grid .tn-c').length")==5)
    pg.click('#jbTend [data-t="forms"]');pg.wait_for_timeout(300)
    ck('sections can be turned off',pg.evaluate("document.querySelectorAll('#jbTendPages .tn-f').length")==0)
    with pg.expect_popup() as pop:pg.click('#jbTend [data-t="print"]')
    w=pop.value;w.wait_for_load_state();ck('Print opens the pages in their own window',w.evaluate("document.querySelectorAll('.tn-page').length")==1 and w.evaluate("document.querySelectorAll('.tn-c svg').length")==5);w.close()
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    # a second sheet added to the open file adds to the counts
    E("jbImpOpen()");pg.wait_for_timeout(300);pg.set_input_files('#jbImpFile','/tmp/tend_test.csv');pg.wait_for_timeout(600);pg.check('#jbImpAdd');pg.wait_for_timeout(300)
    (pg.query_selector('[data-a="go"]') or pg.query_selector('.jb-imp .jb-pri')).click();pg.wait_for_timeout(900)
    ck('adding a sheet to the open file adds its counts',E("jbTendData(games[activeGameIdx]).total")==60 and E("games[activeGameIdx].snapStats.rows.length")==9)
    ck('no page errors',not pg.errs,pg.errs[:3])
    b.close()
print('ALL PASSED' if not fails else 'FAILED: '+', '.join(fails))
