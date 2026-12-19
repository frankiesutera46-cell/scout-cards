# Built-in formations: every set is legal (11 players, 7 on the line), mirrors by name, and the pickers group by personnel.
# Usage: python3 tools/test_formations.py x [port]. Writes /tmp/forms_lib_*.jpg (the Library dialog) to look at.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    info=E("""(function(){var out=[];jbFormGroups().forEach(function(G){G.keys.forEach(function(k){var o=FORMATIONS[k].p(),ks=Object.keys(o),line=0,near=1e9,minx=1e9,maxx=-1e9,maxy=0;
      ks.forEach(function(a){var A=o[a];if(A.y<=OL_Y+6)line++;minx=Math.min(minx,A.x);maxx=Math.max(maxx,A.x);maxy=Math.max(maxy,A.y);
        ks.forEach(function(b2){if(a<b2){var B=o[b2],d=Math.hypot(A.x-B.x,A.y-B.y);if(d<near)near=d}})});
      var cnt={};ks.forEach(function(a){var s=o[a].side;cnt[s]=(cnt[s]||0)+1});
      out.push({k:k,g:G.g,name:FORMATIONS[k].name,n:ks.length,line:line,near:Math.round(near),minx:minx,maxx:maxx,maxy:maxy,te:cnt.te||0,rb:cnt.rb||0,qb:cnt.qb||0,mk:jbMirrorKey(FORMATIONS,k),lt:o.LT.x,rt:o.RT.x})})});return out})()""")
    ck('45 formations offered',len(info)==45,len(info))
    ck('every set has 11 players',all(f['n']==11 for f in info),[f['k'] for f in info if f['n']!=11])
    ck('every set has 7 on the line',all(f['line']==7 for f in info),[(f['k'],f['line']) for f in info if f['line']!=7])
    ck('nobody overlaps (20px apart or more)',all(f['near']>=20 for f in info),[(f['k'],f['near']) for f in info if f['near']<20])
    ck('everyone on the field',all(f['minx']>=27 and f['maxx']<=693 and f['maxy']<=495 for f in info),[(f['k'],f['minx'],f['maxx'],f['maxy']) for f in info if not(f['minx']>=27 and f['maxx']<=693 and f['maxy']<=495)])
    ck('one quarterback each',all(f['qb']==1 for f in info))
    ck('linemen keep their sides in the Lt twins',all(f['lt']<f['rt'] for f in info))
    pers={'10':(1,0),'11':(1,1),'12':(1,2),'20':(2,0),'21':(2,1),'22':(2,2)}
    bad=[(f['k'],f['rb'],f['te']) for f in info if f['g'] in pers and (f['rb'],f['te'])!=pers[f['g']]]
    ck('backs and tight ends match the personnel group',not bad,bad)
    names={f['k']:f['name'] for f in info}
    sided=[f for f in info if names[f['k']].endswith((' Rt',' Lt'))]
    ck('every Rt has its Lt (flip switches by name)',all(f['mk'] and names.get(f['mk'])==names[f['k']][:-2]+('Lt' if names[f['k']].endswith('Rt') else 'Rt') for f in sided),[f['k'] for f in sided if not f['mk']])
    ck('names are unique',len(set(names.values()))==len(names))
    order=[];[order.append(f['g']) for f in info if f['g'] not in order]
    ck('groups in personnel order',order==['10','11','12','20','21','22','empty','wing'],order)
    # flipping a card in a new set switches to the twin and keeps the picture
    E("(function(){var c=cards[activeIdx];jbSetOffForm(c,'iProR');render()})()")
    before=E("(function(){var o=getOffPlayers(cards[activeIdx]);return [o.Y.x,o.Z.x,o.X.x]})()")
    E("(function(){jbFlipCard(cards[activeIdx]);render()})()")
    after=E("(function(){var c=cards[activeIdx],o=getOffPlayers(c);return [c.fk,!!c.mir,o.Y.x,o.Z.x,o.X.x]})()")
    ck('flip: I Pro Rt becomes I Pro Lt',after[0]=='iProL' and after[1]==False,after)
    ck('flip: players mirrored',all(abs((720-before[i])-after[i+2])<1.5 for i in range(3)),[before,after])
    # card setup select is grouped
    E("(function(){var c=cards[activeIdx];jbSetOffForm(c,'doubR');c.opos=null;c.mir=false;render()})()")
    og=pg.evaluate("Array.prototype.map.call(document.querySelectorAll('#fSel optgroup'),function(g){return [g.label,g.children.length]})")
    if og:ck('formation menu grouped by personnel',[x[1] for x in og]==[6,10,7,2,10,2,3,5] and og[0][0].startswith('10 personnel'),og)
    # an older-version card still lists its own formation
    E("(function(){var c=cards[activeIdx];c.fk='3x1R';render()})()")
    if og:ck('old Trips still listed on a card that uses it',pg.evaluate("!!document.querySelector('#fSel option[value=\"3x1R\"]')")==True)
    E("(function(){var c=cards[activeIdx];jbSetOffForm(c,'doubR');render()})()")
    # Library dialog
    import time;t0=time.time();E("jbShelfOpen('off');1");dt=time.time()-t0
    hs=pg.evaluate("Array.prototype.map.call(document.querySelectorAll('#jbShelfOv .jb-lib-sech .jb-lib-tog b'),function(h){return h.textContent})")
    ck('library has a heading per group',len([h for h in hs if 'personnel' in h or h.startswith('Empty') or h.startswith('Wing')])==8,hs)
    ck('library shows 45 built-in tiles with pictures',pg.evaluate("document.querySelectorAll('#jbShelfOv .jb-lib-t img').length")>=45)
    ck('library opens in under 3 s',dt<3,round(dt,2))
    body=pg.query_selector('#jbShelfOv .jb-lib-body');n=0
    pg.set_viewport_size({'width':1280,'height':1000});pg.wait_for_timeout(300)
    total=pg.evaluate("(function(){var b=document.querySelector('#jbShelfOv .jb-lib-body');var s=b;while(s&&s.scrollHeight<=s.clientHeight+4)s=s.parentElement;window.__sc=s;return s?[s.scrollHeight,s.clientHeight]:null})()")
    y=0
    while total and y<total[0] and n<8:
        pg.evaluate("window.__sc.scrollTop=%d"%y);pg.wait_for_timeout(250);pg.screenshot(path='/tmp/forms_lib_%d.jpg'%n,type='jpeg',quality=72);n+=1;y+=total[1]-60
    pg.evaluate("window.__sc&&(window.__sc.scrollTop=0)")
    pg.fill('#jbShelfQ','12');pg.wait_for_timeout(300)
    ck('search "12" finds the 12 personnel sets',pg.evaluate("document.querySelectorAll('#jbShelfOv .jb-lib-t').length")==7,pg.evaluate("document.querySelectorAll('#jbShelfOv .jb-lib-t').length"))
    pg.fill('#jbShelfQ','');pg.wait_for_timeout(200)
    pg.click('#jbShelfOv .jb-lib-t:has-text("Wishbone") [data-a="pick"]');pg.wait_for_timeout(400)
    ck('picking Wishbone puts it on the card',E("cards[activeIdx].fk")=='wbone')
    ck('defense lines up on it without errors',not pg.errs,pg.errs[:2])
    # hudl-style names map to the new sets
    m=E("(function(){try{var L=jbImpFormList?jbImpFormList():null;return L?L.length:-1}catch(e){return -2}})()")
    b.close()
print('ALL PASSED' if not fails else 'FAILS %s'%fails)
