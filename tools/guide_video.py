# Silent, captioned how-to videos for /guides, recorded from the demo.
# python3 guide_video.py <name> [<name>...]   -> /home/claude/gv/<name>.mp4
import sys,os,json,time,base64,subprocess,shutil,threading,math
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("device_scale_factor=1","device_scale_factor=2").replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").replace("localStorage.setItem('v2libCollapsed','1');","localStorage.setItem('v2libCollapsed','0');").split("\nwith sync_playwright() as p:")[0]
sys.argv=[sys.argv[0],'x','35'+str(os.getpid()%900+100)]+sys.argv[1:]
NAMES=sys.argv[3:]
exec(src)
W,H=1280,800
OUT='/home/claude/gv'
CURSOR="""(()=>{if(document.getElementById('__cur'))return;var c=document.createElement('div');c.id='__cur';
c.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
c.style.cssText='position:fixed;left:-50px;top:-50px;z-index:2147483647;pointer-events:none;transform:translate(-3px,-2px);transition:none';
document.documentElement.appendChild(c);
var r=document.createElement('div');r.id='__rip';r.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #8b5cf6;opacity:0';document.documentElement.appendChild(r);
addEventListener('mousemove',function(e){c.style.left=e.clientX+'px';c.style.top=e.clientY+'px'},true);
addEventListener('mousedown',function(e){r.style.left=e.clientX+'px';r.style.top=e.clientY+'px';r.animate([{opacity:.9,transform:'scale(.4)'},{opacity:0,transform:'scale(1.3)'}],{duration:450})},true);
var tk=document.createElement('div');tk.id='__tick';tk.style.cssText='position:fixed;right:0;bottom:0;width:2px;height:2px;z-index:2147483647;pointer-events:none;background:#101010';document.documentElement.appendChild(tk);
var st=document.createElement('style');st.textContent='.demo-banner,#demoBanner{display:none!important}';document.head.appendChild(st);
[].forEach.call(document.querySelectorAll('body *'),function(e){var r=e.getBoundingClientRect();if(r.height>0&&r.height<60&&r.top<40&&/You.re in Demo Mode/.test(e.textContent)){var t=e;while(t.parentElement&&t.parentElement.getBoundingClientRect().height<60)t=t.parentElement;t.style.display='none'}});
})()"""
class Rec:
    def __init__(s,pg,name):
        s.pg=pg;s.name=name;s.dir=f'{OUT}/{name}_frames';shutil.rmtree(s.dir,ignore_errors=True);os.makedirs(s.dir)
        s.frames=[];s.caps=[];s.cdp=pg.context.new_cdp_session(pg);s.t0=None;s.mx,s.my=W/2,H/2
        s.cdp.on('Page.screencastFrame',s.onframe)
    def onframe(s,ev):
        t=time.time()
        if s.t0 is None:s.t0=t
        fn=f'{s.dir}/{len(s.frames):05d}.jpg';open(fn,'wb').write(base64.b64decode(ev['data']));s.frames.append((t-s.t0,fn))
        try:s.cdp.send('Page.screencastFrameAck',{'sessionId':ev['sessionId']})
        except Exception:pass
    def start(s):
        s.pg.evaluate(CURSOR);s.pg.mouse.move(s.mx,s.my)
        s.cdp.send('Page.startScreencast',{'format':'jpeg','quality':92,'maxWidth':W,'maxHeight':H,'everyNthFrame':1});s.wait(0.6)
    def now(s):return (time.time()-s.t0) if s.t0 else 0
    def cap(s,text):
        t=s.now()
        if s.caps:s.caps[-1][1]=t
        s.caps.append([t,None,text])
    def wait(s,sec):
        end=time.time()+sec;last=0
        while time.time()<end:
            if time.time()-last>0.25:
                try:s.poke()
                except Exception:pass
                last=time.time()
            s.pg.wait_for_timeout(50)  # a tiny repaint every quarter second keeps frames coming on a still screen
    def poke(s):  # a no-op paint so a still screen still gets frames
        s.pg.evaluate("(function(){var e=document.getElementById('__tick');if(e)e.style.background=e.style.background==='rgb(16, 16, 16)'?'#111111':'#101010'})()")
    def move(s,x,y,dur=0.6):
        n=max(8,int(dur*40));x0,y0=s.mx,s.my
        for i in range(1,n+1):
            k=i/n;k=k*k*(3-2*k);s.pg.mouse.move(x0+(x-x0)*k,y0+(y-y0)*k);s.pg.wait_for_timeout(int(dur*1000/n))
        s.mx,s.my=x,y
    def to(s,sel,dur=0.6,dx=0,dy=0):
        b=s.pg.locator(sel).first.bounding_box()
        if not b:raise Exception('not visible: '+sel)
        s.move(b['x']+b['width']/2+dx,b['y']+b['height']/2+dy,dur)
    def click(s,sel,pause=0.5,dur=0.6):
        s.to(sel,dur);s.wait(0.15);s.pg.mouse.down();s.wait(0.08);s.pg.mouse.up();s.wait(pause)
    def clickxy(s,x,y,pause=0.5):
        s.move(x,y);s.wait(0.12);s.pg.mouse.down();s.wait(0.06);s.pg.mouse.up();s.wait(pause)
    def type(s,sel,text,pause=0.4):
        s.click(sel,0.2);s.pg.keyboard.type(text,delay=55);s.wait(pause)
    def stop(s):
        s.wait(0.8);s.cdp.send('Page.stopScreencast');s.pg.wait_for_timeout(300)
        if s.caps:s.caps[-1][1]=s.now()
def esc_ass(t):return t.replace('\\','\\\\').replace('{','(').replace('}',')').replace('\n','\\N')
def ts(t):h=int(t//3600);m=int(t%3600//60);s=t%60;return f'{h}:{m:02d}:{s:05.2f}'
def build(rec,title,outname):
    fr=rec.frames
    if len(fr)<2:raise Exception('no frames')
    lst=f'{OUT}/{outname}_list.txt'
    with open(lst,'w') as f:
        for i,(t,fn) in enumerate(fr):
            d=(fr[i+1][0]-t) if i+1<len(fr) else 1.0
            f.write(f"file '{fn}'\nduration {max(d,0.001):.4f}\n")
        f.write(f"file '{fr[-1][1]}'\n")
    INTRO=2.2;OUTRO=2.6;BAR=100
    total=fr[-1][0]+1.0
    ass=f'{OUT}/{outname}.ass'
    with open(ass,'w') as f:
        f.write(f"""[Script Info]
PlayResX: {W}
PlayResY: {H+BAR}
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Inter,40,&H00F2F1ED,&H00F2F1ED,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,2,60,60,28,1
Style: Big,Inter,70,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1
Style: Small,Inter,34,&H00C8C6C0,&H00C8C6C0,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""")
        f.write(f"Dialogue: 0,{ts(0)},{ts(INTRO)},Big,,0,0,0,,{{\\pos({W//2},{(H+BAR)//2-30})}}{esc_ass(title)}\n")
        f.write(f"Dialogue: 0,{ts(0)},{ts(INTRO)},Small,,0,0,0,,{{\\pos({W//2},{(H+BAR)//2+50})}}Juice Box Football \u00b7 Guide\n")
        for a,b,t in rec.caps:
            f.write(f"Dialogue: 0,{ts(INTRO+a)},{ts(INTRO+min(b or total,total))},Cap,,0,0,0,,{esc_ass(t)}\n")
        e0=INTRO+total
        f.write(f"Dialogue: 0,{ts(e0)},{ts(e0+OUTRO)},Big,,0,0,0,,{{\\pos({W//2},{(H+BAR)//2-30})}}Try it on your own plays\n")
        f.write(f"Dialogue: 0,{ts(e0)},{ts(e0+OUTRO)},Small,,0,0,0,,{{\\pos({W//2},{(H+BAR)//2+50})}}juiceboxfootball.cc \u00b7 7 days free\n")
    mp4=f'{OUT}/{outname}.mp4';tmp=mp4+'.part.mp4'
    vf=(f"fps=30,scale={W}:{H}:flags=lanczos,pad={W}:{H+BAR}:0:0:color=0x111110,"
        f"tpad=start_duration={INTRO}:start_mode=add:color=0x111110:stop_duration={OUTRO}:stop_mode=add,"
        f"drawbox=x=0:y={H}:w={W}:h=2:color=0x8b5cf6@1:t=fill:enable='between(t,{INTRO},{INTRO+total})',ass={ass}")
    cmd=['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',lst,'-vf',vf,'-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart','-an',tmp]
    subprocess.run(cmd,check=True);os.replace(tmp,mp4)
    shutil.rmtree(rec.dir,ignore_errors=True)
    print('built',mp4,round(os.path.getsize(mp4)/1e6,2),'MB',round(INTRO+total+OUTRO,1),'s')
# ---------------- scripts ----------------
SCRIPTS={}
def script(title):
    def d(f):SCRIPTS[f.__name__.replace('_','-')]=(title,f);return f
    return d
def fresh(b):
    pg=start(b,False);pg.set_viewport_size({'width':W,'height':H});pg.wait_for_timeout(500)
    pg.evaluate("JBF._ev(\"games.forEach(function(g){g.name=(g.name||'').replace(/^Demo: /,'')});gameTitle=(gameTitle||'').replace(/^Demo: /,'');render();1\")")
    pg.evaluate("document.documentElement.requestFullscreen=function(){return Promise.resolve()};document.documentElement.webkitRequestFullscreen=null")
    pg.wait_for_timeout(300);return pg
exec(open('/home/claude/tools/guide_video_scripts.py').read())
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    for n in NAMES:
        title,f=SCRIPTS[n];pg=fresh(b);r=Rec(pg,n)
        try:
            r.start();f(r,pg);r.stop();build(r,title,n)
        except Exception as ex:
            print('FAILED',n,str(ex)[:300])
        pg.close()
    b.close()
srv.shutdown()
