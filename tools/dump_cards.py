# Dump every demo card's drawing (card export in both views, Play Designer export, Play sheet drawing) as text.
# usage: dump_cards.py <dist> <port> <out.json>
import sys,json
DUMPTO=sys.argv[3]
src=open("/home/claude/tools/test_labels.py").read().split("\nwith sync_playwright() as p:")[0]
exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1280,'height':800},service_workers='block')
    ctx.add_init_script("(function(){var s=12345;Math.random=function(){s=(s*1103515245+12345)%2147483648;return s/2147483648}})();try{localStorage.setItem('v2libCollapsed','1')}catch(e){}")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS))
    pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/cdnjs.cloudflare.com/**',lambda r:r.fulfill(status=200,body=''))
    pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(1000)
    out=pg.evaluate("""()=>{var o={},keep=JBF.view();
      JBF.games().forEach(function(g,gi){(g.cards||[]).concat(g.playDesigns||[]).forEach(function(c0,ci){
        ['def','off'].forEach(function(v){['M','L','RM'].forEach(function(h){['hs','nfl','blank'].forEach(function(ft){
          var c=JSON.parse(JSON.stringify(c0));c.hash=h;c.fieldType=ft;JBF.view(v);
          var k=gi+'.'+ci+'.'+v+'.'+h+'.'+ft;
          o[k+'.card']=JBF.svg(c,false);o[k+'.pd']=JBF.svg(JSON.parse(JSON.stringify(c)),true);o[k+'.sheet']=JBF.sheetSvg(JSON.parse(JSON.stringify(c)));
        })})})})});JBF.view(keep);return o}""")
    DUMPTO=sys.argv[3]
    json.dump(out,open(DUMPTO,'w'));print(len(out),'drawings',sum(len(v) for v in out.values())//1000,'KB','errors',errs)
    b.close()
srv.shutdown()
