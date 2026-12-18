# Playbook > Dictionary > Merge terms: Trips Right and Trips Rt become one filter.
exec(open('/home/claude/tools/test_playbook.py').read().split("\nwith sync_playwright() as p:")[0].replace("PORT = 8796","PORT = int(sys.argv[2]) if len(sys.argv)>2 else 8812"))
SEED={'calls':[{'name':'Base 4','front':'Base','coverage':'C4','type':'Base'},{'name':'Base Cov 4','front':'Base','coverage':'Cover 4','type':'Base'}],
 'ocalls':[{'name':'Trips Right Dagger','front':'Trips Right','coverage':'Dagger','type':'Pass'},
           {'name':'Trips Rt Mesh','front':'Trips Rt','coverage':'Mesh','type':'Pass'},
           {'name':'Trips Rt Flood','front':'trips rt','coverage':'Flood / Dagger','type':'Pass'},
           {'name':'Deuce Lt IZ','front':'Deuce Lt','coverage':'Inside Zone','type':'Run'},
           {'name':'Deuce Left Power','front':'Deuce Left','coverage':'Power','type':'Run'},
           {'name':'Empty Stick','front':'Empty','coverage':'Stick','type':'Pass'}],'side':'off'}
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 900}, service_workers='block')
    ctx.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('jbCallPlaybook', %s);sessionStorage.setItem('seeded','1')}" % json.dumps(json.dumps(SEED)))
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); wire(pg)
    pg.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle')
    pg.evaluate("location.search='?demo'"); pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(900)
    pg.evaluate('window.JBPlaybook.open()'); pg.wait_for_timeout(500)
    chips=lambda:pg.evaluate("[].map.call(document.querySelectorAll('.pbk-chip'),b=>b.textContent.replace(/\\s+/g,' ').trim())")
    forms=lambda:pg.evaluate("window.JBPlaybook&&0")
    pg.click('[data-act="side"][data-v="off"]') if pg.locator('[data-act="side"][data-v="off"]').count() else None
    pg.wait_for_timeout(300)
    pg.click('[data-act="dict"]');pg.wait_for_timeout(300)
    if pg.locator('[data-act="dside"][data-v="off"]').count():pg.click('[data-act="dside"][data-v="off"]');pg.wait_for_timeout(200)
    btn=pg.locator('[data-act="mrgopen"]')
    check('Dictionary has Merge terms, with a count of look-alikes', btn.count()==1 and btn.inner_text().replace('\n',' ').strip().lower()=='merge terms 2', btn.inner_text() if btn.count() else None)
    btn.click();pg.wait_for_timeout(300);pg.screenshot(path='/home/claude/out/Merge terms.png')
    gr=pg.evaluate("[].map.call(document.querySelectorAll('.pbk-mrg-g'),g=>g.textContent.replace(/\\s+/g,' ').trim())")
    check('it finds Trips Right / Trips Rt (any case) and Deuce Lt / Deuce Left', len(gr)==2 and any('Trips Rt' in g and 'Trips Right' in g for g in gr) and any('Deuce Lt' in g and 'Deuce Left' in g for g in gr), gr)
    pg.click('[data-act="mrgsug"][data-v="0"]');pg.wait_for_timeout(300)
    gr2=pg.evaluate("[].map.call(document.querySelectorAll('.pbk-mrg-g'),g=>g.textContent.replace(/\\s+/g,' ').trim())")
    check('one tap merges a group into its most-used name; the list updates', len(gr2)==1, gr2)
    pg.click('[data-act="mrgsug"][data-v="0"]');pg.wait_for_timeout(300)
    check('merging the Trips group leaves nothing that looks alike', pg.locator('.pbk-mrg-g').count()==0)
    # pick by hand: Dagger + Mesh concepts -> keep Mesh (silly but tests the manual path), with play names
    pg.check('[data-mrgt="coverage"][value="Stick"]');pg.check('[data-mrgt="coverage"][value="Power"]');pg.wait_for_timeout(150)
    check('ticking two terms shows which one to keep', pg.locator('[data-keep="coverage"]').is_visible())
    pg.check('input[name="mrgk_coverage"][value="Stick"]');pg.check('#mrgNames');pg.click('[data-act="mrgsel"][data-v="coverage"]');pg.wait_for_timeout(300)
    pg.click('[data-act="mrgclose"]');pg.wait_for_timeout(300)
    store=pg.evaluate("JSON.parse(localStorage.getItem('jbCallPlaybook')||'{}')")
    pg.click('[data-act="side"][data-v="off"]') if pg.locator('[data-act="side"][data-v="off"]').count() else None
    pg.wait_for_timeout(300)
    c=chips()
    check('the Playbook shows one Trips filter with all 3 plays', any(x.startswith('Trips Rt 3') or x.startswith('Trips Right 3') for x in c) and not any(x.startswith('trips rt') for x in c), c)
    names=pg.evaluate("[].map.call(document.querySelectorAll('.pbk-card h3, .pbk-card .pbk-name, .pbk-cn'),e=>e.textContent.trim())")
    st=pg.evaluate("(()=>{var d=JSON.parse(localStorage.getItem('jbCallPlaybook')||'{}');return d})()")
    tx=pg.inner_text('#pbkMain')
    check('names: Power became Stick in the play name because the box was ticked; Trips names untouched', 'Deuce Left Stick' in tx and 'Trips Right Dagger' in tx and 'Deuce Left Power' not in tx, tx[:400])
    check('no page errors', not errs, errs)
    b.close()
print('FAILED: '+', '.join(fails) if fails else 'ALL PASSED')
