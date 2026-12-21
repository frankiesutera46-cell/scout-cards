# Library: sections collapse, and a coach can make folders and move anything into them (formations, fronts, concepts, coverages).
# Usage: python3 tools/test_libfolders.py x [port]. Writes /tmp/libfold_*.jpg to look at.
import sys,json
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s));J=lambda s:pg.evaluate(s)
    pg.on('dialog',lambda d:d.accept())
    secs=lambda:J("Array.prototype.map.call(document.querySelectorAll('#jbShelfOv .jb-lib-sec'),function(s){return [s.getAttribute('data-sec'),s.classList.contains('shut'),s.querySelectorAll('.jb-lib-t').length]})")
    def ask(text):
        pg.wait_for_selector('#jbAskI');pg.fill('#jbAskI',text);pg.keyboard.press('Enter');pg.wait_for_timeout(300)
    def move(name,value):
        if value.startswith('f:'):value='s:'+value
        pg.select_option('#jbShelfOv .jb-lib-t:has(.jb-lib-pick b:text-is("%s")) select.jb-lib-mv'%name,value);pg.wait_for_timeout(300)
    E("jbShelfOpen('off');1");pg.wait_for_timeout(300)
    s0=secs();ck('eight sections, all open, 45 tiles',len(s0)==8 and not any(x[1] for x in s0) and sum(x[2] for x in s0)==45,s0)
    # collapse one
    pg.click('#jbShelfOv [data-sec="g:21"] [data-a="tog"]');pg.wait_for_timeout(250)
    s=dict((x[0],x) for x in secs());ck('21 personnel collapses',s['g:21'][1] and s['g:21'][2]==0 and s['g:10'][2]==6,s['g:21'])
    ck('its count still shows',J("document.querySelector('#jbShelfOv [data-sec=\"g:21\"] .jb-lib-n').textContent")=='10')
    E("jbShelfOpen('off');1");pg.wait_for_timeout(250)
    ck('stays collapsed when the Library is opened again',dict((x[0],x) for x in secs())['g:21'][1])
    ck('saved with his settings',E("!!(jbPrefs.lib.shut.off['g:21'])"))
    # collapse all / expand all
    pg.click('#jbShelfOv [data-a="allshut"]');pg.wait_for_timeout(250);ck('Collapse all closes every section',all(x[1] for x in secs()) and J("document.querySelectorAll('#jbShelfOv .jb-lib-t').length")==0)
    pg.screenshot(path='/tmp/libfold_collapsed.jpg',type='jpeg',quality=75)
    # search opens what it finds
    pg.fill('#jbShelfQ','wing');pg.wait_for_timeout(300);ck('a search shows matches inside closed sections',J("document.querySelectorAll('#jbShelfOv .jb-lib-t').length")>=5,J("document.querySelectorAll('#jbShelfOv .jb-lib-t').length"))
    pg.fill('#jbShelfQ','');pg.wait_for_timeout(250)
    pg.click('#jbShelfOv [data-a="allshut"]');pg.wait_for_timeout(250);ck('Expand all opens every section',not any(x[1] for x in secs()))
    # new folder, move things in
    pg.click('#jbShelfOv [data-a="newfold"]');ask('Red zone')
    s=secs();ck('new folder appears first, empty',s[0][0]=='f:Red zone' and s[0][2]==0,s[0])
    move('I Pro Rt','f:Red zone');move('Bunch Lt','f:Red zone')
    s=dict((x[0],x) for x in secs());ck('two formations moved into it',s['f:Red zone'][2]==2 and s['g:21'][2]==9 and s['g:10'][2]==5,(s['f:Red zone'],s['g:21'],s['g:10']))
    ck('still 45 tiles in all',sum(x[2] for x in secs())==45)
    # new folder straight from a tile
    move('Wishbone','__new');ask('Option week')
    s=dict((x[0],x) for x in secs());ck('"+ New folder" on a tile makes it and moves the play in',s.get('f:Option week',[0,0,0])[2]==1,s.get('f:Option week'))
    # duplicate name refused
    pg.click('#jbShelfOv [data-a="newfold"]');ask('red ZONE');ck('a second folder with the same name is refused',len([x for x in secs() if x[0].startswith('f:')])==2)
    # reorder, rename
    pg.click('#jbShelfOv [data-sec="f:Option week"] [data-a="fup"]');pg.wait_for_timeout(250);ck('folder moves up',[x[0] for x in secs()][:2]==['f:Option week','f:Red zone'])
    pg.click('#jbShelfOv [data-sec="f:Red zone"] [data-a="fname"]');ask('Goal line')
    s=dict((x[0],x) for x in secs());ck('rename keeps what is in it',s.get('f:Goal line',[0,0,0])[2]==2 and 'f:Red zone' not in s,list(s)[:3])
    pg.screenshot(path='/tmp/libfold_folders.jpg',type='jpeg',quality=75)
    # back home
    move('Bunch Lt','__home');s=dict((x[0],x) for x in secs());ck('Back to 10 personnel puts it back',s['f:Goal line'][2]==1 and s['g:10'][2]==6)
    # picking from a folder still works; pin still works
    pg.click('#jbShelfOv [data-sec="f:Goal line"] .jb-lib-t [data-a="pin"]');pg.wait_for_timeout(250);ck('pin works inside a folder',E("jbShelfPins('off').indexOf('iProR')>=0"))
    pg.click('#jbShelfOv [data-sec="f:Goal line"] .jb-lib-t [data-a="pick"]');pg.wait_for_timeout(300);ck('picking from a folder puts it on the card',E("cards[activeIdx].fk")=='iProR')
    # remove a folder: nothing deleted
    E("jbShelfOpen('off');1");pg.wait_for_timeout(250)
    pg.click('#jbShelfOv [data-sec="f:Goal line"] [data-a="fdel"]');pg.wait_for_timeout(300)
    s=dict((x[0],x) for x in secs());ck('removing a folder sends its formations back',('f:Goal line' not in s) and s['g:21'][2]==10 and sum(x[2] for x in secs())==45,s.get('g:21'))
    # other tabs: defense fronts, and a saved concept + coverage
    E("(function(){customConcepts.push({name:'Mesh rail',asgn:{},routePts:{}});customCoverages.push({name:'Palms',lines:[],d:{}});jbShelfOpen('con')})()");pg.wait_for_timeout(300)
    pg.click('#jbShelfOv [data-a="newfold"]');ask('3rd down');move('Mesh rail','f:3rd down')
    s=dict((x[0],x) for x in secs());ck('Concepts: folder holds a saved concept',s.get('f:3rd down',[0,0,0])[2]==1,s)
    pg.click('#jbShelfOv [data-lt="cov"]');pg.wait_for_timeout(300)
    ck('folders are per tab (Coverages has none yet)',not [x for x in secs() if x[0].startswith('f:')],secs())
    pg.click('#jbShelfOv [data-a="newfold"]');ask('Pressure');move('Palms','f:Pressure')
    s=dict((x[0],x) for x in secs());ck('Coverages: folder holds a saved coverage',s.get('f:Pressure',[0,0,0])[2]==1,s)
    pg.click('#jbShelfOv [data-lt="def"]');pg.wait_for_timeout(300);pg.click('#jbShelfOv [data-a="newfold"]');ask('Base');move('4-3 Over','f:Base')
    s=dict((x[0],x) for x in secs());ck('Defense: a built-in front moves into a folder',s.get('f:Base',[0,0,0])[2]==1,s)
    ck('everything is in his settings',E("JSON.stringify(Object.keys(jbPrefs.lib.fold).sort())")=='["con","cov","def","off"]',E("JSON.stringify(jbPrefs.lib.fold)"))
    ck('Escape closes the Library',(pg.keyboard.press('Escape'),pg.wait_for_timeout(200),J("!document.getElementById('jbShelfOv')"))[2])
    ck('no page errors',not pg.errs,pg.errs[:2]);b.close()
print('ALL PASSED' if not fails else 'FAILS %s'%fails)
