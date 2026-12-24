# Juice Box Library drawings: every block lands on its man, nothing leaves the card, and a flip mirrors the bends.
# python3 tools/test_libdraw.py x PORT   (needs a build with the JBF._ev hook in /tmp/tdist)
import sys,json
src=open("/home/claude/tools/test_labels.py").read().split("\nwith sync_playwright() as p:")[0]
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/tdist')")
exec(src)
bad=[]
def ok(n,v,x=''):
    print(('ok   ' if v else 'FAIL ')+n,'' if v else x)
    if not v:bad.append(n)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);J=lambda s:json.loads(pg.evaluate("s=>JBF._ev(s)","JSON.stringify("+s+")"))
    ok('39 plays, ids unique',J("[JB_LIB.length,Object.keys(JB_LIB.reduce(function(a,d){a[d.id]=1;return a},{})).length]")==[39,39])
    ok('notes stay between the yard numbers',J("JB_LIB.filter(function(d){return d.notes.length>80}).map(function(d){return d.n})")==[])
    for m in('scout','playdesign'):
        for v in('def','off'):
            J("(appMode='%s',viewPerspective='%s',1)"%(m,v))
            r=J("""JB_LIB.reduce(function(o,d){var c=jbLibCard(d),f=getCurDefPlayers(c),q=getCurOffPlayers(c);
              Object.keys(c.routePts).forEach(function(k){var P=c.routePts[k],s=f[k]||q[k];if(Math.hypot(P[0].x-s.x,P[0].y-s.y)>1)o.push(d.n+' '+k+' start');
                P.forEach(function(t){if(t.x<SL||t.x>SR)o.push(d.n+' '+k+' off card')});
                var a=(d.o||{})[k];if(a&&a.b){var e=P[P.length-1];if(!f[a.b]||Math.hypot(e.x-f[a.b].x,e.y-f[a.b].y)>22)o.push(d.n+' '+k+' misses '+a.b)}});return o},[])""")
            ok(m+' '+v+': lines start on the player, stay on the card and reach their man',r==[],r[:5])
            r=J("""JB_LIB.reduce(function(o,d){var c=jbLibCard(d),x=JSON.parse(JSON.stringify(c));jbFlipCard(x);syncRouteSpace(x);
              Object.keys(c.routeCurves||{}).forEach(function(k){Object.keys(c.routeCurves[k]).forEach(function(j){if(Math.abs(c.routeCurves[k][j].b+x.routeCurves[k][j].b)>1e-6)o.push(d.n+' '+k)})});
              var f=getCurOffPlayers(x);Object.keys(x.routePts).forEach(function(k){var s=f[k]||getCurDefPlayers(x)[k];if(Math.hypot(x.routePts[k][0].x-s.x,x.routePts[k][0].y-s.y)>1.5)o.push(d.n+' '+k+' start')});return o},[])""")
            ok(m+' '+v+': a flip mirrors the bends and the players',r==[],r[:5])
    b.close()
srv.shutdown();print('ALL PASSED' if not bad else 'FAILS %s'%bad)
