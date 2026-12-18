@script('Make an install sheet')
def install_sheets(r,pg):
    r.cap('Open Create, then Install sheet');r.wait(0.6)
    r.click('#btnCreateMenu',0.6);r.click('#btnInstallSheet',1.2)
    r.cap('Tap + Add plays and pick them in order');r.click('#jbsAddPlays',1.0)
    for t in pg.locator('.jbsp-t').all()[:4]:
        b=t.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,0.35)
    r.wait(0.4);r.click('#jbsPkOv button:has-text("Add")',1.4)
    r.cap('Layout: draw every play condensed, or to scale');r.click('[data-jbs-lay="cond"]',1.4);r.click('[data-jbs-lay="scale"]',1.2);r.click('[data-jbs-lay="cond"]',1.2)
    r.cap('Center plays lines up plays from either hash');r.to('#jbsCtr');r.wait(1.6)
    r.cap('Print it, or save it as a PDF');r.to('#jbSheetOv button:has-text("Print")');r.wait(2.0)

@script('Build a scout card')
def scout_cards(r,pg):
    r.cap('Tap + Card at the bottom to start a new card');r.click('#btnA',1.0)
    r.cap('Name the play and set the down and distance');r.type('#pI','Mesh',0.3);r.type('#dI','3rd & 6',0.6)
    r.cap('Pick a formation and a front in the left panel')
    for t in ['Trips Rt','Doubles']:
        loc=pg.get_by_role('button',name=t,exact=True)
        if loc.count():
            loc.first.scroll_into_view_if_needed();r.wait(0.3);b=loc.first.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,1.0);break
    for t in ['4-3 Over','Over','Nickel']:
        loc=pg.get_by_role('button',name=t,exact=True)
        if loc.count():
            loc.first.scroll_into_view_if_needed();r.wait(0.3);b=loc.first.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,1.0);break
    r.cap('Drag any player to move him')
    z=pg.locator('#fSvg [data-dp="o_Z"]').first.bounding_box()
    if z:
        r.move(z['x']+z['width']/2,z['y']+z['height']/2);pg.mouse.down();r.move(z['x']+z['width']/2-60,z['y']+z['height']/2,0.8);pg.mouse.up();r.wait(0.8)
    r.cap('Tap a player for his menu: routes, blocks, label and color')
    x=pg.locator('#fSvg [data-dp="o_X"]').first.bounding_box()
    if x:r.clickxy(x['x']+x['width']/2,x['y']+x['height']/2,2.0)
    pg.keyboard.press('Escape');r.wait(0.5)
    r.cap('Offense or Defense on the bottom: each card keeps its own view');r.click('#btnViewOff',1.2);r.click('#btnViewDef',1.0)
    r.cap('Export prints it, saves a picture or makes a PowerPoint');r.click('#btnExportMenu',2.2);pg.keyboard.press('Escape');r.wait(0.4)

@script('Routes, concepts and blocking')
def routes_and_blocking(r,pg):
    r.cap('Build has the Route editor and Blocking schemes');r.click('#btnBuildMenu',0.8);r.click('#btnRouteEditor',1.2)
    def g(x,y):return pg.evaluate("(function(){var svg=document.getElementById('reSvg'),pt=svg.createSVGPoint();pt.x=JBF._ev('reX(%s)');pt.y=JBF._ev('reY(%s)');var q=pt.matrixTransform(svg.getScreenCTM());return [q.x,q.y]})()"%(x,y))
    r.cap('Tap the grid for each break. Every point snaps to a yard')
    for (x,y) in [(0,6),(-4,12)]:
        a=g(x,y);r.clickxy(a[0],a[1],0.6)
    r.cap('Or press and drag to place a point as you draw')
    a=g(-4,13);c=g(-8,17);r.move(a[0],a[1]);pg.mouse.down();r.move(c[0],c[1],0.9);pg.mouse.up();r.wait(0.8)
    r.cap('Tap a point for its options, right next to it')
    a=g(0,6);r.clickxy(a[0],a[1],1.6)
    r.cap('Esc (or Preview) shows the route clean');pg.keyboard.press('Escape');r.wait(0.3);pg.keyboard.press('Escape');r.wait(1.6);pg.keyboard.press('Escape');r.wait(0.4)
    r.cap('Name it and save. It shows on every receiver');r.wait(1.4)
    pg.evaluate("JBF._ev('reClose()')");r.wait(0.6)
    r.cap('Blocking schemes: start from a starter, then adjust');r.click('#btnBuildMenu',0.6);r.click('#btnSchemeBuilder',1.2)
    for t in ['Inside zone','Power']:
        loc=pg.locator('#sbOv button').filter(has_text=t).first
        if loc.count():
            b=loc.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,1.4)
    r.cap('Tap a lineman, then tap or drag to add his steps')
    try:
        p=pg.evaluate("JBF._ev(\"SB.sel=['RG'];sbRender();var P=sbPathPts('RG'),L=P[P.length-1];[L[0],L[1]]\")")
        a=pg.evaluate("(function(){var svg=document.getElementById('sbSvg'),pt=svg.createSVGPoint();pt.x=JBF._ev('sbX(%s)');pt.y=JBF._ev('sbY(%s)');var q=pt.matrixTransform(svg.getScreenCTM());return [q.x,q.y]})()"%(p[0]+1,p[1]+2))
        r.clickxy(a[0],a[1],1.2)
    except Exception as ex:print('sb',ex)
    r.cap('Save the scheme, or put it on the card you are on');r.wait(1.6)

@script('Turn a Hudl breakdown into scout cards')
def hudl_import(r,pg):
    open('/tmp/gv_sample.csv','w').write('Formation,Play,Hash,D&D\nTrips Right,Dagger,R,3rd & 8\nDoubles,Inside Zone,L,1st & 10\nTrey Left,Power,M,2nd & 4\nTrips Right,Mesh,L,3rd & 6\nEmpty,Stick,R,3rd & 4\n')
    r.cap('Export the breakdown from Hudl as a spreadsheet');r.wait(1.2)
    r.cap('Build, then Cards from a spreadsheet');r.click('#btnBuildMenu',0.7);r.click('#btnImportSheet',1.2)
    r.cap('Pick the file: every play becomes a card');pg.set_input_files('#jbImpFile','/tmp/gv_sample.csv');r.wait(2.4)
    btn=pg.locator('#jbImpOv button').filter(has_text='Make').first
    if not btn.count():btn=pg.locator('#jbImpOv button').filter(has_text='cards').first
    if btn.count():r.cap('Check the matches, then make the cards');b=btn.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,2.0)
    r.cap('Cards it could not match get an orange dot, ready to draw');r.wait(2.4)

@script('Set up your Playbook')
def playbook(r,pg):
    pg.evaluate("window.jbDemoSample=true")  # the sample book from the public demo, so there is something to find
    r.cap('Tap Playbook in the top bar');r.click('#btnPlaybookTab',1.6)
    off=pg.locator('[data-act="side"][data-v="off"]')
    if off.count():r.cap('Offense and Defense each have their own side');r.click('[data-act="side"][data-v="off"]',1.2)
    r.cap('Find any play in three taps: type, formation, concept')
    for act,v in [('ty','Run'),('a','Trey Rt'),('b','Power')]:
        sel=f'.pbk-chip[data-act="{act}"][data-v="{v}"]'
        if pg.locator(sel).count():r.click(sel,1.0)
    r.cap('Three taps and the play is on screen');r.wait(1.8)
    r.cap('Import your call list, or add the card you are on');r.to('[data-act="import"]');r.wait(1.6)
    r.cap('Share gives your staff a view-only link');r.to('[data-act="share"]');r.wait(1.6)

@script('Make a play sheet')
def play_sheets(r,pg):
    r.cap('Open the card, then Create, then Play sheet');r.click('#btnCreateMenu',0.6);r.click('#btnPlaySheet',1.4)
    r.cap('Pick a template and a layout');r.click('button[data-v="pass"]',0.8);r.click('button[data-v="grid"]',1.6)
    r.cap('Back to one play with two note boxes');r.click('button[data-v="notes"]',1.4)
    r.cap('Type the title and the notes');r.click('#psTitle',0.2);pg.keyboard.press('End');pg.keyboard.type(' vs Central',delay=55);r.wait(1.0)
    r.cap('Download a PDF or PNG, or add it to your Playbook');r.to('button:has-text("Download PDF")');r.wait(2.0)

@script('Make a call sheet or wristband')
def call_sheets(r,pg):
    r.cap('Create, then Call sheet');r.click('#btnCreateMenu',0.6);r.click('#btnCallSheet',1.4)
    r.cap('Pick Offense or Defense, then a layout');r.click('[data-cs="side"][data-v="off"]',1.0);r.click('[data-cs="style"][data-v="grid"]',1.0)
    r.cap('Type one call per line in each box');r.type('[data-csc="0"]','Trips Rt Dagger\nDoubles Mesh\nTrey Lt Power',0.6);r.type('[data-csc="1"]','Inside Zone\nGlance RPO',1.0)
    r.cap('Color bands and By personnel are layouts too');r.click('[data-cs="style"][data-v="bands"]',1.6);r.click('[data-cs="style"][data-v="grid"]',1.0)
    r.cap('Download a PDF or PNG');r.to('[data-cs="pdf"]');r.wait(1.8)

@script('Make a teaching card video')
def teaching_cards(r,pg):
    r.cap('Open the card, then Create, then Teaching card');r.click('#btnCreateMenu',0.6);r.click('#btnTeachingCard',1.6)
    r.cap('Choose a film clip or photo from your phone or Hudl');r.wait(1.8)
    for t in ['16:9','1:1','9:16']:
        loc=pg.locator('button').filter(has_text=t).first
        if loc.count() and loc.is_visible():
            r.cap('Pick the shape: phone, TV or square');b=loc.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,1.0)
    r.cap('Set the title, then Create Video or Save PNG');r.wait(2.2)

@script('Run practice from your cards')
def practice_mode(r,pg):
    pg.evaluate("localStorage.setItem('jbPracBig','0')")
    r.cap('Practice, then Practice mode');r.click('#btnPracticeMenu',0.6);r.click('#btnPractice',1.4)
    r.cap('Turn on a play clock: 25 or 40');r.click('[data-pclock="25"]',0.8)
    r.cap('Tap Start when the ball is ready');r.click('.jb-prac-top [data-p="clockrun"]',2.4)
    r.cap('Next for the next rep. The clock waits for Start');r.click('.jb-prac-bar [data-p="next"]',1.4)
    r.cap('Flip runs it to the other side. Flag marks a rep to fix');r.click('.jb-prac-bar [data-p="flip"]',1.0);r.click('.jb-prac-bar [data-p="flag"]',1.2)
    r.cap('Full screen: the play fills the screen. Tap it for the buttons');r.click('.jb-prac-bar [data-p="big"]',2.6)
    st=pg.locator('#jbPracStage img').bounding_box();r.clickxy(st['x']+st['width']/2,st['y']+st['height']/2,1.4)
    r.cap('All plays jumps to any card, in any file');r.click('.jb-prac-bar [data-p="plays"]',2.2);pg.keyboard.press('Escape');r.wait(0.6)

@script('Build a practice script')
def practice_scripts(r,pg):
    r.cap('Practice, then Practice script');r.click('#btnPracticeMenu',0.6);r.click('#btnPracScript',1.4)
    r.cap('Tap a period to add it');r.click('[data-addp="Indy"]',0.7);r.click('[data-addp="7 on 7"]',0.7);r.click('[data-addp="Red zone"]',1.0)
    r.cap('Pick the plays for each rep');per=pg.locator('.jb-scr-per').nth(1).locator('[data-a="add"]')
    if not per.count():per=pg.locator('[data-a="add"]').first
    b=per.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,1.2)
    r.click('#jbScrPkOv [data-a="all"]',0.8);r.click('#jbScrPkOv [data-a="add"]',1.4)
    r.cap('Print it, send it to your staff, or run it rep by rep');r.to('[data-a="print"]');r.wait(1.0);r.click('[data-a="run"]',2.4);pg.keyboard.press('Escape');r.wait(0.6)

@script('Plan the week on the Game week board')
def game_week(r,pg):
    r.cap('Practice, then Game week');r.click('#btnPracticeMenu',0.6);r.click('#btnGameWeek',1.4)
    r.cap('Add the opponent, the date and kickoff');r.type('#jbWkOpp','Central',0.4)
    pg.evaluate("(()=>{var d=new Date(Date.now()+3*864e5);var e=document.getElementById('jbWkDate');e.value=d.toISOString().slice(0,10);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()");r.wait(0.8)
    btn=pg.locator('button').filter(has_text='Make it a game week').first;b=btn.bounding_box();r.clickxy(b['x']+b['width']/2,b['y']+b['height']/2,2.0)
    r.cap('Days to kickoff, scripts by day, sheets and files in one place');r.wait(2.4)
    r.cap('Coach notes: anyone who can edit the file can add one');r.wait(2.0)

@script('Your library, files and folders')
def library_and_files(r,pg):
    r.cap('Your files and plays live in the Library on the right');r.wait(1.4)
    r.cap('Search finds plays in every file');r.type('#libSearchI','Flood',1.6);pg.fill('#libSearchI','');pg.dispatch_event('#libSearchI','input');r.wait(0.6)
    r.cap('Drag a play onto another file to copy it there')
    src=pg.locator('.lib-play[data-ci="1"]').first.bounding_box();dst=pg.locator('.lib-file[data-fopen2]').nth(1).bounding_box()
    if src and dst:
        r.move(src['x']+src['width']/2,src['y']+src['height']/2);r.wait(0.2)
        pg.mouse.down();r.move(dst['x']+dst['width']/2,dst['y']+dst['height']/2,1.0);pg.mouse.up();r.wait(1.6)
    r.cap('Select picks files to move into a folder together');r.click('#libFileSel',2.0);r.click('#libFileSel',0.6)
    r.cap('Everything saves on its own and syncs to your account');r.wait(1.8)
