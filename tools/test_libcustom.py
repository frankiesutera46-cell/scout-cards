# Library is fully his: rename any item (built-in too), rename/move/remove any folder, remove presets and bring them back.
# Usage: python3 tools/test_libcustom.py x [port]. Writes /tmp/libcustom_*.jpg to look at.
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
    tiles=lambda sid:J("Array.prototype.map.call(document.querySelectorAll('#jbShelfOv [data-sec=\"%s\"] .jb-lib-t b'),function(b){return b.textContent})"%sid)
    E("jbShelfOpen('off');1");pg.wait_for_timeout(300)
    def tile(name): return '#jbShelfOv .jb-lib-t:has(.jb-lib-pick b:text-is("%s"))'%name
    # rename a built-in
    pg.click(tile('Doubles Rt')+' [data-a="ren"]');ask('Spread Rt')
    ck('built-in renamed in the Library',tiles('g:10')[0]=='Spread Rt',tiles('g:10'))
    ck('kept with his settings',E("jbPrefs.lib.nm.off.doubR")=='Spread Rt')
    ck('formation menu shows his name',E("document.querySelector('#fSel')?[...document.querySelectorAll('#fSel option')].some(o=>o.textContent==='Spread Rt'):true"))
    pg.click(tile('Spread Rt')+' [data-a="ren"]');ask('')
    ck('blank name goes back to its own',tiles('g:10')[0]=='Doubles Rt',tiles('g:10'))
    # rename a built-in folder, move it, remove it, bring it back
    pg.click('#jbShelfOv [data-sec="g:12"] [data-a="fname"]');ask('Heavy')
    ck('built-in folder renamed',J("document.querySelector('#jbShelfOv [data-sec=\"g:12\"] .jb-lib-tog b').textContent")=='Heavy')
    ids=lambda:[x[0] for x in secs()]
    i0=ids().index('g:12');pg.click('#jbShelfOv [data-sec="g:12"] [data-a="fup"]');pg.wait_for_timeout(250)
    ck('built-in folder moves up',ids().index('g:12')==i0-1,ids())
    pg.click('#jbShelfOv [data-sec="g:12"] [data-a="fup"]');pg.wait_for_timeout(250)
    E("jbShelfOpen('off');1");pg.wait_for_timeout(300)
    ck('order kept after reopening',ids().index('g:12')==i0-2,ids())
    n12=len(tiles('g:12'))
    move('I Pro Rt','s:g:12')
    ck('a formation moves into a built-in folder',ids().count('g:12')==1 and 'I Pro Rt' in tiles('g:12'),tiles('g:12'))
    pg.click('#jbShelfOv [data-sec="g:12"] [data-a="fdel"]');pg.wait_for_timeout(400)
    ck('removed built-in folder is gone',('g:12' not in ids()),ids())
    ck('the one moved in went back home','I Pro Rt' in tiles('g:21'),tiles('g:21'))
    ck('its presets wait in Removed presets',J("document.querySelector('#jbShelfOv [data-sec=\"gone\"] .jb-lib-n').textContent")==str(n12),n12)
    ck('tab count drops by that many',J("document.querySelector('#jbShelfOv [data-lt=\"off\"] span').textContent")==str(45-n12))
    # remove one tile
    pg.click(tile('Trips Lt')+' [data-a="del"]');pg.wait_for_timeout(400)
    ck('a single preset can be removed','Trips Lt' not in tiles('g:10') and J("document.querySelector('#jbShelfOv [data-sec=\"gone\"] .jb-lib-n').textContent")==str(n12+1))
    ck('removed preset leaves the formation menu',E("[...document.querySelectorAll('#fSel option')].every(o=>o.value!=='tripsL')||cards[activeIdx].fk==='tripsL'"))
    pg.click('#jbShelfOv [data-sec="gone"] [data-a="gtog"]');pg.wait_for_timeout(400)
    pg.screenshot(path='/tmp/libcustom_removed.jpg',type='jpeg',quality=75)
    pg.click('#jbShelfOv .jb-lib-gone:has(b:text-is("Trips Lt")) [data-a="restore"]');pg.wait_for_timeout(400)
    ck('Bring back puts it back in its group','Trips Lt' in tiles('g:10'),tiles('g:10'))
    pg.click('#jbShelfOv [data-a="restoreall"]');pg.wait_for_timeout(400)
    ck('Bring all back restores the folder with his name',('g:12' in ids()) and J("document.querySelector('#jbShelfOv [data-sec=\"g:12\"] .jb-lib-tog b').textContent")=='Heavy' and len(tiles('g:12'))==n12)
    ck('no Removed presets section left',J("document.querySelector('#jbShelfOv [data-sec=\"gone\"]')")is None)
    ck('back to 45',sum(x[2] for x in secs())==45)
    # Yours: rename + move only
    # defense tab: rename a front, rename a saved one
    E("_jbShelfTab='def';jbShelfOpen('def');1");pg.wait_for_timeout(300)
    first=J("document.querySelector('#jbShelfOv .jb-lib-t b').textContent")
    pg.click('#jbShelfOv .jb-lib-t [data-a="ren"]');ask('Base')
    ck('front renamed',J("document.querySelector('#jbShelfOv .jb-lib-t b').textContent")=='Base',first)
    E("defPresets.push({name:'My Bear',data:JSON.parse(JSON.stringify({dfk:'43over',dpos:{},cl:null}))});jbShelfOpen('def');1");pg.wait_for_timeout(300)
    pg.click(tile('My Bear')+' [data-a="ren"]');ask('Bear Pinch')
    ck('saved front renamed for real',E("defPresets.some(p=>p.name==='Bear Pinch')&&!defPresets.some(p=>p.name==='My Bear')"))
    ck('Yours has no remove button',J("!document.querySelector('#jbShelfOv [data-sec=\"mine\"] .jb-lib-ftools [data-a=\"fdel\"]')"))
    pg.screenshot(path='/tmp/libcustom_def.jpg',type='jpeg',quality=75)
    errs=E("(window.__errs||[])")
    ck('no page errors',not pg.errs,pg.errs[:2]);b.close()
print('ALL PASSED' if not fails else 'FAILS %s'%fails)
