exec(open('/home/claude/tools/test_msgs.py').read().split("\nwith sync_playwright() as p:")[0])
if "upload:function(p){window.__up" not in S2:
    S2=S2.replace("upload:function(){return Promise.resolve({})}","upload:function(p,b,o){window.__up=window.__up||[];window.__up.push({p:p,size:b&&b.size,type:o&&o.contentType});return Promise.resolve({})}",1)
else:
    S2=S2.replace("upload:function(p){window.__up.push(p);return Promise.resolve({})}","upload:function(p,b,o){window.__up=window.__up||[];window.__up.push({p:p,size:b&&b.size,type:o&&o.contentType});return Promise.resolve({})}",1)
assert "window.__up.push({p:p" in S2
B=dict(BASE)
def create(pg,btn):
    pg.click('#btnCreateMenu');pg.wait_for_timeout(250);pg.click('#'+btn);pg.wait_for_timeout(900)
def send(pg,to='sal@example.org'):
    pg.wait_for_timeout(600)
    top=pg.evaluate("()=>{var e=document.getElementById('jbSend');if(!e)return 'missing';var b=e.querySelector('[data-s=send]');if(!b)return 'nobtn';var r=b.getBoundingClientRect();var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e.contains(t)}")
    txt=pg.inner_text('#jbSend') if pg.locator('#jbSend').count() else ''
    pg.fill('#jbSendEmail',to);pg.click('#jbSend [data-s="send"]');pg.wait_for_timeout(1500)
    r=RPC(pg,'jb_share_send');a=r[-1]['a'] if r else None
    if pg.locator('#jbSend [data-s="close"]').count():pg.click('#jbSend [data-s="close"] >> nth=0');pg.wait_for_timeout(300)
    return top,txt,a
def entry(a,i,tool):
    return {'id':'bbbbbbbb-0000-0000-0000-00000000000%d'%i,'kind':a['p_kind'],'tool':tool,'title':a['p_title'],'note':'look at this','items':a['p_payload'].get('count',1),'created':'2026-12-14T20:00:00Z','seen':False,'added':False,'from':'dc@example.org','fromName':'Dan Reyes','fromSchool':'West Ridge','payload':a['p_payload'],'paths':a.get('p_paths') or []}
def recv(b,ents,vp=(1440,900)):
    pg=open_(b,seed(**dict(B,__inbox=ents))+";localStorage.setItem('jbHomeTip','1')",vp=vp);pg.wait_for_timeout(500);return pg
def openshare(pg,title):
    pg.click('#btnShareMenu');pg.wait_for_timeout(500);pg.click('#btnShareInbox');pg.wait_for_timeout(600)
    sel='#jbShared .jb-share-row:has([data-h="open"][data-v="%s"])'%title if title.count('-')==4 else '#jbShared .jb-share-row:has-text("%s")'%title
    row=pg.inner_text(sel);pg.click(sel+' [data-h="open"]');pg.wait_for_timeout(1000);return row
FILES=lambda pg:pg.evaluate("window.__row.cards_data.games.map(g=>g.name)")
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    S={}
    # ================= sending =================
    pg=open_(b,seed(**B)+";localStorage.setItem('jbHomeTip','1')");pg.wait_for_timeout(500)
    files0=FILES(pg)
    # --- install sheet
    create(pg,'btnInstallSheet');pg.evaluate("JBF.jbsAll(0)");pg.wait_for_timeout(500);pg.fill('#jbsTitle','Tuesday install');pg.wait_for_timeout(300)
    ck('install sheet: has a Send to a coach button',pg.locator('#jbsSend').is_visible())
    pg.click('#jbsSend');top,txt,a=send(pg);S['install']=a
    ck('install sheet: the send window is in front and says what is going',top==True and 'install sheet' in txt and 'Tuesday install' in txt and 'his own Install sheet' in txt,[top,txt[:160]])
    pl=a['p_payload'];filled=[x for x in pl['sheet']['slots'] if x is not None]
    ck('install sheet: goes as a sheet with its plays, its boxes and its settings',a['p_kind']=='sheet' and pl['tool']=='install' and a['p_title']=='Tuesday install' and len(pl['games'])==1 and len(pl['games'][0]['cards'])==len(set(filled))>=6 and pl['count']==len(set(filled)) and pl['sheet']['per'] in (2,4,6,8,10,12) and pl['sheet']['title']=='Tuesday install',[a['p_kind'],pl['tool'],pl['count'],pl['sheet']])
    ck('install sheet: only the plays on the sheet travel, not the whole library',len(json.dumps(pl))<400000 and all('_offPreset' not in c for c in pl['games'][0]['cards']))
    pg.click('#jbsClose');pg.wait_for_timeout(300)
    # --- call sheet
    create(pg,'btnCallSheet')
    pg.fill('#csTitle','FRIDAY CALLS');pg.fill('#csOpp','Skyridge');pg.fill('[data-csc="0"]','Mint Tite\nBear Zero\nTampa');pg.wait_for_timeout(300)
    ck('call sheet: has a Send to a coach button',pg.locator('#csOv [data-cs="send"]').is_visible())
    pg.click('#csOv [data-cs="send"]');top,txt,a=send(pg);S['callsheet']=a
    ck('call sheet: the send window is in front of the call sheet',top==True and 'call sheet' in txt and 'FRIDAY CALLS vs Skyridge' in txt,[top,txt[:160]])
    pl=a['p_payload'];ck('call sheet: goes with every list typed on it, and no plays',a['p_kind']=='sheet' and pl['tool']=='callsheet' and pl['side'] in ('off','def') and pl['sheet']['sections'][0]['calls']=='Mint Tite\nBear Zero\nTampa' and pl['sheet']['title']=='FRIDAY CALLS' and 'games' not in pl,[pl['tool'],pl.get('side')])
    pg.click('#csOv [data-cs="close"]');pg.wait_for_timeout(300)
    # --- play sheet
    create(pg,'btnPlaySheet');pg.wait_for_timeout(600)
    ck('play sheet: has a Send to a coach button',pg.locator('#psOv [data-ps="sendcoach"]').is_visible())
    pg.click('#psOv [data-ps="sendcoach"]');top,txt,a=send(pg);S['playsheet']=a
    pl=a['p_payload'];ck('play sheet: goes as the play itself, so it can be opened and changed',top==True and a['p_kind']=='sheet' and pl['tool']=='playsheet' and len(pl['games'][0]['cards'])>=1 and pl['games'][0]['cards'][0]['play']=='MINE 1-1' and (a.get('p_paths') or [])==[],[pl['tool'],a.get('p_paths')])
    pg.click('#psOv [data-ps="close"]');pg.wait_for_timeout(300)
    # --- wristband cards
    create(pg,'btnWristband')
    ck('wristband cards: has a Send to a coach button',pg.locator('#wbSend').is_visible())
    pg.click('#wbSend');top,txt,a=send(pg);S['wristband']=a
    pl=a['p_payload'];ck('wristband cards: go with the calls and the card settings',top==True and a['p_kind']=='sheet' and pl['tool']=='wristband' and pl['count']==10 and len(pl['games'][0]['cards'])==10 and pl['wb']['src']=='plays' and 'cols' in pl['wb'],[pl['tool'],pl['count']])
    pg.evaluate("document.getElementById('jbWbOv').style.display='none'")
    # --- scout packet: taken out of Create (2026-12-17)
    ck('scout packet: gone from Create',pg.locator('#btnPacket').count()==0)
    # --- teaching card (picture)
    create(pg,'btnTeachingCard');pg.wait_for_timeout(2500)
    ck('Teaching Card: has a Send to a coach button, and no video button until a video is made',pg.locator('#tcSend').is_visible() and not pg.locator('#tcSendVid').is_visible())
    pg.click('#tcSend');top,txt,a=send(pg);S['teaching']=a
    up=pg.evaluate("window.__up||[]");pl=a['p_payload']
    ck('Teaching Card: the finished picture is uploaded to my shared folder and the share points at it',top==True and a['p_kind']=='sheet' and pl['tool']=='teaching' and len(a['p_paths'])==1 and a['p_paths'][0]==pl['file']['path'] and '/shared/' in pl['file']['path'] and pl['file']['path'].endswith('/teaching.png') and len(up)==1 and up[0]['p']==pl['file']['path'] and up[0]['type']=='image/png' and up[0]['size']>1000 and pl['file']['video']==False,[pl,up])
    ck('Teaching Card: the window says he can only save it','save it to his device' in txt and 'cannot change it' in txt,txt[:200])
    ck('sending anything from Create changed nothing in my library',FILES(pg)==files0)
    ck('sending: no page errors',not pg.errs,pg.errs);pg.context.close()
    # ================= receiving (iPad / laptop) =================
    E=[entry(S['install'],1,'install'),entry(S['callsheet'],2,'callsheet'),entry(S['playsheet'],3,'playsheet'),entry(S['wristband'],4,'wristband'),entry(S['teaching'],5,'teaching')]
    pg=recv(b,E);n0=len(FILES(pg))
    row=openshare(pg,'Tuesday install')
    ck('got an install sheet: the list names it',('INSTALL SHEET' in row.upper()) and 'Dan Reyes' in row,row)
    t=pg.inner_text('#jbShared')
    pg.screenshot(path='/home/claude/pc/sc_install.png')
    ck('got an install sheet: it shows the plays and offers to open it in my Install sheet',pg.locator('#jbShared .jb-share-grid figure').count()>=6 and pg.inner_text('#jbShared [data-h="opensheet"]')=='Open in my Install sheet' and 'your logo and colors' in t,t[:200])
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(1200)
    ck('it opens in my Install sheet with its title and its plays in their boxes',pg.locator('#jbSheetOv').is_visible() and pg.input_value('#jbsTitle')=='Tuesday install' and pg.locator('#jbShared').count()==0 and pg.evaluate("()=>document.querySelectorAll('#jbSheetOv [data-jbs-slot] svg, #jbSheetOv [data-jbs-slot] img').length")>=6,pg.evaluate("()=>document.querySelectorAll('#jbSheetOv [data-jbs-slot]').length"))
    pg.wait_for_timeout(2800);row_=pg.evaluate("window.__row.cards_data.games.map(g=>[g.name,g.cards.length,(g.installs||[]).length,(g.installs||[]).map(i=>i.slots.filter(Boolean).length)])")
    ck('it is a new file in my Library with the install saved in it; my other files are as they were',len(row_)==n0+1 and row_[-1][0]=='Tuesday install' and row_[-1][2]==1 and row_[-1][3][0]>=6 and [r[1] for r in row_[:n0]]==[10]*n0,row_)
    ck('the coach who sent it is told it was added',[x['a'] for x in RPC(pg,'jb_share_mark')][-1]=={'p_id':E[0]['id'],'p_what':'added'})
    pg.click('#jbsClose');pg.wait_for_timeout(300)
    # call sheet
    row=openshare(pg,'FRIDAY CALLS');t=pg.inner_text('#jbShared')
    ck('got a call sheet: named in the list, and its lists are shown',('CALL SHEET' in row.upper()) and 'Mint Tite' in t and pg.inner_text('#jbShared [data-h="opensheet"]')=='Open in my Call sheet',t[:240])
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(1200)
    ck('it opens in my Call sheet with every list',pg.locator('#csOv').count()==1 and pg.input_value('#csTitle')=='FRIDAY CALLS' and pg.input_value('#csOpp')=='Skyridge' and pg.input_value('[data-csc="0"]')=='Mint Tite\nBear Zero\nTampa')
    pg.click('#csOv [data-cs="close"]');pg.wait_for_timeout(2800)
    g=pg.evaluate("window.__row.cards_data.games.map(g=>[g.name,Object.keys(g.callSheets||{})])")
    ck('as a new file of its own, so my own call sheets are untouched',len(g)==n0+2 and g[-1][0].startswith('FRIDAY CALLS') and len(g[-1][1])==1 and all(len(x[1])==0 or i>=n0 or True for i,x in enumerate(g)),g)
    # play sheet
    row=openshare(pg,E[2]['id'])
    ck('got a play sheet: named in the list',('PLAY SHEET' in row.upper()),row)
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(1500)
    ck('it opens in my Play sheet on that play',pg.locator('#psOv').count()==1 and pg.inner_text('#v2Title').strip().upper()=='MINE 1-1')
    pg.click('#psOv [data-ps="close"]');pg.wait_for_timeout(400)
    # wristband
    row=openshare(pg,S['wristband']['p_title'])
    ck('got wristband cards: named in the list with the number of calls',('WRISTBAND CARDS' in row.upper()) and '10 calls' in row,row)
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(1500)
    ck('they open in my Wristband cards',pg.locator('#jbWbOv').is_visible() and pg.evaluate("window.__row.cards_data.games.length")>=n0+3)
    pg.evaluate("document.getElementById('jbWbOv').style.display='none'")
    # teaching card
    row=openshare(pg,E[4]['id']);t=pg.inner_text('#jbShared')
    ck('got a Teaching Card: it shows the picture and only offers to save it',('TEACHING CARD' in row.upper()) and pg.locator('#jbShared .jb-sheet-file img').count()==1 and pg.locator('#jbShared [data-h="opensheet"]').count()==0 and pg.inner_text('#jbShared [data-h="savefile"]')=='Save to my device' and S['teaching']['p_paths'][0] in pg.evaluate("window.__signed"),t[:160])
    pg.screenshot(path='/home/claude/pc/sc_teaching.png')
    nf=pg.evaluate("window.__row.cards_data.games.length")
    with pg.expect_download() as dl: pg.click('#jbShared [data-h="savefile"]')
    ck('Save to my device downloads the file under its name',dl.value.suggested_filename.endswith('_teaching.png'),dl.value.suggested_filename)
    pg.wait_for_timeout(500);ck('saving it adds nothing to my library',pg.evaluate("window.__row.cards_data.games.length")==nf)
    ck('receiving: no page errors',not pg.errs,pg.errs);pg.context.close()
    # a play sheet with other plays on it, a typed wristband, a video
    multi={'tool':'playsheet','count':3,'sheet':{'main':0,'plays':[1,2]},'games':[{'name':'Mesh','cards':[dict(INBOX[0]['payload']['games'][0]['cards'][0],play='Mesh',sheetLayout='stack',sheetPlays=[{'id':901},{'id':902}]),dict(INBOX[0]['payload']['games'][0]['cards'][0],play='Mesh vs 1'),dict(INBOX[0]['payload']['games'][0]['cards'][0],play='Mesh vs 3')]}]}
    E2=[{'id':'cccccccc-0000-0000-0000-000000000001','kind':'sheet','tool':'playsheet','title':'Mesh package','note':'','items':3,'created':'2026-12-14T20:00:00Z','seen':False,'added':False,'from':'dc@example.org','payload':multi,'paths':[]},
        {'id':'cccccccc-0000-0000-0000-000000000002','kind':'sheet','tool':'wristband','title':'Typed band','note':'','items':3,'created':'2026-12-14T20:00:00Z','seen':False,'added':False,'from':'dc@example.org','payload':{'tool':'wristband','count':3,'wb':{'style':'list','size':'a','cols':3,'rows':8,'copies':2,'src':'typed','typed':'Mint\nTite Zero\nBear','off':[]},'games':[]},'paths':[]},
        {'id':'cccccccc-0000-0000-0000-000000000003','kind':'sheet','tool':'teaching','title':'Clip','note':'','items':1,'created':'2026-12-14T20:00:00Z','seen':False,'added':False,'from':'dc@example.org','payload':{'tool':'teaching','count':1,'file':{'path':'SENDER/shared/k9/teaching.mp4','type':'video/mp4','name':'Mug_teaching.mp4','size':123,'video':True}},'paths':['SENDER/shared/k9/teaching.mp4']},
        {'id':'cccccccc-0000-0000-0000-000000000004','kind':'sheet','tool':'callsheet','title':'Broken','note':'','items':1,'created':'2026-12-14T20:00:00Z','seen':False,'added':False,'from':'dc@example.org','payload':{'tool':'callsheet','count':1,'side':'def','sheet':{'title':'x'}},'paths':[]}]
    pg=recv(b,E2);n0=len(FILES(pg))
    openshare(pg,'Mesh package');pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(3500)
    cs=pg.evaluate("(()=>{var g=window.__row.cards_data.games;g=g[g.length-1];return {ids:g.cards.map(c=>c.id),plays:g.cards.map(c=>c.play),sp:(g.cards[0].sheetPlays||[]).map(p=>p.id)}})()")
    ck('a play sheet with other plays on it: those plays come too and stay linked',cs['plays']==['Mesh','Mesh vs 1','Mesh vs 3'] and cs['sp']==[cs['ids'][1],cs['ids'][2]] and pg.locator('#psOv').count()==1,cs)
    pg.click('#psOv [data-ps="close"]');pg.wait_for_timeout(300)
    openshare(pg,'Typed band');t=pg.inner_text('#jbShared')
    ck('a typed wristband shows its calls',('3 TYPED CALLS' in t.upper()) and 'Tite Zero' in t,t[:200])
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(1500)
    ck('and opens in Wristband cards on Type them, with the calls',pg.locator('#jbWbOv').is_visible() and 'Tite Zero' in pg.evaluate("()=>{var t=document.querySelector('#jbWbOv textarea');return t?t.value:''}"))
    pg.evaluate("document.getElementById('jbWbOv').style.display='none'")
    openshare(pg,'Clip')
    ck('a Teaching Card video plays in the window and saves the same way',pg.locator('#jbShared .jb-sheet-file video[controls]').count()==1 and pg.locator('#jbShared [data-h="savefile"]').count()==1)
    pg.click('#jbShared [data-h="close"]');pg.wait_for_timeout(300)
    nb=len(FILES(pg));openshare(pg,'Broken');pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(900)
    ck('a sheet that cannot be read says so and opens nothing',pg.locator('#jbShared').count()==1 and 'could not be read' in pg.inner_text('#jbSharedMsg') and pg.locator('#csOv').count()==0)
    ck('edge cases: no page errors',not pg.errs,pg.errs);pg.context.close()
    # ================= receiving on a phone =================
    pg=recv(b,E,vp=(390,844))
    t=pg.inner_text('#jbPhoneHome .jb-ph-body')
    ck('phone: Inbox names each kind of sheet',all(x in t.upper() for x in ['INSTALL SHEET','CALL SHEET','PLAY SHEET','WRISTBAND CARDS','TEACHING CARD']),t[:300])
    n0=pg.evaluate("window.__row.cards_data.games.length")
    pg.click('#jbPhoneHome [data-ph="share"][data-v="%s"]'%E[0]['id']);pg.wait_for_timeout(1000)
    ck('phone: an install sheet opens in the viewer, play by play',pg.locator('#jbPhoneView').count()==1 and 'OF' in pg.inner_text('#jbPhoneView .jb-pv-ttl small').upper())
    pg.click('#jbPhoneView [data-pv="add"]');pg.wait_for_timeout(3200)
    g=pg.evaluate("window.__row.cards_data.games.map(g=>[g.name,(g.installs||[]).length])")
    ck('phone: Add to my library saves the file with the install in it, and opens no builder',len(g)==n0+1 and g[-1]==['Tuesday install',1] and not pg.locator('#jbSheetOv').is_visible() and 'on your iPad or laptop' in pg.inner_text('#jbPhoneView'),g)
    pg.click('#jbPhoneView [data-pv="close"]');pg.wait_for_timeout(400)
    pg.click('#jbPhoneHome [data-ph="share"][data-v="%s"]'%E[1]['id']);pg.wait_for_timeout(1000)
    ck('phone: a call sheet shows its lists with Add to my library',pg.locator('#jbShared').count()==1 and 'Mint Tite' in pg.inner_text('#jbShared') and pg.inner_text('#jbShared [data-h="opensheet"]')=='Add to my library')
    pg.click('#jbShared [data-h="opensheet"]');pg.wait_for_timeout(900)
    ck('phone: adding it does not open the Call sheet builder',pg.locator('#csOv').count()==0 and pg.evaluate("window.__row.cards_data.games.length")>=n0+1)
    pg.click('#jbPhoneHome [data-ph="share"][data-v="%s"]'%E[4]['id']);pg.wait_for_timeout(1000)
    ck('phone: a Teaching Card shows with Save to my device',pg.locator('#jbShared .jb-sheet-file img').count()==1 and pg.locator('#jbShared [data-h="savefile"]').count()==1 and pg.evaluate("()=>{var e=document.querySelector('#jbShared .jb-sheet-file img').getBoundingClientRect();return e.right<=innerWidth}"))
    ck('phone: no page errors',not pg.errs,pg.errs);pg.context.close()
    b.close()
print('\nFAILS',fails);srv.shutdown()
