# A route line starts on the edge of the player's marker (oval, circle, center's square) at every angle, with no gap.
# Usage: python3 tools/test_routestart.py x [port]
import sys,json,math,re
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0];exec(src)
SET="""(function(){var c=cards[activeIdx];c.asgn={};c.routePts={};c.routeCurves={};c.routeStyle={};c.routeSegStyle={};c.lines=[];c.textBoxes=[];c.opos=null;c.mir=false;c.hash='M';c.pShape={};
 jbSetOffForm(c,'doubR');jbSetDefFront(c,'none');c.oShape=%s;var o=getOffPlayers(c),k=%s,p=o[k];c.asgn[k]='custom';
 c.routePts[k]=[{x:p.x,y:p.y}].concat(%s.map(function(a){return{x:p.x+a[0],y:p.y+a[1]}}));%s
 selPlayer=null;render();var e=document.querySelector('#fSvg path[data-route="'+k+'"]');return {d:e?e.getAttribute('d'):null,x:p.x,y:p.y}})()"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    def go(shape,key,legs,extra=''):
        r=E(SET%(shape,json.dumps(key),json.dumps(legs),extra));n=[float(v) for v in re.findall(r'-?\d+\.?\d*',r['d'])];return n[0]-r['x'],n[1]-r['y'],n
    def edge(dx,dy,a,b_,sq=False):  # 1.0 = exactly on the outline
        return max(abs(dx)/a,abs(dy)/b_) if sq else math.sqrt(dx*dx/(a*a)+dy*dy/(b_*b_))
    for nm,shape,a,b_ in (('oval','null',12,9),('circle',"'circle'",11,11)):
        worst=0;off=0
        for deg in range(0,360,15):
            t=math.radians(deg);dx,dy,_=go(shape,'Z',[[90*math.cos(t),90*math.sin(t)]])
            e=edge(dx,dy,a,b_);worst=max(worst,abs(1-e));off=max(off,abs(math.atan2(dy,dx)-math.atan2(math.sin(t),math.cos(t)))%(2*math.pi))
        ck('%s: line starts on the outline at all 24 angles'%nm,worst<0.09,round(worst,3))
    dx,dy,_=go('null','X',[[0,-90]]);ck('oval, straight up: starts at the top of the oval (was 11px up, 2px off it)',abs(dy+8.5)<0.3 and abs(dx)<0.1,(dx,dy))
    # a short first step that ends inside the marker: the line leaves from the side it heads to
    dx,dy,n=go('null','Z',[[-5,-7],[-120,-38]]);ck('short first step: starts on the outline',abs(1-edge(dx,dy,12,9))<0.09,(round(dx,1),round(dy,1)))
    ck('short first step: starts on the leg that leaves the marker, not past it',dx<-5 and dx>-9 and abs((dy+7)/(dx+5)-(-31/-115))<0.03,(round(dx,1),round(dy,1)))
    ck('short first step: the far end is where it was',abs(n[-2]-(E("getOffPlayers(cards[activeIdx]).Z.x")-120))<12)
    dx,dy,_=go('null','C',[[0,-40]]);ck('center: starts on the top of the square',abs(dy+9.5)<0.3,(dx,dy))
    dx,dy,_=go('null','C',[[40,-40]]);ck('center, diagonal: starts on the square corner area',abs(1-edge(dx,dy,10,10,True))<0.09,(dx,dy))
    dx,dy,_=go("'letters'",'Z',[[0,-90]]);ck('letters look: unchanged (11px clear of the letter)',abs(dy+11)<0.2,(dx,dy))
    dx,dy,_=go('null','Z',[[0,-90]],"c.pShape={Z:'letter'};");ck('one player as a letter: unchanged',abs(dy+11)<0.2,(dx,dy))
    dx,dy,_=go('null','Z',[[-60,-60],[-120,-60]],"c.routeCurves={Z:{0:{a:0,b:0.3}}};");ck('curved first leg: starts on the outline',abs(1-edge(dx,dy,12,9))<0.09,(dx,dy))
    dx,dy,n=go('null','Z',[[-5,-7],[-120,-38]],"c.routeCurves={Z:{1:{a:0,b:0.2}}};");ck('curved later leg keeps its bend number (no legs dropped)',' Q ' in E("document.querySelector('#fSvg path[data-route=\"Z\"]').getAttribute('d')") and abs(1-edge(dx,dy,12,9))<0.09)
    ck('no page errors',not pg.errs,pg.errs[:2]);b.close()
print('ALL PASSED' if not fails else 'FAILS %s'%fails)
