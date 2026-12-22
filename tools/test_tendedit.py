# Tendencies: Edit formations & plays: remove a formation or a play (and bring it back), merge two plays.
# Usage: python3 tools/test_tendedit.py x [port]. Writes /tmp/tende_*.png.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
ROWS=[('Trips Rt','Mesh','Pass')]*6+[('Trips Rt','Inside Zone','Run')]*9+[('Trips Rt','Stick','Pass')]*3+[('Trips Rt','Bubble','Screen')]*2+[('Trips Rt','Counter','Run')]*1+\
     [('Doubles Rt','Inside Zone','Run')]*4+[('Doubles Rt','Mesh','Pass')]*2+[('Doubles Rt','Glance','RPO')]*2+[('Empty','Four Verts','Pass')]*1
csv='ODK,DN,DIST,HASH,OFF FORM,OFF PLAY,PLAY TYPE\n'+''.join('O,1,10,M,%s,%s,%s\n'%r for r in ROWS)+'D,1,10,M,,,\nK,4,5,M,Punt,Punt,\nO,2,5,L,Trips Rt,Penalty,\n'
open('/tmp/tend_test.csv','w').write(csv)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    E("jbImpOpen()");pg.wait_for_timeout(300);pg.set_input_files('#jbImpFile','/tmp/tend_test.csv');pg.wait_for_timeout(600)
    go=pg.query_selector('[data-a="go"]') or pg.query_selector('.jb-imp .jb-pri');go.click();pg.wait_for_timeout(900)
    pg.click('#jbImpOv [data-a="tend"]');pg.wait_for_timeout(800)
    D=lambda:E("(function(){var D=jbTendData(games[activeGameIdx]);return {t:D.total,f:D.forms.map(function(f){return [f.name,f.n,f.plays.map(function(p){return [p.name,p.n]})]})}})()")
    base=D();print('base',base['t'],[f[0] for f in base['f']])
    pg.click('#jbTend [data-t="merge"]');pg.wait_for_timeout(400)
    ck('button says Edit formations & plays','Edit formations' in pg.inner_text('#jbTend [data-t="merge"]'))
    hgt=pg.evaluate("document.querySelector('.jb-tend-merge').getBoundingClientRect().height")
    ck('the panel gets real room (not squeezed to one line)',hgt>250,hgt)
    pg.screenshot(path='/tmp/tende_panel.png')
    tr=[f for f in base['f'] if f[0]=='Trips Rt'][0]
    # remove a formation
    pg.click('#jbTend .jb-tend-erow:has(.jb-tend-etog b:text-is("Doubles Rt")) [data-fdrop]');pg.wait_for_timeout(500)
    a=D();dr=[f for f in base['f'] if f[0]=='Doubles Rt'][0]
    ck('removing a formation takes it and its plays out of the totals',a['t']==base['t']-dr[1] and all(f[0]!='Doubles Rt' for f in a['f']),(a['t'],base['t'],dr[1]))
    ck('it stays in the panel to bring back','Bring back' in pg.inner_text('#jbTend .jb-tend-erow:has(.jb-tend-etog b:text-is("Doubles Rt"))'))
    pg.click('#jbTend .jb-tend-erow:has(.jb-tend-etog b:text-is("Doubles Rt")) [data-fdrop]');pg.wait_for_timeout(500)
    ck('Bring back puts it back',D()['t']==base['t'])
    # open Trips Rt's plays, remove one
    pg.click('#jbTend [data-ftog="'+E("jbImpKey('Trips Rt')")+'"]');pg.wait_for_timeout(400)
    ck('a formation opens to its plays',pg.locator('#jbTend .jb-tend-ep').count()==len(tr[2]),(pg.locator('#jbTend .jb-tend-ep').count(),len(tr[2])))
    pg.click('#jbTend .jb-tend-ep:has(b:text-is("Counter")) [data-pdrop]');pg.wait_for_timeout(500)
    a=D();t2=[f for f in a['f'] if f[0]=='Trips Rt'][0]
    ck('removing a play takes only that play out of that formation',a['t']==base['t']-1 and all(p[0]!='Counter' for p in t2[2]) and t2[1]==tr[1]-1,(a['t'],t2))
    pg.click('#jbTend .jb-tend-ep:has(b:text-is("Counter")) [data-pdrop]');pg.wait_for_timeout(500)
    ck('and it comes back',D()['t']==base['t'])
    # merge two plays
    pg.select_option('#jbTend .jb-tend-ep:has(b:text-is("Stick")) select[data-pfrom]','Mesh');pg.wait_for_timeout(500)
    a=D();t2=[f for f in a['f'] if f[0]=='Trips Rt'][0];mesh=[p for p in t2[2] if p[0]=='Mesh'][0]
    trm=[p for p in tr[2] if p[0]=='Mesh'][0][1];trs=[p for p in tr[2] if p[0]=='Stick'][0][1]
    ck('merging plays adds their counts together',mesh[1]==trm+trs and all(p[0]!='Stick' for p in t2[2]) and a['t']==base['t'],(mesh,trm,trs))
    ck('the merged one shows what it goes with','goes with Mesh' in pg.inner_text('#jbTend .jb-tend-ep:has(b:text-is("Stick"))'))
    pg.screenshot(path='/tmp/tende_plays.png')
    pg.select_option('#jbTend .jb-tend-ep:has(b:text-is("Stick")) select[data-pfrom]','');pg.wait_for_timeout(500)
    ck('split it back out',D()==base)
    ck('kept with the file',E("!!games[activeGameIdx].snapStats.drop&&!!games[activeGameIdx].snapStats.pmerge"))
    ck('no page errors',not errs,errs)
    print('ALL PASSED' if not fails else 'FAILS '+str(fails))
    b.close()
