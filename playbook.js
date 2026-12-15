/* Juice Box Football — Playbook tab.
   A call finder each coach builds for their own team. Two sides, each with its own call list:
   Defense — pick a pressure type, then front -> coverage (or coverage -> front), then the play card.
   Offense — pick a play type, then formation -> concept (or concept -> formation), then the play card.
   Both sides store calls in the same shape: front/coverage/type/who hold formation/concept/
   play type/personnel on the offense side, so the finder, import and sharing code is shared. Calls are stored per user in Supabase
   (table call_playbooks, one JSON document per coach) and card pictures in the private
   storage bucket playbook-cards under the coach's own folder. See supabase/playbook.sql.
   Talks to the main app only through window.JBF (set in app.js). */
(function(){
'use strict';

var TABLE='call_playbooks', BUCKET='playbook-cards';
var COMMON_COLS=[['snaps',['snaps','snap','count']],['tag',['tag','status','group']],['page',['slide','page','pdf page','slides','pages']],
  ['link',['link','url']],['notes',['notes','note']]];
var SIDES={
  def:{name:'Defense',noun:'calls',types:['Base','Sim','Blitz','Twist game'],defType:'Base',typeLabel:'Pressure',
    K1:'Front',K2:'Coverage',no1:'No front',no2:'No coverage',who:'Who is coming',
    ph:{name:'Over Cover 3',k1:'Over, Under, Odd…',k2:'C3 (two? C3 / C4)',type:'Base, Sim, Blitz, Twist game',who:'LB, Nickel, Corner…',tag:'3rd down, Red zone…'},
    cols:[['name',['call','name','play','call name']],['front',['front']],['coverage',['coverage','cov']],
      ['type',['pressure','type','pressure type']],['who',['who','who is coming','blitzer','rusher','pressure detail']]].concat(COMMON_COLS),
    head:['Call','Front','Coverage','Pressure','Who','Snaps','Tag','Slide','Link','Notes'],
    empty:'Add every call once. Then find any of them in three clicks: pressure, front, coverage.',
    template:[{name:'Over Cover 4',front:'Over',coverage:'C4',type:'Base',who:'',snaps:0,tag:'',page:'2, 3',link:'',notes:'More than one sheet: list every slide number'},
      {name:'Under Fire Zone 3',front:'Under',coverage:'C3',type:'Sim',who:'Nickel',snaps:0,tag:'',page:14,link:'',notes:''},
      {name:'Odd Cover 3 Check',front:'Odd',coverage:'C3 / C4',type:'Sim',who:'LB',snaps:0,tag:'',page:0,link:'',notes:'Two coverages: separate them with " / "'}]},
  off:{name:'Offense',noun:'plays',types:['Run','Pass','RPO','Screen','Play action','Trick'],defType:'',typeLabel:'Play type',
    K1:'Formation',K2:'Concept',no1:'No formation',no2:'No concept',who:'Personnel',
    ph:{name:'Trips Rt Dagger',k1:'Trips Rt, Doubles, Trey…',k2:'Dagger (two? IZ / Bubble)',type:'Run, Pass, RPO, Screen…',who:'11, 12, 21…',tag:'3rd down, Red zone, 2-minute…'},
    cols:[['name',['call','name','play call','call name','play']],['front',['formation','form','set']],['coverage',['concept','scheme','family','play concept']],
      ['type',['play type','type','category','run/pass']],['who',['personnel','pers','grouping']]].concat(COMMON_COLS),
    head:['Call','Formation','Concept','Play type','Personnel','Snaps','Tag','Slide','Link','Notes'],
    empty:'Add every play once. Then find any of them in three clicks: play type, formation, concept.',
    template:[{name:'Trips Rt Dagger',front:'Trips Rt',coverage:'Dagger',type:'Pass',who:'11',snaps:0,tag:'3rd down',page:'4, 5',link:'',notes:'More than one sheet: list every slide number'},
      {name:'Deuce Lt Inside Zone',front:'Deuce Lt',coverage:'Inside Zone',type:'Run',who:'12',snaps:0,tag:'',page:7,link:'',notes:''},
      {name:'Doubles Bubble Read',front:'Doubles',coverage:'IZ / Bubble',type:'RPO',who:'11',snaps:0,tag:'',page:0,link:'',notes:'Two concepts: separate them with " / "'}]}
};
function SD(){return SIDES[S.side]||SIDES.def}

var S={calls:[],store:{def:[],off:[]},side:'def',loadedFor:undefined,mode:'fc',ty:null,a:null,b:null,q:'',urls:{},mem:{},busy:'',shareId:null,view:false,selecting:false,sel:{}};
var SHARE_TABLE='shares',shareTimer=null;
var root=null,saveTimer=null;

function jb(){return window.JBF||{}}
function sb(){return jb().sb||null}
function user(){return jb().user?jb().user():null}
function toast(m){try{if(jb().toast)jb().toast(m)}catch(e){}}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function newId(){return 'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
function lsKey(){var u=user();return (u?u.id+'_':'')+'jbCallPlaybook'}
function covs(c){var v=String(c.coverage||'').split(/\s+\/\s+/).map(function(x){return x.trim()}).filter(Boolean);return v.length?v:[SD().no2]}
function frontOf(c){return c.front||SD().no1}
function typeOf(c){return c.type||(S.side==='def'?'Base':'No play type')}

/* ---------- storage ---------- */
function nums(v){return String(v==null?'':v).split(/[^0-9]+/).map(function(x){return parseInt(x,10)}).filter(function(n){return n>0})}
function used(path,except){return S.calls.some(function(x){return x!==except&&x.imgs.indexOf(path)>=0})}
function allImgs(){var o=[];S.calls.forEach(function(c){c.imgs.forEach(function(p){if(o.indexOf(p)<0)o.push(p)})});return o}
function allImgsBoth(){sync();var o=[];['def','off'].forEach(function(sd){S.store[sd].forEach(function(c){c.imgs.forEach(function(p){if(o.indexOf(p)<0)o.push(p)})})});return o}
function sync(){S.store[S.side]=S.calls}
// Saved data: {calls:[defense], ocalls:[offense], side, shareId}. Older saves only have calls (defense).
function takeData(d){
  d=d||{};
  S.store={def:normalize(d.calls,'def'),off:normalize(d.ocalls,'off')};
  S.side=d.side==='off'?'off':'def';
  if(!S.store[S.side].length){var other=S.side==='def'?'off':'def';if(S.store[other].length)S.side=other}
  S.calls=S.store[S.side];
}
function packData(){sync();return {calls:S.store.def,ocalls:S.store.off,side:S.side}}
function clearSearch(){S.q='';var qi=root&&root.querySelector('#pbkQ');if(qi)qi.value=''}
function setSide(sd){
  if(sd===S.side||!SIDES[sd])return;
  sync();S.side=sd;S.calls=S.store[sd];S.ty=S.a=S.b=null;S.mode='fc';S.sel={};
  clearSearch(); // a search typed for the other side would hide everything here
  draw();
  if(!S.view){save();signUrls().then(draw)}
}
// A call can have several sheets: pages = slide/PDF page numbers, imgs = one stored picture per sheet.
// page and img mirror the first of each (and are what older saved data has).
function normalize(list,side){
  var dt=(side||'def')==='def'?'Base':'';
  return (Array.isArray(list)?list:[]).filter(function(c){return c&&c.name}).map(function(c){
    var pages=Array.isArray(c.pages)&&c.pages.length?nums(c.pages.join(',')):nums(c.page);
    var imgs=Array.isArray(c.imgs)&&c.imgs.length?c.imgs.filter(Boolean):(c.img?[c.img]:[]);
    // src: for a picture made from a Juice Box card, which card (so the call can open it in the editor)
    var src={};if(c.src&&typeof c.src==='object')imgs.forEach(function(p){var s=c.src[p];if(s&&typeof s.id==='number'){src[p]={id:s.id,file:String(s.file||''),mode:s.mode==='pd'?'pd':'sc',play:String(s.play||'')};if(s.kind==='sheet'||s.kind==='card')src[p].kind=s.kind;if(s.sheet&&typeof s.sheet==='object'){try{var js=JSON.stringify(s.sheet);if(js.length<20000)src[p].sheet=JSON.parse(js)}catch(e){}}}});
    return {id:c.id||newId(),name:String(c.name),front:c.front||'',coverage:c.coverage||'',type:c.type||dt,who:c.who||'',
      snaps:parseInt(c.snaps,10)||0,tag:c.tag||'',page:pages[0]||0,pages:pages,img:imgs[0]||'',imgs:imgs,link:c.link||'',notes:c.notes||'',src:src,video:typeof c.video==='string'?c.video:'',videoName:typeof c.videoName==='string'?c.videoName.slice(0,80):''};
  });
}
// Sample book for demo mode, so a coach trying the app without an account sees the finder working.
var DEMO_BOOK={side:'off',calls:[
  {name:'Tite 4',front:'Tite',coverage:'C4',type:'Base',tag:'Base down'},
  {name:'Tite 3 Buzz',front:'Tite',coverage:'C3',type:'Base',tag:'Run down'},
  {name:'Tite 6',front:'Tite',coverage:'Cover 6',type:'Base',tag:'Into the boundary'},
  {name:'Over 3 Sky',front:'Over',coverage:'C3',type:'Base'},
  {name:'Over 1 Robber',front:'Over',coverage:'C1',type:'Base',tag:'3rd down'},
  {name:'Under 2',front:'Under',coverage:'C2',type:'Base',tag:'2-minute'},
  {name:'Odd Mug 0',front:'Odd',coverage:'C0',type:'Blitz',who:'Both ILBs',tag:'3rd and long'},
  {name:'Tite Creeper 3',front:'Tite',coverage:'C3',type:'Sim',who:'Nickel, drop the end',tag:'3rd down'},
  {name:'Over Fire Zone 3',front:'Over',coverage:'C3',type:'Blitz',who:'Will + Sam',tag:'Red zone'},
  {name:'Tite Twist 4',front:'Tite',coverage:'C4',type:'Twist game',who:'E-T stunt',tag:'Long yardage'}],
ocalls:[
  {name:'Trips Rt Dagger',front:'Trips Rt',coverage:'Dagger',type:'Pass',who:'11',tag:'3rd down',pic:'Dagger'},
  {name:'Trips Rt Flood',front:'Trips Rt',coverage:'Flood',type:'Pass',who:'11',pic:'Flood Rt'},
  {name:'Trips Rt Smash',front:'Trips Rt',coverage:'Smash',type:'Pass',who:'11',tag:'Red zone',pic:'Smash'},
  {name:'Doubles Inside Zone',front:'Doubles',coverage:'Inside Zone',type:'Run',who:'11',pic:'Inside Zone'},
  {name:'Trey Rt Power',front:'Trey Rt',coverage:'Power',type:'Run',who:'12',tag:'Short yardage',pic:'Power'},
  {name:'Deuce Rt Counter',front:'Deuce Rt',coverage:'Counter',type:'Run',who:'12',pic:'Counter'},
  {name:'Doubles Bubble Read',front:'Doubles',coverage:'IZ / Bubble',type:'RPO',who:'11'},
  {name:'Empty Mesh',front:'Empty',coverage:'Mesh',type:'Pass',who:'10',tag:'2-minute'}]};
// Only the public "Try it" demo gets the sample book; ?demo stays a blank sandbox.
function isDemo(){return !user()&&!!(jb().demo&&jb().demo())&&!!window.jbDemoSample}
function takeDemo(){
  takeData(DEMO_BOOK);
  S.store.off.forEach(function(c){
    var d=DEMO_BOOK.ocalls.filter(function(x){return x.name===c.name})[0];
    var u=d&&d.pic&&jb().demoPic?jb().demoPic(d.pic):'';
    if(u){var k='demo:'+d.pic;S.mem[k]=u;c.imgs=[k];c.img=k}
  });
}
var loadP=null;
function load(){ // one load per signed-in user; callers can await the one in flight
  var key=user()?user().id:null;
  if(T&&key!==T.uid){T=null;S.view=false;S.viewError=''} // signed out or switched accounts while on the team playbook
  if(S.loadedFor===key&&loadP)return loadP;
  S.loadedFor=key;loadP=load1();return loadP;
}
async function load1(){
  var u=user();takeData(null);S.urls={};S.shareId=null;
  if(isDemo())takeDemo(); // fresh sample book every visit; demo edits are never stored
  else try{var r=localStorage.getItem(lsKey());if(r)takeData(JSON.parse(r))}catch(e){}
  if(u&&sb()){
    S.busy='Loading your playbook…';draw();
    try{
      var res=await sb().from(TABLE).select('data').eq('user_id',u.id).maybeSingle();
      if(res.error){S.setup=/does not exist|schema cache|404/i.test(res.error.message||'')||res.error.code==='42P01'||res.error.code==='PGRST205'}
      else if(res.data&&res.data.data){takeData(res.data.data);S.shareId=res.data.data.shareId||null}
    }catch(e){}
    S.busy='';
    await signUrls();
  }
  draw();
}
function save(){
  if(S.view||isDemo())return;
  try{localStorage.setItem(lsKey(),JSON.stringify(packData()))}catch(e){}
  var u=user();if(!u||!sb())return;
  if(window.JBAccess&&!window.JBAccess.canEdit()){toast('View only: choose a plan to save changes');return}
  if(S.shareId){clearTimeout(shareTimer);shareTimer=setTimeout(function(){publishShare().catch(function(){})},2500)}
  clearTimeout(saveTimer);
  saveTimer=setTimeout(pushOwn,600);
}
// The actual write of my own playbook. Never runs while someone else's playbook is on screen.
async function pushOwn(){
  saveTimer=null;
  var u=user();if(S.view||T||!u||!sb())return;
  try{
    var d=packData();d.shareId=S.shareId||null;
    var res=await sb().from(TABLE).upsert({user_id:u.id,data:d,updated_at:new Date().toISOString()},{onConflict:'user_id'});
    if(res.error){console.warn('Playbook save failed:',res.error);toast('Playbook could not be saved to the cloud')}
  }catch(e){console.warn(e)}
}
/* ---------- team playbook: a staff coach looking at the head coach's, read only ---------- */
// T is set while the head coach's playbook is on screen. My own is parked in T.own, untouched,
// and nothing is saved, uploaded or published until I switch back.
var T=null;
function teamMeta(){try{return jb().team?jb().team():null}catch(e){return null}}
function teamWho(){return T?T.who:''}
async function flushOwn(){ // anything of mine still waiting to be written goes out first, as mine
  if(saveTimer){clearTimeout(saveTimer);await pushOwn()}
  if(shareTimer){clearTimeout(shareTimer);shareTimer=null;try{await publishShare()}catch(e){}}
}
var teamBusy=false;
async function teamEnter(){
  var m=teamMeta(),u=user();if(!m||T||S.view||teamBusy||!u||!sb())return;
  teamBusy=true;
  try{await load();await flushOwn()}catch(e){}
  closeModal();sync();
  T={own:{store:S.store,side:S.side,shareId:S.shareId,urls:S.urls},role:m.role,who:m.teamName||m.ownerEmail||'your head coach',uid:u.id};
  S.view=true;S.viewError='';S.selecting=false;S.sel={};S.ty=S.a=S.b=null;S.mode='fc';S.shareId=null;S.urls={};takeData(null);
  S.busy='Loading the team playbook\u2026';shell();draw();
  var bad='';
  try{
    var r=await sb().rpc('jb_team_playbook');
    if(r.error)bad=/does not exist|schema cache|PGRST202/i.test(r.error.message||'')||r.error.code==='PGRST202'?'The team playbook is not switched on yet.':'The team playbook could not be loaded. Check your connection and try again.';
    else if(!r.data||!r.data.ok)bad='You do not have access to the team playbook right now. Ask your head coach.';
    else if(T){takeData(r.data.data);if(r.data.role)T.role=r.data.role}
  }catch(e){bad='The team playbook could not be loaded. Check your connection and try again.'}
  teamBusy=false;
  if(!T)return; // switched back while it was loading
  S.viewError=bad;S.busy='';shell();draw();
  if(!bad){await signUrls();if(T)draw()}
}
function teamExit(){
  if(!T)return;var o=T.own;T=null;
  S.view=false;S.viewError='';S.busy='';S.store=o.store;S.side=o.side;S.calls=S.store[S.side];S.shareId=o.shareId;S.urls=o.urls;
  S.selecting=false;S.sel={};S.ty=S.a=S.b=null;S.mode='fc';
  if(root){closeModal();shell();draw()}
}
function teamCanExport(){return !!T&&T.role==='creator'}
/* ---------- sending calls to another coach, and adding ones sent to me ---------- */
function canSend(){try{return !S.view&&!T&&!!user()&&!!(jb().canSend&&jb().canSend())}catch(e){return false}}
// Copy one stored picture to a new path. Tries a copy on the server, then download-and-upload.
async function copyPic(from,to){
  try{var r=await sb().storage.from(BUCKET).copy(from,to);if(r&&!r.error)return true}catch(e){}
  try{var d=await sb().storage.from(BUCKET).download(from);if(d&&d.data&&!d.error){var up=await sb().storage.from(BUCKET).upload(to,d.data,{contentType:'image/jpeg',upsert:true});if(up&&!up.error)return true}}catch(e){}
  return false;
}
function sendCalls(ids){
  if(!canSend())return;
  var list=S.calls.filter(function(c){return ids.indexOf(c.id)>=0});
  if(!list.length)return toast('Tap the '+SD().noun+' you want to send first.');
  var pics=0;list.forEach(function(c){pics+=c.imgs.length});
  if(pics>80)return toast('That is '+pics+' pictures. Send 80 or fewer at a time.');
  jb().sendCalls(list.map(function(c){return c.id}),list.map(function(c){return c.name}));
}
async function signUrls(){
  var u=user();if(!u||!sb())return;
  var paths=allImgsBoth().filter(function(p){return !S.urls[p]&&p.indexOf('mem:')!==0});
  for(var i=0;i<paths.length;i+=100){
    try{
      var res=await sb().storage.from(BUCKET).createSignedUrls(paths.slice(i,i+100),60*60*6);
      (res.data||[]).forEach(function(d){if(d&&d.signedUrl)S.urls[d.path]=d.signedUrl});
    }catch(e){}
  }
}
function srcOf(p){return p?(S.urls[p]||S.mem[p]||''):''}
function imgSrc(c){return srcOf(c.img)}
function imgSrcs(c){return c.imgs.map(srcOf).filter(Boolean)}
async function putImage(blob,label){
  var u=user();
  if(!u||!sb()){ // demo: keep the picture for this session only
    var k='mem:'+newId();S.mem[k]=URL.createObjectURL(blob);return k;
  }
  var path=u.id+'/'+Date.now()+'-'+String(label).replace(/[^a-z0-9]+/gi,'-').slice(0,40)+'.jpg';
  var res=await sb().storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:true});
  if(res.error)throw res.error;
  S.mem[path]=URL.createObjectURL(blob);
  return path;
}
// A play's video clip. Stored beside its pictures; 40 MB at most so it uploads and plays back anywhere.
var VIDEO_MAX=40*1024*1024;
async function putVideo(file,label){
  if(!/^video\//.test(file.type||''))throw new Error('That file is not a video');
  if(file.size>VIDEO_MAX)throw new Error('That video is '+Math.round(file.size/1048576)+' MB. The most is 40 MB: trim the clip and try again');
  var u=user();
  if(!u||!sb()){var k='mem:'+newId();S.mem[k]=URL.createObjectURL(file);return k}
  var ext=/mp4/.test(file.type)?'mp4':/quicktime/.test(file.type)?'mov':/webm/.test(file.type)?'webm':'mp4';
  var path=u.id+'/video/'+Date.now()+'-'+String(label).replace(/[^a-z0-9]+/gi,'-').slice(0,40)+'.'+ext;
  var res=await sb().storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:true});
  if(res.error)throw res.error;
  S.mem[path]=URL.createObjectURL(file);
  return path;
}
// Where the clip can be played from right now ('' if it cannot be reached).
async function videoUrl(c){
  var p=c&&c.video;if(!p)return '';
  if(S.mem[p])return S.mem[p];
  if(p.indexOf('mem:')===0||!sb())return '';
  try{var r=await sb().storage.from(BUCKET).createSignedUrl(p,60*60*6);if(r&&r.data&&r.data.signedUrl){S.mem[p]=r.data.signedUrl;return r.data.signedUrl}}catch(e){}
  return '';
}
async function removeImages(paths){
  var u=user();paths=paths.filter(function(p){return p&&p.indexOf('mem:')!==0});
  if(!u||!sb()||!paths.length)return;
  try{await sb().storage.from(BUCKET).remove(paths)}catch(e){}
}
function shrink(file,maxW){ // image file -> jpeg blob no wider than maxW
  return new Promise(function(ok,no){
    var im=new Image();
    im.onload=function(){
      var k=Math.min(1,maxW/im.width),cv=document.createElement('canvas');
      cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);
      var x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);
      cv.toBlob(function(b){b?ok(b):no(new Error('Could not read that picture'))},'image/jpeg',.8);
    };
    im.onerror=function(){no(new Error('Could not read that picture'))};
    im.src=URL.createObjectURL(file);
  });
}

/* ---------- view-only share link ---------- */
function shareUrl(){return location.origin+'/?playbook='+S.shareId}
async function publishShare(){ // writes a read-only snapshot anyone with the link can open
  var u=user();if(!u||!sb())throw new Error('Sign in to share your playbook.');
  if(T||S.view)throw new Error('Switch back to your own playbook to share it.');
  var urls={},paths=allImgsBoth().filter(function(p){return p.indexOf('mem:')!==0});
  for(var i=0;i<paths.length;i+=100){
    var r=await sb().storage.from(BUCKET).createSignedUrls(paths.slice(i,i+100),60*60*24*365);
    if(r.error)throw r.error;
    (r.data||[]).forEach(function(d){if(d&&d.signedUrl)urls[d.path]=d.signedUrl});
  }
  var snap=function(list){return list.map(function(c){
    return {name:c.name,front:c.front,coverage:c.coverage,type:c.type,who:c.who,snaps:c.snaps,tag:c.tag,notes:c.notes,link:c.link,u:urls[c.img]||'',us:c.imgs.map(function(p){return urls[p]}).filter(Boolean)};
  })};
  var payload={kind:'playbook',updated:new Date().toISOString(),side:S.side,calls:snap(S.store.def),ocalls:snap(S.store.off)};
  var res=null;
  if(S.shareId)res=await sb().from(SHARE_TABLE).update({game_name:'Playbook',data:payload}).eq('id',S.shareId).select('id').single();
  if(!S.shareId||res.error)res=await sb().from(SHARE_TABLE).insert({user_id:u.id,game_name:'Playbook',data:payload}).select('id').single();
  if(res.error)throw res.error;
  if(S.shareId!==res.data.id){S.shareId=res.data.id;save()}
  return S.shareId;
}
async function stopShare(){
  if(!S.shareId||!sb())return;
  clearTimeout(shareTimer);
  var res=await sb().from(SHARE_TABLE).update({game_name:'Playbook',data:{kind:'playbook',off:true}}).eq('id',S.shareId).select('id').single();
  if(res.error)throw res.error;
  S.shareId=null;save();
}
async function loadShared(id){
  S.view=true;S.busy='Loading playbook\u2026';draw();
  var bad='';
  try{
    var res=await sb().from(SHARE_TABLE).select('data').eq('id',id).single();
    var d=res.data&&res.data.data;
    if(res.error||!d||d.kind!=='playbook')bad='This playbook link was not found.';
    else if(d.off)bad='This playbook link has been turned off. Ask the coach who sent it for a new one.';
    else{
      takeData(d);
      [['def',d.calls],['off',d.ocalls]].forEach(function(pair){
        (pair[1]||[]).filter(function(c){return c&&c.name}).forEach(function(c,i){
          var us=Array.isArray(c.us)&&c.us.length?c.us:(c.u?[c.u]:[]),t=S.store[pair[0]][i];if(!t||!us.length)return;
          t.imgs=us.map(function(u,j){var k='v:'+pair[0]+':'+i+':'+j;S.mem[k]=u;return k});t.img=t.imgs[0];
        });
      });
    }
  }catch(e){bad='This playbook could not be loaded. Check your connection and try again.'}
  S.busy='';S.viewError=bad;draw();
}
function openShare(){
  if(!user()){modal('<div class="pbk-dh"><h2>Share</h2><button class="pbk-btn" data-act="mclose">Close</button></div><div class="pbk-form"><p>Sign up to share your playbook with your staff.</p></div>');return}
  var on=!!S.shareId;
  modal('<div class="pbk-dh"><h2>Share with your staff</h2><button class="pbk-btn" data-act="mclose">Close</button></div><div class="pbk-form">'+
    (on?'<p>Anyone with this link can look through your playbook. They cannot change it, and they do not need an account. It updates on its own when you edit calls.</p>'+
        '<label class="pbk-f"><span>View-only link</span><input id="pbkShareUrl" readonly value="'+esc(shareUrl())+'"/></label>'+
        '<div class="pbk-form-btns"><button class="pbk-btn pbk-danger" data-act="shareoff">Turn off link</button><button class="pbk-btn pbk-primary" data-act="sharecopy">Copy link</button></div>'
       :'<p>Create a view-only link to your playbook. Anyone with the link can look through your calls and play cards. They cannot change anything, and they do not need an account.</p>'+
        '<p>Treat the link like the playbook itself: anyone it gets forwarded to can open it. You can turn it off here at any time.</p>'+
        '<div class="pbk-form-btns"><span></span><button class="pbk-btn pbk-primary" data-act="shareon">Create view-only link</button></div>')+
    '<p class="pbk-staffnote"><b>Link or staff seat?</b> This link lets anyone <i>look</i> at your book. A coach you add under <b>Account &rarr; Your staff</b> gets their own login with their own cards and playbook, so they still need this link to see yours.</p>'+
    '<div class="pbk-msg" id="pbkShareMsg"></div></div>');
  var i=root.querySelector('#pbkShareUrl');if(i)i.addEventListener('focus',function(){i.select()});
}
function shareMsg(t){var m=root.querySelector('#pbkShareMsg');if(m)m.textContent=t}
async function shareOn(btn){
  btn.disabled=true;shareMsg('Creating your link\u2026');
  try{await publishShare();openShare();shareMsg('Link created. Copy it and send it to your staff.')}
  catch(e){btn.disabled=false;shareMsg('The link could not be created: '+(e.message||e))}
}
async function shareOff(btn){
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Tap again to turn off';return}
  btn.disabled=true;
  try{await stopShare();openShare();shareMsg('Link turned off. The old link no longer opens your playbook.')}
  catch(e){btn.disabled=false;shareMsg('The link could not be turned off: '+(e.message||e))}
}
function shareCopy(){
  var url=shareUrl(),i=root.querySelector('#pbkShareUrl');
  try{navigator.clipboard.writeText(url).then(function(){shareMsg('Link copied.')},function(){if(i){i.focus();i.select()}shareMsg('Press and hold the link to copy it.')})}
  catch(e){if(i){i.focus();i.select()}shareMsg('Press and hold the link to copy it.')}
}

/* ---------- CSV ---------- */
function parseCSV(text){
  var rows=[],row=[],cur='',q=false;text=text.replace(/^﻿/,'');
  for(var i=0;i<text.length;i++){
    var ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=ch}
    else if(ch==='"')q=true;
    else if(ch===','){row.push(cur);cur=''}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';rows.push(row);row=[]}
    else cur+=ch;
  }
  if(cur!==''||row.length){row.push(cur);rows.push(row)}
  return rows.filter(function(r){return r.some(function(c){return String(c).trim()!==''})});
}
function callsFromCSV(text){
  var rows=parseCSV(text);if(rows.length<2)throw new Error('That file has no calls in it.');
  var head=rows[0].map(function(h){return String(h).trim().toLowerCase()}),map={};
  SD().cols.forEach(function(c){for(var i=0;i<head.length;i++){if(map[c[0]]==null&&c[1].indexOf(head[i])>=0&&Object.keys(map).every(function(k){return map[k]!==i})){map[c[0]]=i;break}}});
  if(map.name==null)throw new Error('The file needs a column named "Call".');
  return normalize(rows.slice(1).map(function(r){
    var o={};Object.keys(map).forEach(function(k){o[k]=String(r[map[k]]==null?'':r[map[k]]).trim()});
    if(/^=?hyperlink/i.test(o.link||''))o.link='';
    return o;
  }),S.side);
}
function csvCell(v){v=String(v==null?'':v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function toCSV(list){
  var out=[SD().head.slice()];
  list.forEach(function(c){out.push([c.name,c.front,c.coverage,c.type,c.who,c.snaps||'',c.tag,c.pages&&c.pages.length?c.pages.join(', '):(c.page||''),c.link,c.notes])});
  return out.map(function(r){return r.map(csvCell).join(',')}).join('\n');
}
function download(name,text){
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}));a.download=name;
  document.body.appendChild(a);a.click();setTimeout(function(){a.remove()},100);
}
/* ---------- PDF pictures ---------- */
async function picturesFromPDF(file,onStep){
  if(!window.pdfjsLib)throw new Error('The PDF reader did not load. Check your connection and try again.');
  try{if(!window.pdfjsLib.GlobalWorkerOptions.workerSrc)window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'}catch(e){}
  var pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  var pages=[];S.calls.forEach(function(c){c.pages.forEach(function(n){if(n<=pdf.numPages&&pages.indexOf(n)<0)pages.push(n)})});
  pages.sort(function(a,b){return a-b});
  if(!pages.length)throw new Error('No call has a Slide number that matches a page in this PDF.');
  var old=[],done=0,byPage={};
  for(var i=0;i<pages.length;i++){
    var n=pages[i];onStep('Page '+n+' ('+(i+1)+' of '+pages.length+')');
    var pg=await pdf.getPage(n),vp=pg.getViewport({scale:1});vp=pg.getViewport({scale:Math.min(2,1100/vp.width)});
    var cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
    var cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);
    await pg.render({canvasContext:cx,viewport:vp}).promise;
    var blob=await new Promise(function(ok){cv.toBlob(ok,'image/jpeg',.76)});
    var path=await putImage(blob,'p'+n);
    byPage[n]=path;
  }
  S.calls.forEach(function(c){
    var next=c.pages.map(function(n){return byPage[n]}).filter(Boolean);if(!next.length)return;
    c.imgs.forEach(function(p){if(old.indexOf(p)<0)old.push(p)});c.imgs=next;c.img=next[0];done++;
  });
  removeImages(old.filter(function(p){return !used(p,null)}));
  save();
  return {pages:pages.length,calls:done};
}

/* ---------- view ---------- */
function pool0(){var q=S.q;return S.calls.filter(function(c){return !q||c.name.toLowerCase().indexOf(q)>=0})}
function k1(c){return S.mode==='fc'?[frontOf(c)]:covs(c)}
function k2(c){return S.mode==='fc'?covs(c):[frontOf(c)]}
function tally(items,key,fixed){
  var n={};items.forEach(function(c){[].concat(key(c)).forEach(function(k){n[k]=(n[k]||0)+1})});
  var keys=Object.keys(n).sort(function(x,y){
    var ix=fixed?fixed.indexOf(x):-1,iy=fixed?fixed.indexOf(y):-1;
    if(ix>=0||iy>=0)return (ix<0?99:ix)-(iy<0?99:iy);
    return n[y]-n[x]||x.localeCompare(y);
  });
  return keys.map(function(k){return [k,n[k]]});
}
function chipRow(act,list,sel,total){
  var h='<button class="pbk-chip'+(sel===null?' on':'')+'" data-act="'+act+'" data-v="">All <span>'+total+'</span></button>';
  list.forEach(function(e){h+='<button class="pbk-chip'+(sel===e[0]?' on':'')+'" data-act="'+act+'" data-v="'+esc(e[0])+'">'+esc(e[0])+' <span>'+e[1]+'</span></button>'});
  return h;
}
function typeClass(t){t=String(t).toLowerCase();return t==='base'?'base':t==='sim'?'sim':t==='blitz'?'blitz':/twist/.test(t)?'twist':
  t==='run'?'run':t==='pass'?'pass':t==='rpo'?'rpo':/screen/.test(t)?'screen':/play.?action|^pa$/.test(t)?'pa':/trick|gadget/.test(t)?'trick':'other'}
function has(arr,v){return arr.indexOf(v)>=0}

function shell(){
  root.innerHTML=
  '<div class="pbk-top">'+
    '<div class="pbk-brand"><img src="jb-icon.svg" alt="Juice Box"/><span>Playbook'+(T?' \u00b7 '+esc(teamWho())+' \u00b7 view only':S.view?' \u00b7 view only':'')+'</span></div>'+
    '<div class="pbk-top-right">'+
      ((T||(!S.view&&teamMeta()))?'<div class="pbk-seg pbk-whose" role="group" aria-label="Whose playbook"><button class="'+(T?'':'on')+'" data-act="mybook" aria-pressed="'+(T?'false':'true')+'">My playbook</button><button class="'+(T?'on':'')+'" data-act="teambook" aria-pressed="'+(T?'true':'false')+'">Team playbook</button></div>':'')+
      '<input class="pbk-search" id="pbkQ" type="search" placeholder="Search calls" aria-label="Search calls"/>'+
      (T?(teamCanExport()&&!S.viewError?'<button class="pbk-btn" data-act="selmode">Select &amp; export</button>':'')+'<button class="pbk-btn pbk-primary" data-act="close">Back to cards</button>':S.view?'':'<button class="pbk-btn" data-act="add">Add call</button>'+
      '<button class="pbk-btn" data-act="import">Import</button>'+
      '<button class="pbk-btn" data-act="selmode">Select &amp; export</button>'+
      '<button class="pbk-btn" data-act="share">Share</button>'+
      '<button class="pbk-btn pbk-primary" data-act="close">Back to cards</button>')+
    '</div>'+
  '</div>'+
  '<div class="pbk-main" id="pbkMain"></div><div id="pbkModal"></div>';
  root.querySelector('#pbkQ').addEventListener('input',function(e){S.q=e.target.value.trim().toLowerCase();draw()});
}
function draw(){
  if(!root)return;var main=root.querySelector('#pbkMain');if(!main)return;
  if(S.busy){main.innerHTML='<div class="pbk-empty"><p>'+esc(S.busy)+'</p></div>';return}
  var h='';
  if(S.view){
    if(S.viewError){main.innerHTML='<div class="pbk-empty"><h2>Playbook not available</h2><p>'+esc(S.viewError)+'</p></div>';return}
    if(!S.calls.length){main.innerHTML='<div class="pbk-empty"><h2>No calls yet</h2><p>'+(T?esc(teamWho())+' has not added anything to the playbook yet.':'This playbook is empty.')+'</p></div>';return}
  }
  else if(S.setup)h+='<div class="pbk-note">Playbook storage is not set up on this site yet, so changes stay on this device. Run supabase/playbook.sql once in Supabase to turn on cloud saving.</div>';
  else if(!user())h+='<div class="pbk-note">You are in demo mode. Sign up to save your playbook and its pictures.</div>';
  var sd=SD(),both=S.store.def.length&&S.store.off.length;
  var sideSeg=(!S.view||both)?'<div class="pbk-seg pbk-side" role="group" aria-label="Side of the ball">'+
    ['off','def'].map(function(k){return '<button class="'+(S.side===k?'on':'')+'" data-act="side" data-v="'+k+'">'+SIDES[k].name+'</button>'}).join('')+'</div>':'';
  if(!S.calls.length){
    main.innerHTML=h+(sideSeg?'<div class="pbk-bar">'+sideSeg+'</div>':'')+'<div class="pbk-empty"><h2>Build your '+sd.name.toLowerCase()+' playbook</h2>'+
      '<p>'+sd.empty+'</p>'+
      '<div class="pbk-empty-btns"><button class="pbk-btn pbk-primary" data-act="import">Import a call list</button>'+
      '<button class="pbk-btn" data-act="add">Add a call by hand</button></div></div>';
    return;
  }
  var z=pool0();
  if(S.ty!==null&&!z.some(function(c){return typeOf(c)===S.ty}))S.ty=null;
  var p=z.filter(function(c){return S.ty===null||typeOf(c)===S.ty});
  if(S.a!==null&&!p.some(function(c){return has(k1(c),S.a)})){S.a=null;S.b=null}
  var p1=S.a===null?p:p.filter(function(c){return has(k1(c),S.a)});
  if(S.b!==null&&!p1.some(function(c){return has(k2(c),S.b)}))S.b=null;
  var p2=S.b===null?p1:p1.filter(function(c){return has(k2(c),S.b)});S.shown=p2;
  var w1=(S.mode==='fc'?sd.K1:sd.K2).toLowerCase(),w2=(S.mode==='fc'?sd.K2:sd.K1).toLowerCase();
  h+='<div class="pbk-bar">'+sideSeg+'<div class="pbk-seg" role="group" aria-label="Sort order">'+
     '<button class="'+(S.mode==='fc'?'on':'')+'" data-act="mode" data-v="fc">'+sd.K1+', then '+sd.K2.toLowerCase()+'</button>'+
     '<button class="'+(S.mode==='cf'?'on':'')+'" data-act="mode" data-v="cf">'+sd.K2+', then '+sd.K1.toLowerCase()+'</button></div>'+
     '<span class="pbk-count">'+S.calls.length+' '+sd.noun+'</span></div>';
  if(S.selecting){
    var nSel=selected().length;
    h+='<div class="pbk-selbar" id="pbkSelBar"><b>'+(nSel?nSel+' selected':'Tap '+sd.noun+' to select them')+'</b>'+
      '<button class="pbk-btn" data-act="selshown">Select all shown ('+p2.length+')</button>'+
      (nSel?'<button class="pbk-btn" data-act="selclear">Clear</button>':'')+
      '<span class="pbk-selgap"></span><span class="pbk-selmsg" id="pbkExMsg"></span>'+
      '<button class="pbk-btn" data-act="expdf">PDF &middot; '+(nSel?nSel:'all '+S.calls.length)+'</button>'+
      '<button class="pbk-btn" data-act="exppt">PowerPoint &middot; '+(nSel?nSel:'all '+S.calls.length)+'</button>'+
      (canSend()?'<button class="pbk-btn" data-act="sendsel" title="Send the selected '+SD().noun+' to another coach">Send to a coach'+(nSel?' &middot; '+nSel:'')+'</button>':'')+
      '<button class="pbk-btn pbk-primary" data-act="seldone">Done</button></div>';
  }
  h+='<section class="pbk-step"><h3>'+sd.typeLabel+'</h3><div class="pbk-chips">'+chipRow('ty',tally(z,typeOf,sd.types),S.ty,z.length)+'</div></section>';
  h+='<section class="pbk-step"><h3>1 · Pick a '+w1+'</h3><div class="pbk-chips">'+chipRow('a',tally(p,k1),S.a,p.length)+'</div></section>';
  h+='<section class="pbk-step"><h3>2 · Pick a '+w2+(S.a?' in <b>'+esc(S.a)+'</b>':'')+'</h3><div class="pbk-chips">'+chipRow('b',tally(p1,k2),S.b,p1.length)+'</div></section>';
  h+='<section class="pbk-step"><h3>3 · Play cards ('+p2.length+')</h3><div class="pbk-cards">';
  if(!p2.length)h+='<div class="pbk-none">No '+sd.noun+' match. Clear the search to see them all.</div>';
  p2.slice().sort(function(x,y){return x.name.localeCompare(y.name,undefined,{numeric:true,sensitivity:'base'})}).forEach(function(c){
    var src=imgSrc(c);
    var on=S.selecting&&S.sel[c.id];
    h+='<button class="pbk-card'+(S.selecting?' pbk-selectable':'')+(on?' pbk-on':'')+'" data-act="'+(S.selecting?'tick':'open')+'" data-v="'+esc(c.id)+'"'+(S.selecting?' aria-pressed="'+(on?'true':'false')+'"':'')+'>'+
      (S.selecting?'<span class="pbk-check" aria-hidden="true">'+(on?'&#10003;':'')+'</span>':'')+
      (src?'<img loading="lazy" alt="" src="'+esc(src)+'"/>':'<div class="pbk-noimg">'+(S.view?'No picture':'No picture yet')+'</div>')+
      '<div class="pbk-card-b"><div class="pbk-card-n">'+esc(c.name)+'</div>'+
      '<div class="pbk-meta"><b>'+esc(frontOf(c))+'</b><span>'+esc(covs(c).join(' / '))+'</span>'+(c.imgs.length>1?'<span>'+c.imgs.length+' sheets</span>':'')+'</div>'+
      (c.who?'<div class="pbk-meta"><span>'+esc(S.side==='off'&&/^\d{2}$/.test(c.who)?c.who+' personnel':c.who)+'</span></div>':'')+
      '<div class="pbk-pills"><span class="pbk-ty pbk-ty-'+typeClass(typeOf(c))+'">'+esc(typeOf(c))+'</span>'+(c.video?'<span class="pbk-tag pbk-vtag">Video</span>':'')+'</div>'+
      '</div></button>';
  });
  h+='</div></section>';
  main.innerHTML=h;
}

/* ---------- modals ---------- */
function modal(html){var m=root.querySelector('#pbkModal');m.innerHTML=html?'<div class="pbk-ov" data-act="ov"><div class="pbk-dlg" role="dialog" aria-modal="true">'+html+'</div></div>':'';}
function closeModal(){if(S.pending){try{URL.revokeObjectURL(S.pending.url)}catch(e){}S.pending=null}modal('')}
function find(id){for(var i=0;i<S.calls.length;i++)if(S.calls[i].id===id)return S.calls[i];return null}

function openCard(id){
  var c=find(id);if(!c)return;var src=imgSrc(c);
  var sd=SD(),rows=[[sd.K1,frontOf(c)],[sd.K2,covs(c).join(' / ')],[sd.typeLabel,typeOf(c)],[sd.who,c.who||'None']];
  modal('<div class="pbk-dh"><h2>'+esc(c.name)+'</h2><div>'+(S.view?'':'<button class="pbk-btn" data-act="edit" data-v="'+esc(c.id)+'">Edit</button> ')+
    '<span class="pbk-expwrap"><button class="pbk-btn" data-act="exp" aria-haspopup="menu" aria-expanded="false">Export</button><span class="pbk-expmenu" role="menu" hidden>'+
      '<button role="menuitem" data-act="expdo" data-v="pic|'+esc(c.id)+'"'+(src?'':' disabled')+'><b>Picture</b><i>'+(src?(c.imgs.length>1?'The '+c.imgs.length+' pictures of this play, as .jpg':'The picture of this play, as a .jpg'):'No picture yet')+'</i></button>'+
      '<button role="menuitem" data-act="expdo" data-v="pdf|'+esc(c.id)+'"><b>PDF</b><i>'+(c.imgs.length>1?'One page per sheet, ready to print':'One page, ready to print')+'</i></button>'+
      '<button role="menuitem" data-act="expdo" data-v="pptx|'+esc(c.id)+'"><b>PowerPoint</b><i>'+(c.imgs.length>1?'One slide per sheet':'One slide')+'</i></button>'+
      '<button role="menuitem" data-act="expdo" data-v="vid|'+esc(c.id)+'"'+(c.video?'':' disabled')+'><b>Video</b><i>'+(c.video?'The clip, as it was uploaded':'No video yet. Add one in Edit')+'</i></button>'+
      (S.view||!jb().teachingCard?'':'<button role="menuitem" data-act="expdo" data-v="tc|'+esc(c.id)+'"'+(src&&c.video?'':' disabled')+'><b>Teaching Card</b><i>'+(src&&c.video?'The play and the video together':'Needs a picture and a video')+'</i></button>')+
    '</span></span> '+(canSend()?'<button class="pbk-btn" data-act="sendone" data-v="'+esc(c.id)+'">Send to a coach</button> ':'')+'<button class="pbk-btn" data-act="mclose">Close</button></div></div>'+
    (src?c.imgs.map(function(q,j){return {u:srcOf(q),j:j}}).filter(function(x){return x.u}).map(function(x,i,a){var u=x.u,j=x.j;return (a.length>1?'<div class="pbk-sheet">Sheet '+(i+1)+' of '+a.length+'</div>':'')+'<img class="pbk-big" alt="'+esc(c.name)+' sheet '+(i+1)+'" src="'+esc(u)+'"/>'+
      (!S.view&&c.src&&c.src[c.imgs[j]]?'<div class="pbk-tocard">'+(isSheet(c,j)?'<button class="pbk-btn pbk-primary" data-act="editsheet" data-v="'+esc(c.id)+'|'+j+'">Edit notes</button>':'')+'<button class="pbk-btn" data-act="tocard" data-v="'+esc(c.id)+'|'+j+'">Open in editor</button><span>'+(isSheet(c,j)?'Edit notes opens this play sheet so you can change the notes and update this picture. ':'')+'Open in editor opens the card this was made from'+(c.src[c.imgs[j]].file?', in '+esc(c.src[c.imgs[j]].file):'')+'.</span></div>':'')}).join(''):'<div class="pbk-noimg pbk-big">'+(S.view?'No picture for this call.':'No picture yet. Edit this call to add one.')+'</div>')+
    (c.video?'<div class="pbk-vid"><video id="pbkVid" controls playsinline preload="metadata"></video><span id="pbkVidMsg">Loading the video\u2026</span></div>':'')+
    '<div class="pbk-db"><dl>'+rows.map(function(r){return '<div><dt>'+r[0]+'</dt><dd>'+esc(r[1])+'</dd></div>'}).join('')+'</dl>'+
    (c.notes?'<p class="pbk-notes">'+esc(c.notes)+'</p>':'')+
    (/^https?:\/\//i.test(c.link)?'<a href="'+esc(c.link)+'" target="_blank" rel="noopener">Open the slide</a>':'')+'</div>');
  if(c.video)videoUrl(c).then(function(u){var v=root.querySelector('#pbkVid'),m=root.querySelector('#pbkVidMsg');if(!v)return;
    if(u){v.src=u;if(m)m.remove()}else{v.remove();if(m)m.textContent='The video could not be loaded.'}});
}
// Export from one open play: its picture(s), its video, or both as a Teaching Card.
async function exportOne(kind,id,btn){
  var c=find(id);if(!c)return;
  var base=String(c.name).replace(/[^a-z0-9]+/gi,'_').replace(/^_+|_+$/g,'')||'play',was=btn?btn.innerHTML:'';
  function busy(t){if(btn){btn.disabled=true;btn.innerHTML='<b>'+t+'</b>'}}
  function done(){if(btn){btn.disabled=false;btn.innerHTML=was}}
  // The picture or clip is usually already on screen, so the browser has a copy it fetched for display.
  // Safari will not hand that copy to a script, so ask for a fresh one; if that fails too, try plainly.
  async function blobOf(u){
    if(/^(blob|data):/.test(u)){var r0=await fetch(u);return await r0.blob()}
    try{var r=await fetch(u,{cache:'no-store'});if(r.ok)return await r.blob()}catch(e){}
    var r2=await fetch(u);if(!r2.ok)throw new Error('not found');return await r2.blob()}
  // A file ready from an earlier tap: phones only open the share sheet from the tap itself.
  if(btn&&btn._ready){var rf=btn._ready;btn._ready=null;btn.innerHTML=btn._was||btn.innerHTML;
    try{await navigator.share({files:rf})}catch(e){}return}
  // On a phone or tablet the files go to the share sheet (Save to Photos, Files, AirDrop); on a computer they download.
  async function give(items,okMsg){
    var files=null,touch=!!(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
    try{files=items.map(function(x){return new File([x.blob],x.name,{type:x.type||x.blob.type||'application/octet-stream'})})}catch(e){files=null}
    if(touch&&files&&navigator.canShare&&navigator.share&&navigator.canShare({files:files})){
      try{await navigator.share({files:files});done();return}
      catch(e){
        if(e&&e.name==='AbortError'){done();return}
        done();if(btn){btn._ready=files;btn._was=was;btn.innerHTML='<b>Ready: tap to save</b><i>Opens Save to Photos, Files and AirDrop</i>'}return}
    }
    items.forEach(function(x){saveBlob(x.blob,x.name)});done();toast(okMsg);
  }
  try{
    if(kind==='pic'){
      var us=imgSrcs(c);if(!us.length)return;busy('Getting the picture\u2026');
      var pics=[];for(var i=0;i<us.length;i++){if(us.length>1)busy('Picture '+(i+1)+' of '+us.length+'\u2026');pics.push({blob:await blobOf(us[i]),name:base+(us.length>1?'_'+(i+1):'')+'.jpg',type:'image/jpeg'})}
      return give(pics,us.length>1?us.length+' pictures saved':'Picture saved')}
    if(kind==='pdf'||kind==='pptx'){ // the same pages the Playbook's own PDF and PowerPoint export make, for this one play
      busy(kind==='pdf'?'Making the PDF\u2026':'Making the PowerPoint\u2026');
      var r=await buildPages([c],function(){});
      var doc=kind==='pdf'?{blob:makePDF(r.pages),name:base+'.pdf',type:'application/pdf'}:{blob:await makePPTX(r.pages,c.name),name:base+'.pptx',type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
      return give([doc],(kind==='pdf'?'PDF':'PowerPoint')+' saved'+(r.miss?'. '+r.miss+' picture'+(r.miss===1?'':'s')+' could not be loaded and got a text page instead':''))}
    var vu=await videoUrl(c);if(!vu){toast('The video could not be loaded. Check your connection.');return}
    if(kind==='vid'){busy('Getting the video\u2026');var vb=await blobOf(vu);
      var ext=(/\.([a-z0-9]{3,4})$/i.exec(c.videoName||c.video)||[])[1]||(/mp4/.test(vb.type)?'mp4':/webm/.test(vb.type)?'webm':'mp4');
      return give([{blob:vb,name:base+'.'+ext.toLowerCase(),type:vb.type||'video/mp4'}],'Video saved')}
    if(kind==='tc'){
      var pu=imgSrc(c);if(!pu||!jb().teachingCard)return;busy('Opening\u2026');
      var film=await blobOf(vu),pic=URL.createObjectURL(await blobOf(pu));
      if(!/^video\//.test(film.type||''))film=new Blob([film],{type:/\.webm$/i.test(c.video)?'video/webm':/\.mov$/i.test(c.video)?'video/quicktime':'video/mp4'});
      done();closeModal();
      var ok=await jb().teachingCard({name:c.name,pic:pic,film:film});
      if(!ok)toast('The Teaching Card could not be opened.');
    }
  }catch(e){done();toast(kind==='pic'?'The picture could not be saved. Check your connection.':kind==='pdf'||kind==='pptx'?'That could not be made: '+(e.message||e):'The video could not be loaded. Check your connection.')}
}
// Was picture j of this call made in the Play sheet editor (not a plain card picture)? New ones say so;
// older ones are told by the name the picture was stored under.
function isSheet(c,j){var p=c.imgs[j],s=c.src&&c.src[p];return !!s&&(s.kind==='sheet'||(s.kind==null&&/-sheet/.test(String(p))))}
function opts(id,vals){return '<datalist id="'+id+'">'+vals.map(function(v){return '<option value="'+esc(v)+'">'}).join('')+'</datalist>'}
function uniq(fn){var o={};S.calls.forEach(function(c){[].concat(fn(c)).forEach(function(v){if(v)o[v]=1})});return Object.keys(o).sort()}
function field(label,id,val,extra){return '<label class="pbk-f"><span>'+label+'</span><input id="'+id+'" value="'+esc(val)+'" '+(extra||'')+'/></label>'}
function sheetGuide(c){
  var P=S.pending,sd=SD();if(!P)return '';
  var thing=S.side==='off'?'play':'call';
  var other=S.side==='off'?'def':'off';
  return '<div class="pbk-guide"><img src="'+esc(P.url)+'" alt="'+esc(P.label)+'"/><div>'+
    '<b>Your '+esc(P.label)+' is attached.</b>'+
    '<p class="pbk-guide-side">Going into your <b>'+sd.name+'</b> playbook. <button type="button" class="pbk-linkbtn" data-act="pendside" data-v="'+other+'">Put it in '+SIDES[other].name+' instead</button></p>'+
    (c?'<p>You already have a '+thing+' named <b>'+esc(c.name)+'</b>, so this '+esc(P.label)+' goes on it.</p>'+
       '<div class="pbk-radio"><label><input type="radio" name="pfHow" value="add" checked/> Add it as another sheet ('+(c.imgs.length+1)+' total)</label>'+
       '<label><input type="radio" name="pfHow" value="replace"/> Replace the '+(c.imgs.length===1?'current sheet':'current '+c.imgs.length+' sheets')+'</label></div>'
     :'<ol><li>Check the '+thing+' name.</li><li>Pick a <b>'+sd.K1+'</b> and <b>'+sd.K2+'</b> you already have, or type a new one. That\'s how you\'ll find it: '+sd.typeLabel.toLowerCase()+' &rarr; '+sd.K1.toLowerCase()+' &rarr; '+sd.K2.toLowerCase()+'.</li><li>Set the <b>'+sd.typeLabel+'</b>, then Save.</li></ol>')+
    '</div></div>';
}
// Tap one of the fronts (formations) or coverages (concepts) already in this playbook, or type a new one.
function pickRow(target,vals,cur){
  if(!vals.length)return '';
  return '<div class="pbk-picks" data-for="'+target+'">'+vals.map(function(v){return '<button type="button" data-act="pick" data-v="'+esc(v)+'" class="'+(v===cur?'on':'')+'">'+esc(v)+'</button>'}).join('')+'</div>';
}
function openForm(id){
  var sd=SD(),c=id?find(id):null,P=S.pending,v=c||{name:P?P.name:'',front:P&&P.front?P.front:(S.mode==='fc'&&S.a?S.a:''),coverage:P&&P.coverage?P.coverage:(S.mode==='cf'&&S.a?S.a:''),type:P&&P.type?P.type:(S.ty||sd.defType),who:'',snaps:'',tag:'',page:'',link:'',notes:''};
  modal('<div class="pbk-dh"><h2>'+(P?'Add '+esc(P.label)+' to '+sd.name+' playbook':c?'Edit call':'Add a call')+'</h2><button class="pbk-btn" data-act="mclose">Cancel</button></div>'+
    '<form class="pbk-form'+(P?' pbk-from-sheet':'')+'" id="pbkForm" data-id="'+esc(c?c.id:'')+'">'+sheetGuide(c)+
    field('Call name','pfName',v.name,'required placeholder="'+esc(sd.ph.name)+'"')+
    '<div class="pbk-f2"><div class="pbk-fcol">'+field(sd.K1,'pfFront',v.front,'list="pdlF" placeholder="'+esc(P?'Pick one below or type a new one':sd.ph.k1)+'"')+pickRow('pfFront',uniq(function(x){return x.front}),v.front)+'</div>'+
      '<div class="pbk-fcol">'+field(sd.K2,'pfCov',v.coverage,'list="pdlC" placeholder="'+esc(P?'Pick one below or type a new one':sd.ph.k2)+'"')+pickRow('pfCov',uniq(function(x){return covs(x).filter(function(k){return k!==sd.no2})}),v.coverage)+'</div></div>'+
    '<div class="pbk-f2"><div class="pbk-fcol">'+field(sd.typeLabel,'pfType',v.type,'list="pdlT" placeholder="'+esc(sd.ph.type)+'"')+
        pickRow('pfType',sd.types.concat(uniq(function(x){return x.type}).filter(function(t){return sd.types.indexOf(t)<0})),v.type)+'</div>'+
      '<div class="pbk-fcol">'+field(sd.who,'pfWho',v.who,'list="pdlW" placeholder="'+esc(sd.ph.who)+'"')+pickRow('pfWho',uniq(function(x){return x.who}),v.who)+'</div></div>'+
      '<label class="pbk-f"><span>Video (optional)'+(c&&c.video?': '+esc(c.videoName||'a clip is attached')+'. Choosing another replaces it':', up to 40 MB')+'</span><input id="pfVid" type="file" accept="video/*"/></label>'+
    (c&&c.video?'<label class="pbk-chk"><input type="checkbox" id="pfVidRm"/> Remove the video from this call</label>':'')+
    '<label class="pbk-f"><span>Notes (optional)</span><textarea id="pfNotes" rows="2">'+esc(v.notes)+'</textarea></label>'+
    (P?'':'<label class="pbk-f"><span>Pictures of the play'+(c&&c.img?' (leave empty to keep the current '+c.imgs.length+'; choosing new ones replaces them)':' (pick more than one for several sheets)')+'</span><input id="pfImg" type="file" accept="image/*" multiple/></label>')+
    opts('pdlF',uniq(function(x){return x.front}))+opts('pdlC',uniq(function(x){return covs(x).filter(function(k){return k!==sd.no2})}))+
    opts('pdlT',sd.types.concat(uniq(function(x){return x.type}).filter(function(t){return sd.types.indexOf(t)<0})))+opts('pdlW',uniq(function(x){return x.who}))+opts('pdlG',uniq(function(x){return x.tag}))+
    '<div class="pbk-form-btns">'+(c?'<button type="button" class="pbk-btn pbk-danger" data-act="del" data-v="'+esc(c.id)+'">Delete call</button>':'<span></span>')+
    '<button type="submit" class="pbk-btn pbk-primary" id="pfSave">Save call</button></div><div class="pbk-msg" id="pfMsg"></div></form>');
  var f=root.querySelector('#pbkForm');
  f.addEventListener('submit',function(e){e.preventDefault();saveForm(f)});
  ['pfFront','pfCov','pfType','pfWho'].forEach(function(k){var e=root.querySelector('#'+k);if(e)e.addEventListener('input',function(){e.classList.remove('pbk-need');var r=root.querySelector('.pbk-picks[data-for="'+k+'"]');if(r)r.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-v')===e.value)})})});
  var n=root.querySelector('#pfName');
  if(P){['pfFront','pfCov'].forEach(function(k){var e=root.querySelector('#'+k);if(e&&!e.value)e.classList.add('pbk-need')});
    var first=root.querySelector('.pbk-need');if(first)first.focus();else if(n)n.focus();}
  else if(n&&!c)n.focus();
}
function val(id){var e=root.querySelector('#'+id);return e?String(e.value).trim():''}
async function saveForm(f){
  var id=f.getAttribute('data-id'),c=id?find(id):null,msg=root.querySelector('#pfMsg'),btn=root.querySelector('#pfSave');
  var name=val('pfName');if(!name){msg.textContent='Give the call a name.';return}
  // A video that cannot be taken is turned away before anything is uploaded or changed.
  var vi0=root.querySelector('#pfVid'),vf0=vi0&&vi0.files&&vi0.files[0];
  if(vf0&&!/^video\//.test(vf0.type||'')){msg.textContent='That file is not a video. Pick a video, or take it off to save the rest.';return}
  if(vf0&&vf0.size>VIDEO_MAX){msg.textContent='That video is '+Math.round(vf0.size/1048576)+' MB. The most is 40 MB: trim the clip, or take it off to save the rest.';return}
  btn.disabled=true;msg.textContent='Saving…';
  var o=c||{id:newId(),img:'',imgs:[]};
  o.name=name;o.front=val('pfFront');o.coverage=val('pfCov');o.type=val('pfType')||SD().defType;o.who=val('pfWho');
  o.snaps=o.snaps||0;o.tag=o.tag||'';o.pages=Array.isArray(o.pages)?o.pages:[];o.page=o.pages[0]||0;o.link=o.link||'';o.notes=val('pfNotes'); // snaps, tag and slide numbers are no longer on the form: what a call already has is kept
  var fi=root.querySelector('#pfImg'),files=fi?[].slice.call(fi.files||[]):[],P=S.pending;
  try{
    if(P){
      var path=await putImage(P.blob,name+(P.label==='card'?'-card':'-sheet')),how=root.querySelector('input[name="pfHow"]:checked');
      if(c&&how&&how.value==='add'){o.imgs=o.imgs.concat([path])}
      else{var gone=o.imgs.slice();o.imgs=[path];removeImages(gone.filter(function(p){return !used(p,o)}))}
      o.img=o.imgs[0];
      var keepSrc={};o.imgs.forEach(function(p){if(o.src&&o.src[p])keepSrc[p]=o.src[p]});if(P.src)keepSrc[path]=P.src;o.src=keepSrc;
    }else if(files.length){
      var old=o.imgs.slice(),next=[];
      for(var i=0;i<files.length;i++)next.push(await putImage(await shrink(files[i],1400),name+'-'+(i+1)));
      o.imgs=next;o.img=next[0];o.src={};
      removeImages(old.filter(function(p){return !used(p,o)}));
    }
  }catch(e){btn.disabled=false;msg.textContent='The picture did not upload: '+(e.message||e)+'. The rest was not saved.';return}
  // The video: a new one replaces the old; the tick box takes it off.
  var vi=root.querySelector('#pfVid'),vf=vi&&vi.files&&vi.files[0],vrm=root.querySelector('#pfVidRm');
  try{
    if(vf){msg.textContent='Uploading the video\u2026 ('+Math.max(1,Math.round(vf.size/1048576))+' MB)';
      var vp=await putVideo(vf,name),oldv=o.video;o.video=vp;o.videoName=String(vf.name||'').slice(0,80);if(oldv&&oldv!==vp)removeImages([oldv])}
    else if(vrm&&vrm.checked&&o.video){removeImages([o.video]);o.video='';o.videoName=''}
  }catch(e){btn.disabled=false;msg.textContent='The video did not upload: '+(e.message||e)+'. The call was not saved. Try again, or take the video off to save the rest.';return}
  if(!c)S.calls.push(o);
  var fromSheet=!!P;
  if(S.q&&String(o.name||'').toLowerCase().indexOf(S.q)<0)clearSearch(); // never hide the call that was just saved
  save();closeModal();draw();toast(fromSheet?'Added to your '+SD().name.toLowerCase()+' playbook':c?'Call updated':(S.side==='off'?'Play added':'Call added'));
  if(fromSheet)openCard(o.id);
}
function delCall(id,btn){
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Tap again to delete';return}
  var c=find(id);if(!c)return;
  S.calls=S.calls.filter(function(x){return x.id!==id});
  removeImages(c.imgs.filter(function(p){return !used(p,null)}).concat(c.video?[c.video]:[]));
  save();closeModal();draw();toast('Call deleted');
}
function openImport(){
  var n=S.calls.length,withPage=S.calls.filter(function(c){return c.pages.length>0}).length;
  var sd=SD();
  modal('<div class="pbk-dh"><h2>Import '+sd.name.toLowerCase()+'</h2><button class="pbk-btn" data-act="mclose">Close</button></div><div class="pbk-form">'+
    '<p class="pbk-side-note">This imports into your <b>'+sd.name.toLowerCase()+'</b> playbook. Switch sides at the top of the Playbook to import the other one.</p>'+
    '<h3>1 · Call list</h3><p>Upload a CSV with one '+(S.side==='off'?'play':'call')+' per row. Columns: '+sd.head.join(', ')+'. Only Call is required. In Excel or Google Sheets, use File, Download, CSV.</p>'+
    '<div class="pbk-row"><button class="pbk-btn" data-act="tpl">Download a blank template</button>'+(n?'<button class="pbk-btn" data-act="export">Download my calls</button>':'')+'</div>'+
    (n?'<div class="pbk-radio"><label><input type="radio" name="pbkHow" id="pbkHowAdd" value="add" checked/> Add to my '+n+' '+sd.noun+' (same name and '+sd.K1.toLowerCase()+' gets updated)</label>'+
       '<label><input type="radio" name="pbkHow" id="pbkHowRep" value="replace"/> Replace all '+n+' '+sd.noun+'</label></div>':'')+
    '<label class="pbk-f"><span>Call list file (.csv)</span><input id="pbkCsv" type="file" accept=".csv,text/csv"/></label>'+
    '<h3>2 · Pictures from your playbook PDF</h3><p>Upload the playbook as a PDF. Each call that has a Slide number gets that page as its picture. A call with several numbers (2, 3, 9) gets every one of those sheets.'+(n?' '+withPage+' of your '+n+' calls have a Slide number.':'')+'</p>'+
    '<label class="pbk-f"><span>Playbook file (.pdf)</span><input id="pbkPdf" type="file" accept="application/pdf,.pdf"/></label>'+
    '<div class="pbk-msg" id="pbkImpMsg"></div></div>');
  root.querySelector('#pbkCsv').addEventListener('change',function(e){var f=e.target.files[0];if(f)importCSV(f)});
  root.querySelector('#pbkPdf').addEventListener('change',function(e){var f=e.target.files[0];if(f)importPDF(f)});
}
function impMsg(t){var m=root.querySelector('#pbkImpMsg');if(m)m.textContent=t}
async function importCSV(file){
  try{
    var list=callsFromCSV(await file.text()),rep=root.querySelector('#pbkHowRep'),added=0,updated=0;
    if(rep&&rep.checked){
      var gone=allImgs();
      S.calls=list;added=list.length;removeImages(gone);
    }else{
      list.forEach(function(c){
        var hit=null;S.calls.forEach(function(x){if(x.name.toLowerCase()===c.name.toLowerCase()&&x.front.toLowerCase()===c.front.toLowerCase())hit=x});
        if(hit){var img=hit.img,imgs=hit.imgs,id=hit.id;Object.keys(c).forEach(function(k){hit[k]=c[k]});hit.id=id;hit.img=img;hit.imgs=imgs;updated++}else{S.calls.push(c);added++}
      });
    }
    S.ty=S.a=S.b=null;save();draw();openImport();
    impMsg('Call list imported: '+added+' added'+(updated?', '+updated+' updated':'')+'. Now add the playbook PDF below for pictures, or close this.');
  }catch(e){impMsg(e.message||String(e))}
}
async function importPDF(file){
  if(!S.calls.length){impMsg('Import your call list first, so each page has a call to go with.');return}
  try{
    var r=await picturesFromPDF(file,function(t){impMsg('Adding pictures… '+t)});
    draw();impMsg('Done. '+r.pages+' pages became pictures for '+r.calls+' calls.');toast('Pictures added');
  }catch(e){impMsg('The PDF import stopped: '+(e.message||e))}
}

/* ---------- select & export ---------- */
function selected(){return S.calls.filter(function(c){return S.sel[c.id]})}
// Playbook order: pressure / play type, then front (formation), coverage (concept), name.
function inBookOrder(list){
  var ty=SD().types;
  function ti(c){var i=ty.indexOf(typeOf(c));return i<0?ty.length:i}
  return list.slice().sort(function(a,b){return ti(a)-ti(b)||frontOf(a).localeCompare(frontOf(b))||covs(a)[0].localeCompare(covs(b)[0])||a.name.localeCompare(b.name)});
}
function loadImg(src){
  return new Promise(function(ok,no){
    fetch(src).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.blob()}).then(function(b){
      var u=URL.createObjectURL(b),im=new Image();
      im.onload=function(){ok(im);setTimeout(function(){URL.revokeObjectURL(u)},1000)};
      im.onerror=function(){no(new Error('Could not read a picture'))};im.src=u;
    }).catch(no);
  });
}
function toJpeg(cv){
  var raw=atob(cv.toDataURL('image/jpeg',0.88).split(',')[1]),b=new Uint8Array(raw.length);
  for(var i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);
  return {bytes:b,w:cv.width,h:cv.height,data:'data:image/jpeg;base64,'+btoa(raw)};
}
function imgPage(im){
  var k=Math.min(1,2000/Math.max(im.width,im.height)),cv=document.createElement('canvas');
  cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);
  var x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);
  return toJpeg(cv);
}
// A call with no picture still gets a page: its name and details, so the export has every call.
function textPage(c){
  var sd=SD(),cv=document.createElement('canvas');cv.width=1500;cv.height=2000;
  var x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,1500,2000);
  x.fillStyle='#111';x.textBaseline='top';x.font='bold 84px Arial, sans-serif';
  var y=140;
  String(c.name).toUpperCase().split(/\s+/).reduce(function(lines,w){var l=lines[lines.length-1];if(l&&x.measureText(l+' '+w).width<1260)lines[lines.length-1]=l+' '+w;else lines.push(w);return lines},[]).forEach(function(l){x.fillText(l,120,y);y+=100});
  x.fillRect(120,y+20,1260,6);y+=90;
  [[sd.K1,frontOf(c)],[sd.K2,covs(c).join(' / ')],[sd.typeLabel,typeOf(c)],[sd.who,c.who]].forEach(function(r){
    if(!r[1])return;x.font='bold 40px Arial, sans-serif';x.fillStyle='#666';x.fillText(String(r[0]).toUpperCase(),120,y);
    x.font='56px Arial, sans-serif';x.fillStyle='#111';x.fillText(r[1],520,y-8);y+=100;
  });
  if(c.notes){x.font='44px Arial, sans-serif';x.fillStyle='#333';y+=30;
    String(c.notes).split(/\s+/).reduce(function(lines,w){var l=lines[lines.length-1];if(l&&x.measureText(l+' '+w).width<1260)lines[lines.length-1]=l+' '+w;else lines.push(w);return lines},[]).slice(0,12).forEach(function(l){x.fillText(l,120,y);y+=60})}
  x.font='italic 36px Arial, sans-serif';x.fillStyle='#999';x.fillText('No picture yet',120,1860);
  return toJpeg(cv);
}
async function buildPages(list,say){
  var out=[],nImgs=0,miss=0;list.forEach(function(c){nImgs+=Math.max(1,c.imgs.length)});
  for(var i=0;i<list.length;i++){
    var c=list[i],srcs=imgSrcs(c);
    if(!srcs.length){out.push(textPage(c));say('Page '+out.length+' of '+nImgs);continue}
    for(var j=0;j<srcs.length;j++){
      say('Page '+(out.length+1)+' of '+nImgs);
      try{out.push(imgPage(await loadImg(srcs[j])))}catch(e){miss++;out.push(textPage(c))}
    }
  }
  return {pages:out,miss:miss};
}
// PDF with one JPEG per page; each page takes its picture's shape (long side 10 in).
function makePDF(pages){
  var enc=new TextEncoder(),parts=[],len=0,offs=[];
  function add(v){var b=typeof v==='string'?enc.encode(v):v;parts.push(b);len+=b.length}
  function obj(n,body){offs[n]=len;add(n+' 0 obj\n');body.forEach(add);add('\nendobj\n')}
  add('%PDF-1.4\n%âãÏÓ\n');
  var n=pages.length,kids=[];for(var i=0;i<n;i++)kids.push((3+i*3)+' 0 R');
  obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2,['<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+n+' >>']);
  pages.forEach(function(j,i){
    var k=720/Math.max(j.w,j.h),pw=Math.round(j.w*k*100)/100,ph=Math.round(j.h*k*100)/100;
    var p=3+i*3,im=p+1,ct=p+2,cs='q '+pw+' 0 0 '+ph+' 0 0 cm /Im Do Q';
    obj(p,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im '+im+' 0 R >> >> /Contents '+ct+' 0 R >>']);
    obj(im,['<< /Type /XObject /Subtype /Image /Width '+j.w+' /Height '+j.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+j.bytes.length+' >>\nstream\n',j.bytes,'\nendstream']);
    obj(ct,['<< /Length '+cs.length+' >>\nstream\n'+cs+'\nendstream']);
  });
  var total=3+n*3,xref=len;
  add('xref\n0 '+total+'\n0000000000 65535 f \n');
  for(var q=1;q<total;q++)add(('0000000000'+offs[q]).slice(-10)+' 00000 n \n');
  add('trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
var pptxP=null;
function loadPptx(){
  if(window.PptxGenJS)return Promise.resolve();
  if(!pptxP)pptxP=new Promise(function(ok,no){
    var sc=document.createElement('script');sc.src='vendor/pptxgen.bundle.js';
    sc.onload=function(){window.PptxGenJS?ok():no(new Error('PowerPoint maker did not load'))};
    sc.onerror=function(){pptxP=null;no(new Error('PowerPoint maker did not load. Check your connection.'))};
    document.head.appendChild(sc);
  });
  return pptxP;
}
async function makePPTX(pages,name){
  await loadPptx();
  var pp=new window.PptxGenJS(),tall=pages.filter(function(j){return j.h>j.w}).length>=pages.length/2;
  var W=tall?7.5:13.333,H=tall?10:7.5;
  pp.defineLayout({name:'JB',width:W,height:H});pp.layout='JB';pp.title=name;
  pages.forEach(function(j){
    var sl=pp.addSlide();sl.background={color:'FFFFFF'};
    var k=Math.min(W/j.w,H/j.h),w=j.w*k,h=j.h*k;
    sl.addImage({data:j.data,x:(W-w)/2,y:(H-h)/2,w:w,h:h});
  });
  return pp.write({outputType:'blob'});
}
function saveBlob(blob,name){
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},4000);
}
var exporting=false;
async function doExport(kind){
  if(exporting)return;exporting=true;
  var m=root.querySelector('#pbkExMsg'),say=function(t){if(m)m.textContent=t};
  var sel=selected(),list=inBookOrder(sel.length?sel:S.calls),sd=SD();
  root.querySelectorAll('[data-act=expdf],[data-act=exppt]').forEach(function(b){b.disabled=true});
  try{
    var r=await buildPages(list,say);
    var base=(S.side==='off'?'offense':'defense')+'-playbook'+(sel.length?'-'+sel.length+'-'+sd.noun:'');
    say(kind==='pdf'?'Making the PDF…':'Making the PowerPoint…');
    if(kind==='pdf')saveBlob(makePDF(r.pages),base+'.pdf');
    else saveBlob(await makePPTX(r.pages,sd.name+' playbook'),base+'.pptx');
    say(r.miss?r.miss+' picture'+(r.miss===1?'':'s')+' could not be loaded and got a text page instead.':'');
    toast('Exported '+list.length+' '+(list.length===1?(S.side==='off'?'play':'call'):sd.noun)+' ('+r.pages.length+' pages)');
  }catch(e){console.error(e);say('Export failed: '+(e.message||e))}
  exporting=false;
  root.querySelectorAll('[data-act=expdf],[data-act=exppt]').forEach(function(b){b.disabled=false});
}

/* ---------- wiring ---------- */
function onClick(e){
  var t=e.target.closest('[data-act]');if(!t||!root.contains(t))return;
  var act=t.getAttribute('data-act'),v=t.getAttribute('data-v');
  if(act==='ov'){if(e.target===t)closeModal();return}
  if(act==='close')return api.close();
  if(act==='mclose')return closeModal();
  if(act==='exp'){var em=t.parentNode.querySelector('.pbk-expmenu');if(em){em.hidden=!em.hidden;t.setAttribute('aria-expanded',String(!em.hidden))}return}
  if(act==='expdo'){var kv=String(v).split('|');return exportOne(kv[0],kv[1],t)}
  if(act==='mode'){S.mode=v;S.a=S.b=null;return draw()}
  if(act==='side')return setSide(v);
  if(act==='ty'){S.ty=v||null;return draw()}
  if(act==='a'){S.a=v||null;S.b=null;return draw()}
  if(act==='b'){S.b=v||null;return draw()}
  if(act==='open')return openCard(v);
  if(act==='mybook'){if(T)teamExit();return}
  if(act==='teambook'){if(!T)teamEnter();return}
  if(S.view&&!(teamCanExport()&&/^(selmode|seldone|tick|selshown|selclear|expdf|exppt)$/.test(act)))return;
  if(act==='pendside'){if(S.pending){var keep=S.pending;setSide(v);S.pending=keep;if(keep.alt){var f=keep.alt[v]||{};keep.front=f.front||'';keep.coverage=f.coverage||'';keep.type=f.type||''}if(S.pending.type&&SIDES[v].types.indexOf(S.pending.type)<0)S.pending.type='';openPending()}return}
  if(act==='selmode'){S.selecting=!S.selecting;draw();return}
  if(act==='seldone'){S.selecting=false;S.sel={};draw();return}
  if(act==='tick'){if(S.sel[v])delete S.sel[v];else S.sel[v]=1;return draw()}
  if(act==='selshown'){(S.shown||[]).forEach(function(c){S.sel[c.id]=1});return draw()}
  if(act==='selclear'){S.sel={};return draw()}
  if(act==='expdf')return doExport('pdf');
  if(act==='exppt')return doExport('pptx');
  if(act==='sendsel')return sendCalls(selected().map(function(c){return c.id}));
  if(act==='sendone'){closeModal();return sendCalls([v])}
  if(act==='share')return openShare();
  if(act==='shareon')return shareOn(t);
  if(act==='shareoff')return shareOff(t);
  if(act==='sharecopy')return shareCopy();
  if(act==='edit')return openForm(v);
  if(act==='tocard'){var tc=find(v.split('|')[0]),ts=tc&&tc.src&&tc.src[tc.imgs[+v.split('|')[1]]];
    if(ts&&window.jbOpenCardSrc&&window.jbOpenCardSrc(ts)){closeModal();api.close();return}
    return toast('That card is not in your files any more. It may have been deleted.')}
  if(act==='editsheet'){var ec=find(v.split('|')[0]),ej=+v.split('|')[1],es=ec&&ec.src&&ec.src[ec.imgs[ej]];
    if(es&&window.jbEditSheetSrc&&window.jbEditSheetSrc(es,{callId:ec.id,path:ec.imgs[ej],side:S.side})){closeModal();api.close();return}
    return toast('That card is not in your files any more, so its sheet cannot be reopened. It may have been deleted.')}
  if(act==='add')return openForm(null);
  if(act==='pick'){var row=t.parentNode,inp=root.querySelector('#'+row.getAttribute('data-for'));
    if(inp){inp.value=v;inp.classList.remove('pbk-need');row.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b===t)})}return}
  if(act==='del')return delCall(v,t);
  if(act==='import')return openImport();
  if(act==='tpl')return download('juice-box-'+(S.side==='off'?'offense':'defense')+'-playbook-template.csv',toCSV(normalize(SD().template,S.side)));
  if(act==='export')return download('my-'+(S.side==='off'?'offense':'defense')+'-playbook.csv',toCSV(S.calls));
}
// Open the Add form for the waiting sheet or card: onto the call with the same name, or a new one.
function openPending(){
  var nm=String(S.pending.name||'').trim().toLowerCase(),hit=null;
  S.calls.forEach(function(c){if(!hit&&nm&&c.name.trim().toLowerCase()===nm)hit=c});
  openForm(hit?hit.id:null);
}
var api={
  open:function(){
    if(!root){root=document.createElement('div');root.className='pbk';root.addEventListener('click',onClick);document.body.appendChild(root);
      document.addEventListener('keydown',function(e){if(e.key==='Escape'&&root.classList.contains('open')){var m=root.querySelector('.pbk-ov');if(m)closeModal()}})}
    var u=user();
    if(T&&(!u||u.id!==T.uid)){T=null;S.view=false;S.viewError='';S.loadedFor=undefined}
    else if(T&&!teamMeta())teamExit(); // the head coach took the access away
    shell();root.classList.add('open');draw();if(!S.view)load();
  },
  close:function(){if(root&&(!S.view||T))root.classList.remove('open')},
  // Called by the app when team access arrives or goes away, so the switch shows up without reopening.
  teamChanged:function(){if(!root||!root.classList.contains('open'))return;if(T&&!teamMeta())teamExit();else if(!T&&!S.view){var q=S.q;shell();var qi=root.querySelector('#pbkQ');if(qi&&q)qi.value=q;draw()}},
  // From the Play sheet editor: open the Playbook on the right side with the sheet attached to a
  // new call (or to the call with the same name) and tell the coach what to fill in.
  addSheet:async function(o){
    if(T)teamExit(); // a sheet being added always goes to my own playbook
    if(S.view)return;
    api.open();await load();
    if(o.side&&o.side!==S.side)setSide(o.side);
    S.pending={blob:o.blob,url:URL.createObjectURL(o.blob),name:o.name||'',front:o.front||'',coverage:o.coverage||'',type:o.type||'',label:o.label||'play sheet',src:o.src||null};
    if(o.alt){S.pending.alt=o.alt;var f=o.alt[S.side]||{};['front','coverage','type'].forEach(function(k){if(!S.pending[k]&&f[k])S.pending[k]=f[k]})}
    openPending();
  },
  // From the Play sheet editor, when it was opened with Edit notes: swap the new picture in for the old
  // one on the same call, in the same position. If that call or picture is gone, fall back to adding it.
  replaceSheet:async function(o){
    if(T)teamExit();
    if(S.view)return;
    api.open();await load();
    if(o.side&&o.side!==S.side)setSide(o.side);
    var c=find(o.callId),at=c?c.imgs.indexOf(o.path):-1;
    if(at<0)return api.addSheet({blob:o.blob,side:o.side,name:o.name,src:o.src});
    try{
      var path=await putImage(o.blob,c.name+'-sheet');
      c.imgs[at]=path;c.img=c.imgs[0];
      var keep={};c.imgs.forEach(function(q){if(q===path)keep[q]=o.src;else if(c.src&&c.src[q])keep[q]=c.src[q]});c.src=keep;
      if(!used(o.path,null)&&c.imgs.indexOf(o.path)<0)removeImages([o.path]);
      save();draw();openCard(c.id);toast('Sheet updated in your playbook');
    }catch(e){toast('The new picture did not upload: '+(e.message||e)+'. Your playbook still has the old one.')}
  },
  // For Send to a coach: the picked calls with their pictures copied to a folder of their own
  // (still mine), so what was sent stays as it was even if I edit or delete the originals.
  packShare:async function(ids){
    var u=user();if(T||S.view||!u||!sb())throw new Error('Switch to your own playbook to send calls.');
    await load();
    var list=S.calls.filter(function(c){return ids.indexOf(c.id)>=0});if(!list.length)throw new Error('Those calls are not in your playbook any more.');
    var key=Date.now().toString(36)+Math.random().toString(36).slice(2,6),k=0,paths=[],miss=0,calls=[];
    for(var i=0;i<list.length;i++){var c=list[i],imgs=[];
      for(var j=0;j<c.imgs.length;j++){var p=c.imgs[j];if(!p||p.indexOf('mem:')===0)continue;
        var dest=u.id+'/shared/'+key+'/'+(k++)+'.jpg';
        if(await copyPic(p,dest)){imgs.push(dest);paths.push(dest)}else miss++}
      calls.push({name:c.name,front:c.front,coverage:c.coverage,type:c.type,who:c.who,tag:c.tag,notes:c.notes,link:c.link,imgs:imgs})}
    if(miss&&!paths.length)throw new Error('The pictures could not be copied. Check your connection and try again.');
    return {side:S.side,calls:calls,paths:paths};
  },
  // Calls another coach sent me: copy each picture into my own folder, then add the calls to my
  // playbook on the side they were sent for. Never changes a call I already have.
  addShared:async function(o){
    var u=user();if(!u||!sb())throw new Error('Sign in to add calls to your playbook.');
    if(T)teamExit();
    if(S.view)throw new Error('The Playbook is showing a shared link. Close it first.');
    await load();await flushOwn();
    var side=o.side==='off'?'off':'def',ok={};(o.paths||[]).forEach(function(p){ok[p]=1});
    var map={},miss=0,k=0,stamp=Date.now();
    var clean=normalize((o.calls||[]).map(function(c){return {name:c&&c.name,front:c&&c.front,coverage:c&&c.coverage,type:c&&c.type,who:c&&c.who,tag:c&&c.tag,notes:c&&c.notes,link:c&&c.link,imgs:Array.isArray(c&&c.imgs)?c.imgs.filter(function(p){return ok[p]}):[]}}),side);
    if(!clean.length)throw new Error('There were no calls in that share.');
    for(var i=0;i<clean.length;i++){var c=clean[i],imgs=[];
      for(var j=0;j<c.imgs.length;j++){var p=c.imgs[j];
        if(!map[p]){var dest=u.id+'/'+stamp+'-'+(k++)+'-shared.jpg';if(await copyPic(p,dest))map[p]=dest;else{miss++;continue}}
        imgs.push(map[p])}
      c.imgs=imgs;c.img=imgs[0]||'';c.src={};c.snaps=0;c.id=newId()}
    sync();var have={};S.store[side].forEach(function(c){have[c.name.trim().toLowerCase()]=1});
    clean.forEach(function(c){var nm=c.name,n=1;while(have[nm.trim().toLowerCase()]){n++;nm=c.name+' (shared'+(n>2?' '+(n-1):'')+')'}c.name=nm;have[nm.trim().toLowerCase()]=1;S.store[side].push(c)});
    S.calls=S.store[S.side];
    save();await signUrls();if(root&&root.classList.contains('open'))draw();
    return {calls:clean.length,missing:miss,side:side};
  },
  // For the call sheet: the coach's calls on one side, without opening the Playbook.
  callsFor:async function(side){await load();return ((T?T.own.store:S.store)[side]||[]).map(function(c){return {name:c.name,front:c.front,coverage:c.coverage,type:c.type,tag:c.tag||'',who:c.who||''}})},
  isOpen:function(){return !!(root&&root.classList.contains('open'))}
};
window.JBPlaybook=api;

// A view-only link (?playbook=<id>) opens straight into the shared playbook, no account needed.
var sharedId=null;try{sharedId=new URLSearchParams(location.search).get('playbook')}catch(e){}
if(sharedId&&sb()){
  S.view=true;
  ['auth-screen','landing-page'].forEach(function(id){var el=document.getElementById(id);if(el)el.classList.add('hidden')});
  api.open();loadShared(sharedId);
}
})();
