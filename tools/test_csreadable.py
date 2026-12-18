# Call sheets: text never goes below ~8 pt, a "prints small" warning, and Help's Keyboard shortcuts link.
src=open("/home/claude/tools/test_labels.py").read()
src=src.replace("open('/home/claude/tools/test_routestyle.py').read()","open('/home/claude/tools/test_routestyle.py').read().replace('/home/claude/scout-cards/dist','/tmp/pdist')").split("\nwith sync_playwright() as p:")[0]
exec(src)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox']);pg=start(b,False);pg.set_viewport_size({'width':1440,'height':900});J=lambda e:pg.evaluate(e)
    E=lambda s:J("JBF._ev(%s)"%json.dumps(s))
    def rend(n,long=True):
        return J("""JBF._ev("(async function(){var cs=JSON.parse(JSON.stringify(csGet('def')));cs.layout='';cs.sections=cs.sections.map(function(x,i){x=JSON.parse(JSON.stringify(x));x.calls=i===0?Array.from({length:%d},function(_,k){return (k+1)+' %s'}).join('\\\\n'):'';return x});var c=await csRender(cs,null);var sec=cs.sections.filter(function(x){return x.n.trim()})[0].n;return {min:Math.min.apply(null,c._texts.map(function(t){return t.s})),small:c._small,over:c._over.length}})()")""" % (n,'Okie Dbl Mug Smoke Eyes Exchange Palms Check Cover 3' if long else 'Cov 3'))
    r=rend(15);ck('15 long calls in one box: no text under 17 px (about 8 pt)',r['min']>=17,r)
    ck('and it says the box prints small',len(r['small'])==1 and r['small'][0]['fs']<19,r['small'])
    r=rend(40);ck('40 calls: still no text under 8 pt; it prints what fits and a count of the rest',r['min']>=17 and r['over']==1,r)
    r=rend(5);ck('5 calls: full size, no warning',r['min']>=17 and not r['small'] and r['over']==0,r)
    # in the editor
    nS=next((n for n in range(6,30) if (lambda r:r['small'] and not r['over'])(rend(n))),None)
    ck('some number of calls prints small but still fits',nS is not None,nS)
    E("document.getElementById('btnCreateMenu').click();document.getElementById('btnCallSheet').click();1");pg.wait_for_timeout(1000)
    ta=pg.locator('[data-csc="0"]').first
    ta.fill('\n'.join('%d Okie Dbl Mug Smoke Eyes Exchange Palms Check Cover 3'%(k+1) for k in range(nS)));pg.wait_for_timeout(1200)
    sm=J("(()=>{var e=document.getElementById('csSmall');return e&&!e.hidden?e.textContent:''})()")
    ck('the call sheet window shows "Prints small" with the box name and the point size',sm.startswith('Prints small.') and ' pt' in sm,sm)
    pg.screenshot(path='/home/claude/out/Call sheet prints small.png')
    ta.fill('A\nB\nC');pg.wait_for_timeout(1000)
    ck('the note goes away when the box is short again',J("document.getElementById('csSmall').hidden"))
    E("csClose&&csClose();1") if E("typeof csClose")=='function' else pg.keyboard.press('Escape')
    pg.wait_for_timeout(400)
    # Help
    J("document.getElementById('btnHelp').click()");pg.wait_for_timeout(500)
    ck('Help has a Keyboard shortcuts link at the top',pg.locator('#helpKeysGo').is_visible())
    pg.click('#helpKeysGo');pg.wait_for_timeout(1200)
    top=J("(()=>{var t=document.getElementById('helpKeys').nextElementSibling.getBoundingClientRect(),m=document.querySelector('#helpModal .hs-box')||document.getElementById('helpModal');return [Math.round(t.top),Math.round(t.bottom),innerHeight]})()")
    ck('it jumps to the shortcuts',0<=top[0]<top[2],top)
    groups=J("[].map.call(document.querySelectorAll('#helpModal .hk-grp'),e=>e.textContent)")
    ck('shortcuts are grouped by where you are',groups==['Editing a card','Library','Route editor and Blocking schemes','Practice mode','Messages'],groups)
    pg.screenshot(path='/home/claude/out/Help keyboard shortcuts.png')
    ck('no page errors',not pg.errs,pg.errs)
    b.close()
print('FAILS',fails);srv.shutdown()
