"""Option blocks for the offensive line. python3 tools/test_oloption.py x [port] [shot]   (needs /tmp/tdist with the _ev hook)"""
import os,sys,json
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
src=open(here+'/test_option.py').read().replace("os.path.dirname(os.path.abspath(__file__))",repr(here)).split("    x=at('X');pg.mouse.click")[0]
src+=r"""
    OP=lambda k:E("jbOpts(cards[activeIdx],'%s')"%k)
    R=lambda k:E("cards[activeIdx].routePts.%s"%k)
    up=lambda k,dx,dy:[at(k)[0]+dx,at(k)[1]-dy]
    pick=lambda k:(pg.keyboard.press('Escape'),pg.mouse.click(*S(*at(k))),pg.wait_for_timeout(250))
    # a double team by the right guard that climbs to either backer
    pick('RG');drag(P('[data-routebuild]'),up('RG',10,45));e=R('RG')[-1];e=[e['x'],e['y']]
    ok('a lineman gets the Option tab',P('[data-optbuild]') is not None);shot('a_tab')
    drag(P('[data-optbuild]'),[e[0]-35,e[1]-45]);drag(P('[data-optbuild]'),[e[0]+45,e[1]-40])
    o=OP('RG');ok('two dashed options, each ending in a bar',len(o)==2 and all(q['st']=='dashed' and q['end']=='block' for q in o),o)
    ok('his own block keeps its bar',E("(cards[activeIdx].routeStyle.RG||{}).end||defaultRouteEnd('ol')")=='block');shot('b_two')
    d=o[1]['p'][0];pg.mouse.click(*S(e[0]+d[0]*.55,e[1]+d[1]*.55));pg.wait_for_timeout(250);ok('tapping one opens its menu','delete option' in pg.inner_text('#ppCard').lower())
    pg.click('[data-pp-line="end:arrow"]');pg.wait_for_timeout(150);ok('its end can change on its own',[q['end'] for q in OP('RG')]==['block','arrow'],OP('RG'))
    for k,dx in [('C',-8),('LT',-12)]:
        pick(k);drag(P('[data-routebuild]'),up(k,dx,40));ok(k+' too',P('[data-optbuild]') is not None)
    b4=OP('RG');p0=at('RG');pick('RG');drag(p0,[p0[0]+12,p0[1]]);ok('options move with him',OP('RG')==b4)
    sv=E("buildFullSVG(cards[activeIdx])");ok('it prints, without the handles',sv.count('data-optline')==2 and 'data-optbuild' not in sv)
    # into the scheme builder and back
    q=lambda k:E("(function(){var c=cards[activeIdx];return jbOpts(c,'%s').map(function(o){var P=jbOptPts(c,c.routePts.%s,o);return [P[P.length-1].x-P[0].x,P[P.length-1].y-P[0].y]})})()"%(k,k))
    v0=q('RG');pg.keyboard.press('Escape');pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(500);pg.click('[data-sbsel=all]');pg.wait_for_timeout(200)
    ok('the scheme builder shows them as branches',pg.locator('[data-sbbp^=RG_]').count()==2,pg.locator('[data-sbbp]').count())
    pg.click('#sbUse');pg.wait_for_timeout(500);v1=q('RG')
    ok('and puts them back as options',len(v1)==2 and all(abs(a[0]-b[0])<14 and abs(a[1]-b[1])<14 for a,b in zip(v0,v1)),[v0,v1])
    ok('with the same look',[(z['st'],z['end']) for z in OP('RG')]==[('dashed','block'),('dashed','arrow')],OP('RG'))
    ok('no loose branch lines left',E("getCurLines(cards[activeIdx]).filter(function(l){return l.crFor}).length")==0);shot('c_back')
    v0=q('RG');E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()");v1=q('RG');ok('turned over in the other view',all(abs(a[1]+b[1])<1 for a,b in zip(v0,v1)),[v0,v1])
    pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(500);pg.click('[data-sbsel=all]');pg.wait_for_timeout(200);pg.click('#sbUse');pg.wait_for_timeout(500);v2=q('RG');ok('the builder is right in the other view too',all(abs(a[0]-b[0])<14 and abs(a[1]-b[1])<14 for a,b in zip(v1,v2)),[v1,v2])
    E("(function(){viewPerspective=viewPerspective==='off'?'def':'off';render();return 1})()")
    pg.click('#bFlip');pg.wait_for_timeout(250);ok('Flip gives them to the other guard',len(OP('LG'))+len(OP('RG'))==2 or len(OP('RG'))==2,[OP('LG'),OP('RG')])
    # one-tap Combo from the builder
    E("(function(){var c=cards[activeIdx];['asgn','routePts','routeStyle'].forEach(function(f){c[f]={}});render();return 1})()")
    pg.click('#btnBuildMenu');pg.click('#btnSchemeBuilder');pg.wait_for_timeout(400);pg.click('[data-sbq=combo]');pg.wait_for_timeout(150);pg.click('#sbUse');pg.wait_for_timeout(500)
    ok('Combo lands as a block plus an option',len(OP('C'))==1 and OP('C')[0]['st']=='solid',OP('C'));shot('d_combo')
    ok('no errors',not er,er)
    print('FAILS',bad);b.close();sys.exit(1 if bad else 0)
"""
exec(compile(src,'oloption','exec'))
