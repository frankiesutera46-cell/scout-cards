# Saves: long decimals trimmed in the cloud copy (drawings look the same), and spaced out in bigger libraries.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0]
exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);J=lambda e:pg.evaluate(e)
    E=lambda s:J("JBF._ev(%s)"%json.dumps(s))
    r=E("JSON.stringify(jbRoundPayload({a:376.44268798828125,b:0.3333333,c:12,d:'x1.23456',e:[1.23456,1734470000000,-48.06],f:{x:590-347.84268,y:0.25}}))")
    ck('positions keep a tenth, small numbers keep 3 places, whole numbers and text untouched',r=='{"a":376.4,"b":0.333,"c":12,"d":"x1.23456","e":[1.235,1734470000000,-48.1],"f":{"x":242.2,"y":0.25}}',r)
    # make the demo cards messy like real dragging (long floats), then compare drawings before/after trimming
    E("""(function(){var c=JSON.parse(JSON.stringify(cards[0]));c.id=777;var r=function(a,b){return a+Math.random()*(b-a)};
      c.opos={};c.dpos={};['C','LG','RG','LT','RT','Q','R','X','Y','Z','H'].forEach(function(k){c.opos[k]={x:r(80,670),y:r(300,420)}});['E1','T','N','E2','W','M','S','CB1','CB2','FS','BS'].forEach(function(k){c.dpos[k]={x:r(60,690),y:r(150,290)}});
      c.oposOff=JSON.parse(JSON.stringify(c.opos));c.dposOff=JSON.parse(JSON.stringify(c.dpos));
      c.lines=[];for(var i=0;i<8;i++){var pts=[];for(var j=0;j<4;j++)pts.push({x:r(80,670),y:r(100,420)});c.lines.push({type:'line',pts:pts,color:'#111'})}
      cards.push(c);render();return 1})()""")
    E("cards.forEach(function(c){['opos','dpos'].forEach(function(k){var st=c[k];if(st)Object.keys(st).forEach(function(q){if(st[q]){st[q].x+=0.123456789;st[q].y-=0.0412345678}})});(c.lines||[]).forEach(function(l){if(typeof l.x1==='number'){l.x1+=0.3141592;l.y1+=0.2718281}})});render();1")
    full=E("JSON.stringify(buildSavePayload()).length");trim=E("JSON.stringify(jbRoundPayload(buildSavePayload())).length")
    ck('the saved copy is much smaller (%d -> %d characters)'%(full,trim),trim<full*0.85,[full,trim])
    diffs=J("""(async()=>{var out=[];var cs=JBF._ev('cards');for(var i=0;i<cs.length;i++){
      var a=JBF._ev('buildFullSVG(cards['+i+'])'),bb=JBF._ev('(function(){var x=jbRoundPayload({c:cards['+i+']}).c;return buildFullSVG(x)})()');
      var px=async function(svg){var im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await im.decode();var c=document.createElement('canvas');c.width=600;c.height=Math.round(600*im.height/im.width);var g=c.getContext('2d');g.drawImage(im,0,0,c.width,c.height);return [g.getImageData(0,0,c.width,c.height).data,c.width*c.height]};
      var A=await px(a),B=await px(bb),n=0;for(var k=0;k<A[0].length;k+=4){if(Math.abs(A[0][k]-B[0][k])+Math.abs(A[0][k+1]-B[0][k+1])+Math.abs(A[0][k+2]-B[0][k+2])>60)n++}
      out.push(+(100*n/A[1]).toFixed(3))}return out})()""")
    ck('every card looks the same after trimming (pixels that change noticeably, %)',max(diffs)<0.2,diffs)
    d=E("[ (jbSigLen=50000,jbLastWrite=Date.now(),jbSaveDelay()), (jbSigLen=150000,jbLastWrite=Date.now(),jbSaveDelay()), (jbSigLen=500000,jbLastWrite=Date.now(),jbSaveDelay()), (jbSigLen=500000,jbLastWrite=Date.now()-31000,jbSaveDelay()) ]")
    ck('save spacing: small 2 s, mid 10 s, big 30 s while drawing, 2 s once 30 s have passed',d[0]==2000 and 9900<=d[1]<=10000 and 29900<=d[2]<=30000 and d[3]==2000,d)
    # a fake account: what goes to the cloud, and a second save with no change writes nothing
    E("""window.__w=[];var fake={from:function(){var q={select:function(){return q},eq:function(){return q},limit:function(){return Promise.resolve({data:[{id:1}]})},
      update:function(o){window.__w.push(o.cards_data);return {eq:function(){return Promise.resolve({error:null})}}}};return q}};
      supabase=fake;currentUser={id:'u1'};demoMode=false;cloudLoaded=true;jbSavedSig=null;jbCloudCount=jbCountCards(games);jbTeamView=null;jbTF=null;jbOwnStash=null;
      window.JBAccess={canEdit:function(){return true}};saveToCloud();1""")
    pg.wait_for_timeout(500)
    w=J("window.__w.length");s1=J("JSON.stringify(window.__w[0]||{})")
    ck('a save sends the trimmed copy',w==1 and not __import__('re').search(r'\d+\.\d{4,}',s1),__import__('re').findall(r'\d+\.\d{4,}',s1)[:5])
    E("saveToCloud();1");pg.wait_for_timeout(400)
    ck('saving again with no change sends nothing',J("window.__w.length")==1,J("window.__w.length"))
    ck('no page errors',not pg.errs,pg.errs)
    b.close()
print('FAILS',fails);srv.shutdown()
