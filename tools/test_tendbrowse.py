# Tendencies: every file with counts can be found and opened: a chart button on the file in the Library,
# and an Opponent switcher in the report. Usage: python3 tools/test_tendbrowse.py x [port]. Writes /tmp/tendb_*.png.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
ROWS=[('Trips Rt','Mesh','Pass')]*6+[('Trips Rt','Inside Zone','Run')]*9+[('Trips Rt','Stick','Pass')]*3+[('Trips Rt','Bubble','Screen')]*2+[('Trips Rt','Counter','Run')]*1+\
     [('Doubles Rt','Inside Zone','Run')]*4+[('Doubles Rt','Mesh','Pass')]*2+[('Doubles Rt','Glance','RPO')]*2+[('Empty','Four Verts','Pass')]*1
csv='ODK,DN,DIST,HASH,OFF FORM,OFF PLAY,PLAY TYPE\n'+''.join('O,1,10,M,%s,%s,%s\n'%r for r in ROWS)+'D,1,10,M,,,\nK,4,5,M,Punt,Punt,\nO,2,5,L,Trips Rt,Penalty,\n'
open('/tmp/tend_test.csv','w').write(csv)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s));errs=[];pg.on("pageerror",lambda e:errs.append(str(e)))
    import shutil;shutil.copy('/tmp/tend_test.csv','/tmp/Lone_Peak.csv');shutil.copy('/tmp/tend_test.csv','/tmp/Skyridge.csv')
    def imp(path):
        E("jbImpOpen()");pg.wait_for_timeout(300);pg.set_input_files('#jbImpFile',path);pg.wait_for_timeout(600)
        go=pg.query_selector('[data-a="go"]') or pg.query_selector('.jb-imp .jb-pri');go.click();pg.wait_for_timeout(900)
        pg.click('#jbImpOv [data-a="close"]');pg.wait_for_timeout(300)
    imp('/tmp/Lone_Peak.csv');imp('/tmp/Skyridge.csv')
    files=E("jbTendFiles().map(function(i){return [i,games[i].name,!!games[i].snapStats.at]})")
    ck('both imported files have counts and a date',len(files)==2 and all(f[2] for f in files),files)
    E("(function(){var l=document.getElementById('libPanel');render();return 1})()");pg.wait_for_timeout(300)
    E("try{jbLibOpenSet&&jbLibOpenSet(true)}catch(_){};render();1");pg.wait_for_timeout(300)
    nb=E("document.querySelectorAll('[data-ftend]').length")
    ck('the Library shows a report button on each file with counts',nb==2,nb)
    try:
        pg.locator('[data-ftend]').first.scroll_into_view_if_needed();pg.locator('[data-ftend]').first.locator('xpath=../..').screenshot(path='/tmp/tendb_lib.png')
    except Exception as ex: print('shot',ex)
    other=[f for f in files if f[0]!=E("activeGameIdx")][0]
    E("document.querySelector('[data-ftend=\"%d\"]').click();1"%other[0]);pg.wait_for_timeout(900)
    ck('the button opens that file and its report',E("activeGameIdx")==other[0] and pg.query_selector('#jbTend .tn-page') is not None,(E("activeGameIdx"),other))
    opts=pg.evaluate("[].map.call(document.querySelectorAll('#jbTend select[data-t=\"file\"] option'),function(o){return o.textContent})")
    ck('the report lists both opponents with plays and date',len(opts)==2 and all('plays' in o for o in opts),opts)
    pg.screenshot(path='/tmp/tendb_report.png')
    back=[f for f in files if f[0]!=other[0]][0]
    pg.select_option('#jbTend select[data-t="file"]',str(back[0]));pg.wait_for_timeout(900)
    ck('picking the other opponent switches the report and the open file',E("activeGameIdx")==back[0] and pg.query_selector('#jbTend .tn-page') is not None and pg.input_value('#jbTend select[data-t="file"]')==str(back[0]))
    ck('cover shows that opponent',back[1].lower() in pg.inner_text('#jbTend').lower(),back[1])
    pg.keyboard.press('Escape');pg.wait_for_timeout(200)
    E("(function(){var g=mkGame('No counts');g.cards=[mkCard()];games.push(g);switchGame(games.length-1);render();return 1})()");pg.wait_for_timeout(300)
    E("jbTendOpen();1");pg.wait_for_timeout(600)
    ck('a file with no counts can still jump to one that has them',pg.locator('#jbTend select[data-t="file"] option').count()==3)
    ck('no page errors',not errs,errs)
    print('ALL PASSED' if not fails else 'FAILS '+str(fails))
    b.close()
