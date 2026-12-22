"""Copy play to the clipboard and the Google Slides steps. python3 tools/test_copyplay.py x [port] [shot prefix]"""
import os,sys
here=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(here+'/test_sheetone.py').read().split("with sync_playwright() as p:")[0])
bad=[]
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,'' if c else x);bad.append(n) if not c else None
READ="""async()=>{const it=await navigator.clipboard.read();const b=await it[0].getType('image/png');const m=await createImageBitmap(b);
 const c=document.createElement('canvas');c.width=m.width;c.height=m.height;const x=c.getContext('2d');x.drawImage(m,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let k=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]<200)k++;return [m.width,m.height,k]}"""
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1280,'height':850},service_workers='block',permissions=['clipboard-read','clipboard-write'])
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS))
    pg.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    pg.route('**/*.supabase.co/**',lambda r:r.abort());pg.route('**/*posthog*/**',lambda r:r.abort())
    pg.goto(f'http://127.0.0.1:{PORT}/',wait_until='networkidle');pg.evaluate("location.search='?demo'");pg.wait_for_load_state('networkidle');pg.wait_for_timeout(900)
    J=pg.evaluate;shot=lambda n:pg.screenshot(path=f'{sys.argv[3]}{n}.png') if len(sys.argv)>3 else None
    menu=lambda:(pg.click('#btnExportMenu'),pg.wait_for_timeout(150))
    toast=lambda:J("(document.getElementById('appToast')||{}).textContent||''")
    menu();shot('menu');pg.click('#btnCopyPlay');pg.wait_for_function("/copied/.test((document.getElementById('appToast')||{}).textContent||'')",timeout=15000)
    w,h,k=J(READ);ok('the card is on the clipboard, sharp enough for a slide',w==2160 and h>=1500,[w,h]);ok('it is the drawn play, not a blank',k>3000,k)
    ok('the menu closed',not pg.is_visible('#btnCopyPlay'))
    J("window._w=navigator.clipboard.write.bind(navigator.clipboard);navigator.clipboard.write=()=>Promise.reject(new DOMException('no','NotAllowedError'));0")
    menu();pg.click('#btnCopyPlay');pg.wait_for_timeout(900);ok('a blocked copy says so',"Couldn't copy" in toast(),toast())
    J("window._ci=window.ClipboardItem;delete window.ClipboardItem;window.ClipboardItem=undefined;0")
    menu();pg.click('#btnCopyPlay');pg.wait_for_timeout(500);ok('an old browser is pointed to PNG','PNG' in toast(),toast())
    J("navigator.clipboard.write=window._w;window.ClipboardItem=window._ci;0")
    ok('the Playbook can copy a picture too',J("JBF.copyPicture(()=>new Promise(r=>{const c=document.createElement('canvas');c.width=c.height=40;c.toBlob(r)}))")=='copied' and J(READ)[0]==40)
    menu();pg.click('#btnGSlides');pg.wait_for_selector('#jbGsOv');pg.wait_for_timeout(200);shot('steps')
    pg.click('#jbGsOv [data-pxbare="1"]');ok('slide choice works here',J("localStorage.getItem('jbPptxBare')")=='1')
    with pg.expect_download(timeout=60000) as d: pg.click('#jbGsOv [data-a=one]')
    ok('saves a PowerPoint file',d.value.suggested_filename.endswith('.pptx'),d.value.suggested_filename);pg.wait_for_timeout(300);ok('the window says it saved',pg.is_visible('#jbGsOv') and 'Saved' in pg.inner_text('.jb-gs-msg'),pg.inner_text('.jb-gs-msg'));shot('saved')
    ok('only the slide choice is purple, never a save button',J("[].map.call(document.querySelectorAll('.jb-gs-row .jb-pri,.jb-gs-row .on'),b=>b.textContent)")==['Play card only'])
    from pptx import Presentation
    for bare in (0,1):
        pg.click(f'#jbGsOv [data-pxbare="{bare}"]')
        with pg.expect_download(timeout=60000) as d2: pg.click('#jbGsOv [data-a=all]')
        pg.wait_for_timeout(200);P=Presentation(d2.value.path());S=P.slides[0].shapes;F=[x for x in S if x.name=='Field'][0];C=[x for x in S if x.name=='Offense C'][0];E=914400
        d2.value.save_as(f'/tmp/gs{bare}.pptx')
        ok(f'slides are the size of a Google deck ({bare})',[P.slide_width,P.slide_height]==[9144000,5143500],[P.slide_width,P.slide_height])
        ok(f'the field and the ball line up ({bare})',abs((C.left+C.width/2-F.left)/F.width-.5)<.01 and F.top+F.height<=P.slide_height and F.left+F.width<=P.slide_width,[(C.left+C.width/2-F.left)/F.width])
    print('size',os.path.getsize(d2.value.path())//1024,'KB for 3 cards');pg.wait_for_timeout(200)
    pg.click('#jbGsOv [data-a=pick]');ok('Pick cards opens',pg.is_visible('#jbPick') and 'google slides' in pg.inner_text('#jbPick [data-p=pptx]').lower() and not pg.query_selector('#jbGsOv'));pg.click('#jbPick [data-p=close]')
    menu();pg.click('#btnGSlides');pg.keyboard.press('Escape');ok('Escape closes it',not pg.query_selector('#jbGsOv'))
    pg.set_viewport_size({'width':390,'height':800});J("document.getElementById('btnGSlides').click()");pg.wait_for_timeout(300)
    ok('fits a phone',J("(()=>{const r=document.querySelector('.jb-gs').getBoundingClientRect();return r.left>=0&&r.right<=390})()"));shot('phone')
    # a play open in the Playbook (here from a view-only link), with its picture stored elsewhere as a .jpg
    import io,json
    from PIL import Image
    im=Image.new('RGB',(640,460),'white');im.paste((0,0,0),(100,100,300,300));f=io.BytesIO();im.save(f,'JPEG')
    share={'kind':'playbook','side':'off','calls':[],'ocalls':[{'name':'Dagger','front':'Trips Rt','coverage':'Dagger','type':'Pass','us':['https://example.com/a.jpg']}]}
    v=ctx.new_page();v.on('pageerror',lambda e:errs.append(str(e)))
    v.route('**/fonts.googleapis.com/**',lambda r:r.fulfill(status=200,content_type='text/css',body=CSS));v.route('**/cdn.jsdelivr.net/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=SUPA))
    v.route('**/*posthog*/**',lambda r:r.abort());v.route('**/example.com/**',lambda r:r.fulfill(status=200,content_type='image/jpeg',headers={'Access-Control-Allow-Origin':'*'},body=f.getvalue()))
    v.route('**/*.supabase.co/**',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps({'data':share})) if '/rest/v1/shares' in r.request.url else r.abort())
    v.goto(f'http://127.0.0.1:{PORT}/?playbook=abc',wait_until='networkidle');v.bring_to_front();v.wait_for_timeout(900)
    v.click('.pbk-card [data-act=open], .pbk-card[data-act=open]');v.click('[data-act=exp]');v.wait_for_timeout(150)
    if len(sys.argv)>3: v.screenshot(path=sys.argv[3]+'pb.png')
    v.click('[data-act=expdo][data-v^="copy|"]');v.wait_for_timeout(1200);w,h,k=v.evaluate(READ);ok('Copy picture in the Playbook copies that play',[w,h]==[640,460] and k>30000,[w,h,k])
    ok('no errors',not errs,errs);b.close()
sys.exit(1 if bad else 0)
