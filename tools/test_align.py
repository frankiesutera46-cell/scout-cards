# Defense auto-alignment to the formations added in December 2026 (jbAlignNewSets), and proof the original sets did not move.
# Usage: python3 tools/test_align.py x [port] [main_build_dir]   (main_build_dir: a build of main with the test hook, optional)
import sys,json
src=open("/home/claude/tools/test_labels.py").read()
SRC=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','@@SITE@@')").split("\nwith sync_playwright() as p:")[0]
exec(SRC.replace('@@SITE@@','/tmp/pdist'))
MAIN=sys.argv[3] if len(sys.argv)>3 else None
FR=['43over','43under','odd','bear','nickel','dime']
GRID="""(function(){var out={},c=JSON.parse(JSON.stringify(cards[activeIdx]));c.opos=null;c.dpos=null;c.mir=false;c.xOff=null;c.xDef=null;c.hideP=null;c._offPreset=null;c._defPreset=null;
  var fks=Object.keys(FORMATIONS).filter(function(k){return !FORMATIONS[k].st&&!FORMATIONS[k].old&&(%s)});
  ['M','L','R'].forEach(function(h){fks.forEach(function(fk){%s.forEach(function(df){c.fk=fk;c.dfk=df;c.hash=h;var d=getDefPlayers(c),o=getOffPlayers(c),r={};
    Object.keys(d).forEach(function(k){r[k]=[d[k].x,d[k].y,d[k].l,d[k].side]});var q={};Object.keys(o).forEach(function(k){q[k]=[o[k].x,o[k].y,o[k].side]});out[fk+'|'+df+'|'+h]={d:r,o:q}})})});return out})()"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);E=lambda s:pg.evaluate("JBF._ev(%s)"%json.dumps(s))
    new=E(GRID%("FORMATIONS[k].al",json.dumps(FR)))
    ck('36 new sets x 6 fronts x 3 hashes lined up',len(new)==36*6*3,len(new))
    close=[];off_field=[];corner=[];safety=[];walk=[]
    for key,v in new.items():
        d=v['d'];o=v['o'];ks=list(d)
        for i in range(len(ks)):
            for j in range(i+1,len(ks)):
                a,b2=d[ks[i]],d[ks[j]]
                if ((a[0]-b2[0])**2+(a[1]-b2[1])**2)**.5<26:close.append((key,ks[i],ks[j]))
        for k in ks:
            if not(27<=d[k][0]<=693):off_field.append((key,k,d[k][0]))
        lt,rt=o['LT'][0],o['RT'][0]
        for ck_,s,t in (('CB1',-1,lt),('CB2',1,rt)):
            det=[q for q in o.values() if q[2] in('wr','te') and q[1]<=o['C'][1]+40 and s*(q[0]-t)>62]
            if det and ck_ in d:
                w=max(det,key=lambda q:s*q[0])[0]
                if abs(d[ck_][0]-w)>1 and 27<w<693:corner.append((key,ck_,d[ck_][0],w))
            if not det and ck_ in d and not(40<=s*(d[ck_][0]-t)<=140) and 27<d[ck_][0]<693:corner.append((key,ck_,'nub',d[ck_][0]))
        if d['FS'][0]<=d['BS'][0]:safety.append(key)
    ck('no two defenders on top of each other',not close,close[:6])
    ck('every defender on the field',not off_field,off_field[:4])
    ck('corners on the widest split receiver, or outside the end man',not corner,corner[:6])
    ck('safeties stay on their own sides',not safety,safety[:4])
    g=lambda fk,df,h='M':new[fk+'|'+df+'|'+h]
    v=g('iProR','43over');ck('I Pro: Sam head up on the tight end',abs(v['d']['S'][0]-v['o']['Y'][0])<=1,(v['d']['S'][0],v['o']['Y'][0]))
    v=g('bunchL','43over');ck('Bunch Lt: Will and Mike apart',abs(v['d']['W'][0]-v['d']['M'][0])>=44,(v['d']['W'][0],v['d']['M'][0]))
    v=g('treyWR','43over');ck('Trey Wing: Mike stays in the box',abs(v['d']['M'][0]-v['o']['C'][0])<=1,(v['d']['M'][0],v['o']['C'][0]))
    v=g('nubR','43over');ck('Trips Nub: Mike walks to #3',v['d']['M'][0]>v['o']['RT'][0],(v['d']['M'][0],v['o']['RT'][0]))
    v=g('nubR','43over');ck('Trips Nub: corner plays outside the nub tight end',40<=v['o']['LT'][0]-v['d']['CB1'][0]<=140,(v['o']['LT'][0],v['d']['CB1'][0]))
    v=g('bunchL','bear');ck('Bear vs Bunch: Mike does not empty the box',abs(v['d']['M'][0]-v['o']['C'][0])<=1,(v['d']['M'][0]))
    v=g('bunchR','nickel');ck('Nickel vs Bunch Rt: nickel back goes to the bunch',v['d']['NB'][0]>v['o']['RT'][0],v['d']['NB'][0])
    v=g('bunchL','nickel');ck('Nickel vs Bunch Lt: Will walks, Mike stays',v['d']['W'][0]<v['o']['LT'][0] and abs(v['d']['M'][0]-v['o']['C'][0])<=1,(v['d']['W'][0],v['d']['M'][0]))
    v=g('flex','43over');ck('Flexbone: Sam and Will over the slot backs',abs(v['d']['S'][0]-v['o']['Y'][0])<=1 and abs(v['d']['W'][0]-v['o']['H'][0])<=1)
    v=g('yoffR','43over');ck('Y-Off: the sniffer does not move the safety into the box',v['d']['FS'][0]>v['o']['RT'][0])
    # a dragged defender still wins
    E("(function(){var c=cards[activeIdx];jbSetOffForm(c,'iProR');jbSetDefFront(c,'43over');c.dpos={S:{x:500,y:200}};render()})()")
    ck('a defender the coach moved stays where he put him',E("(function(){var d=getDefPlayers(cards[activeIdx]);return [d.S.x,d.S.y]})()")==[500,200])
    ck('no page errors',not pg.errs,pg.errs[:2])
    old=E(GRID%("['doubR','doubL','3x1R2','3x1L2','treyR2','treyL2','deuceR2','deuceL2','empty2'].indexOf(k)>=0",json.dumps(FR+['tite'])))
    b.close()
    if MAIN:
        sys.argv[2:3]=[str((int(sys.argv[2]) if len(sys.argv)>2 else 8911)+1)];g2={};exec(SRC.replace('@@SITE@@',MAIN),g2)
        b=p.chromium.launch(args=['--no-sandbox']);pm=g2['start'](b,False)
        was=pm.evaluate("JBF._ev(%s)"%json.dumps(GRID%("['doubR','doubL','3x1R2','3x1L2','treyR2','treyL2','deuceR2','deuceL2','empty2'].indexOf(k)>=0",json.dumps(FR+['tite']))));b.close()
        ck('the 9 original sets line up exactly as before (x 7 fronts x 3 hashes)',len(was)==9*7*3 and json.dumps(was,sort_keys=True)==json.dumps(old,sort_keys=True),len(was))
print('ALL PASSED' if not fails else 'FAILS %s'%fails)
