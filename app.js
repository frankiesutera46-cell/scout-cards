(function(){

// ===== SUPABASE AUTH =====
var SUPABASE_URL='https://lstjgirrhyweokamvcid.supabase.co';
var SUPABASE_KEY='sb_publishable_lsUuOyO87RSJB87zQuQP5w_0NJ0W99v';
var supabase=window.supabase?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):null;
var currentUser=null;
var savingToCloud=false;
var autoSaveTimer=null;
// Safeguards against a small or blank library replacing a full one (see saveToCloud / loadFromCloud).
var jbCloudCount=0;          // cards in the cloud copy as this session last saw it
function jbCountCards(gs){var n=0;(gs||[]).forEach(function(g){if(!g)return;n+=(Array.isArray(g.cards)?g.cards.length:0)+(Array.isArray(g.playDesigns)?g.playDesigns.length:0)});return n}
function jbBigDrop(was,now){return was>=10&&now<was*0.5}
// One spare copy of the library on this device, refreshed at most once a day and before any big drop.
function jbKeepBackup(force){try{var k=lsKey('scoutCards2'),old=localStorage.getItem(k);if(!old||old.length<200)return;
  var day=new Date().toISOString().slice(0,10);if(!force&&localStorage.getItem(lsKey('jbBakDay'))===day)return;
  localStorage.setItem(lsKey('scoutCards2_bak'),old);localStorage.setItem(lsKey('jbBakDay'),day)}catch(e){}}
var cloudLoaded=false;      // true once this session has applied the cloud copy (or confirmed there is none)
var cloudStamp=0;           // updated_at (ms) of the cloud copy this device last loaded or wrote
var skipNextAutoSave=false; // set around the render that follows a cloud load
var settingsSyncTimer=null;
var settingsDirty=false;     // a settings change is waiting to be uploaded
var loadingCloud=false;
var demoMode=false;
// Bridge for playbook.js (the Playbook tab lives in its own file)
window.JBF={brandFor:function(t){return jbBrandFor(t)},demoPic:function(play){try{var all=[];getDemoData().games.forEach(function(g){all=all.concat(g.cards)});var c=all.filter(function(x){return x.play===play})[0];if(!c)return '';return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(tcDiagramSVG(c,true))}catch(e){return ''}},sb:supabase,user:function(){return currentUser},demo:function(){return demoMode},toast:function(m){try{showToast(m)}catch(e){}},card:function(){return cards[activeIdx]}};

function showLanding(){
  document.getElementById('landing-page').classList.remove('hidden');
  document.getElementById('auth-screen').classList.add('hidden');
}
function hideLanding(){
  document.getElementById('landing-page').classList.add('hidden');
  try{window.dispatchEvent(new Event('resize'))}catch(e){}
}
// mode 'up' = start a trial (every trial button), 'in' = sign in (returning coaches)
function showSignIn(mode){
  document.getElementById('auth-screen').classList.remove('hidden');
  if(window.JBAuthMode)window.JBAuthMode(mode||'in');
}

function initAuth(){
  if(!supabase){console.warn('Supabase not loaded, using localStorage only');hideLanding();render();return}
  var authScreen=document.getElementById('auth-screen');
  var authForm=document.getElementById('authForm');
  var authToggle=document.getElementById('authToggle');
  var authErr=document.getElementById('authErr');
  var authMsg=document.getElementById('authMsg');
  var authSubmit=document.getElementById('authSubmit');
  var authGoogle=document.getElementById('authGoogle');
  var authForgot=document.getElementById('authForgot');
  var authEmailEl=document.getElementById('authEmail');
  var authPassEl=document.getElementById('authPass');
  // Modes: 'in' sign in, 'up' start a trial, 'forgot' send a reset link, 'newpass' set a new password
  // (after the coach clicks the link in the reset email).
  var mode='in';
  function setMode(m){
    mode=m;authErr.textContent='';authMsg.textContent='';
    var show=function(el,on){if(el)el.style.display=on?'':'none'};
    show(authEmailEl,m!=='newpass');show(authPassEl,m!=='forgot');
    authEmailEl.required=m!=='newpass';authPassEl.required=m!=='forgot';
    authPassEl.placeholder=m==='newpass'?'New password (6+ characters)':m==='up'?'Create a password (6+ characters)':'Password';
    var hd=document.getElementById('authHead');
    if(hd)hd.innerHTML=m==='up'?'<b>Start your 7-day free trial</b><span>No card needed. Every feature.</span>':m==='in'?'<b>Welcome back, Coach</b><span>Sign in to your cards and playbook.</span>':'';
    authPassEl.autocomplete=m==='in'?'current-password':'new-password';
    authSubmit.textContent={in:'Sign In',up:'Start Free Trial',forgot:'Send reset link',newpass:'Save new password'}[m];
    var rf=document.getElementById('authRef');if(rf){show(rf,m==='up');if(m==='up'&&!rf.value){var rr=jbRefGet();if(rr)rf.value=rr.c}}
    show(authForgot,m==='in');
    show(authToggle,m!=='newpass');
    authToggle.textContent=m==='in'?"Don't have an account? Start your free trial":m==='up'?'Already have an account? Sign In':'Back to sign in';
    var g=document.getElementById('authGoogle'),d=document.querySelector('#auth-screen .auth-divider');
    show(g,m==='in'||m==='up');show(d,m==='in'||m==='up');
    if(m==='newpass')authMsg.textContent='Choose a new password for '+(currentUser?currentUser.email:'your account')+'.';
    if(m==='forgot')authMsg.textContent='Enter your email and we’ll send you a link to reset your password.';
  }
  window.JBAuthMode=function(m){authScreen.classList.remove('hidden');setMode(m)};
  authToggle.addEventListener('click',function(){setMode(mode==='in'?'up':'in')});
  authForgot.addEventListener('click',function(){var e=authEmailEl.value;setMode('forgot');authEmailEl.value=e;authEmailEl.focus()});

  authForm.addEventListener('submit',function(e){
    e.preventDefault();
    var email=authEmailEl.value.trim();
    var pass=authPassEl.value;
    authErr.textContent='';authMsg.textContent='';
    authSubmit.disabled=true;
    var done=function(){authSubmit.disabled=false};
    if(mode==='forgot'){
      supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/'}).then(function(res){
        done();
        if(res.error){authErr.textContent=/not authorized/i.test(res.error.message)?'Password reset email isn’t switched on yet. Email hello@juiceboxfootball.cc and we’ll reset it for you.':res.error.message;return}
        authMsg.textContent='Check your email. If '+email+' has an account, a reset link is on its way. It can take a minute.';
      },function(){done();authErr.textContent='Could not send the email. Try again in a minute.'});
    }else if(mode==='newpass'){
      supabase.auth.updateUser({password:pass}).then(function(res){
        done();
        if(res.error){authErr.textContent=res.error.message;return}
        authPassEl.value='';authScreen.classList.add('hidden');setMode('in');
        showToast('Password updated. You’re signed in.');
      },function(){done();authErr.textContent='Could not save it. Try again.'});
    }else if(mode==='up'){
      var rfv=jbRefClean((document.getElementById('authRef')||{}).value),rf0=jbRefGet();if(rfv&&(!rf0||rf0.c!==rfv))jbRefSet(rfv,true);
      supabase.auth.signUp({email:email,password:pass,options:{emailRedirectTo:location.origin+'/'}}).then(function(res){
        done();
        if(res.error){authErr.textContent=res.error.message;return}
        if(res.data.user&&!res.data.session){
          authMsg.textContent='Check your email for a confirmation link!';
        }
      });
    }else{
      supabase.auth.signInWithPassword({email:email,password:pass}).then(function(res){
        done();
        if(res.error){authErr.textContent=/invalid login/i.test(res.error.message)?'Wrong email or password. Tap “Forgot password?” to reset it.':res.error.message;return}
      });
    }
  });
  setMode('in');

  authGoogle.addEventListener('click',function(){
    supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}});
  });

  // Close auth overlay → back to landing
  document.getElementById('authClose').addEventListener('click',function(){
    authScreen.classList.add('hidden');
  });

  // Landing page buttons — Demo
  // The public demo is gone (the 7-day trial replaced it). juiceboxfootball.cc/?demo still opens
  // the sample-card editor without an account, for screenshots and showing the app in person.
  jbRefCapture();
  if(/[?&]demo\b/.test(location.search))setTimeout(function(){if(!currentUser)enterDemoMode()},0);

  // "Try it" links (none on the page right now) open the sample editor without an account
  document.querySelectorAll('.lp-try').forEach(function(b){b.addEventListener('click',function(e){
    e.preventDefault();try{window.jbTrack('demo_start',{from:b.textContent.trim().slice(0,40)})}catch(x){}
    if(!currentUser){window.jbDemoSample=true;enterDemoMode()}
  })});
  document.querySelectorAll('.lp-trial').forEach(function(b){b.addEventListener('click',function(e){
    e.preventDefault();try{jbTrack('trial_cta_clicked',{button:'product-link'})}catch(_){}showSignIn('up');
  })});
  // Links from /referrals and /ambassadors: /?rewards opens Earn rewards, /?ambassador opens the
  // ambassador page. Remembered through sign-in or sign-up, then opened once the account has loaded.
  (function(){var m=/[?&](rewards|ambassador)\b/.exec(location.search);if(!m)return;
    try{sessionStorage.setItem('jbIntent',m[1]==='ambassador'?'amb':'rw')}catch(_){}
    try{history.replaceState(history.state,'',location.pathname+location.search.replace(/([?&])(rewards|ambassador)(=[^&#]*)?(&|$)/,function(_,a,b,c,d){return d?a:''}).replace(/[?&]$/,'')+location.hash)}catch(_){}
    supabase.auth.getSession().catch(function(){return{}}).then(function(r){if(currentUser||(r&&r.data&&r.data.session))return;
      try{window.jbTrack(m[1]==='ambassador'?'ambassador_link_opened':'rewards_link_opened')}catch(x){}showSignIn(m[1]==='ambassador'?'up':'in')});
  })();
  // Links from the feature pages: /?try opens the sample editor, /?signup opens the trial signup
  (function(){var q=location.search,t=/[?&]try\b/.test(q),su=/[?&]signup\b/.test(q);if(!t&&!su)return;
    try{history.replaceState(history.state,'',location.pathname+location.hash)}catch(_){}
    var from=(document.referrer||'').replace(/^https?:\/\/[^\/]+/,'').slice(0,60)||'direct';
    supabase.auth.getSession().catch(function(){return{}}).then(function(r){if(currentUser||(r&&r.data&&r.data.session))return;
      if(t){try{window.jbTrack('demo_start',{from:'link '+from})}catch(x){}window.jbDemoSample=true;enterDemoMode()}
      else{try{window.jbTrack('trial_cta_clicked',{button:'link '+from})}catch(x){}showSignIn('up')}});
  })();
  // Landing page buttons — Sign Up
  var signupButtons=['lpNavSignup','lpHeroSignup','lpCtaSignup','lpFootSignup','lpPriceSignup'];
  signupButtons.forEach(function(id){
    var el=document.getElementById(id);
    if(el)el.addEventListener('click',function(e){e.preventDefault();try{jbTrack('trial_cta_clicked',{button:id})}catch(_){}showSignIn('up')});
  });
  var navIn=document.getElementById('lpNavSignin');
  if(navIn)navIn.addEventListener('click',function(e){e.preventDefault();showSignIn('in')});

  // Pricing calculator on the landing page
  (function(){
    var c=document.getElementById('lpCalc');if(!c)return;var n=6,per='year';
    function upd(){var q=jbQuote(n,per);document.getElementById('lpCalcN').textContent=n;
      document.getElementById('lpCalcQ').innerHTML=jbQuoteHtml(q,'You save');
      c.querySelectorAll('[data-per]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-per')===per)})}
    c.addEventListener('click',function(e){var p2=e.target.closest('[data-per]');if(p2){per=p2.getAttribute('data-per');return upd()}
      var b=e.target.closest('[data-d]');if(!b)return;n=Math.max(1,Math.min(200,n+parseInt(b.getAttribute('data-d'),10)));upd()});
    upd();
  })();

  // Smooth scroll for nav links
  document.querySelectorAll('.lp-nav-links a').forEach(function(a){
    a.addEventListener('click',function(e){
      var href=this.getAttribute('href');
      if(href&&href.charAt(0)==='#'){
        e.preventDefault();
        var target=document.querySelector(href);
        if(target)target.scrollIntoView({behavior:'smooth'});
      }
    });
  });

  var initialLoadDone=false;
  // After Google sign-in, Supabase reads the token from the URL fragment and clears it with
  // location.hash='', which leaves a bare "#" on the address (juiceboxfootball.cc/#). Strip it.
  // Only a bare "#" is removed; real anchors like #lp-features are left alone.
  function stripBareHash(){
    try{if(!location.hash&&location.href.charAt(location.href.length-1)==='#')history.replaceState(history.state,'',location.pathname+location.search)}catch(_){}
  }
  window.addEventListener('hashchange',stripBareHash);
  stripBareHash();
  var recoveryLink=/type=recovery/.test(location.hash);
  supabase.auth.onAuthStateChange(function(event,session){
    stripBareHash();
    if(event==='PASSWORD_RECOVERY'||(recoveryLink&&session&&session.user)){
      recoveryLink=false;
      setTimeout(function(){if(window.JBAuthMode)window.JBAuthMode('newpass')},50);
    }
    if(session&&session.user){
      currentUser=session.user;
      try{if(window.posthog&&posthog.identify)posthog.identify(session.user.id,{email:session.user.email})}catch(_){}
      migrateLocalStorage();reloadUserData();
      authScreen.classList.add('hidden');
      hideLanding();
      if(!initialLoadDone){initialLoadDone=true;loadFromCloud();loadAccess();jbHandleReturn()}
    }else{
      currentUser=null;jbAccess=null;jbRw=null;jbPaywallSeen=false;
      initialLoadDone=false;
      cloudLoaded=false;cloudStamp=0;
      if(window.JBPlaybook)window.JBPlaybook.close();
      if(!demoMode)showLanding();
    }
  });

  // Check existing session
  supabase.auth.getSession().then(function(res){
    if(res.data.session){
      currentUser=res.data.session.user;
      migrateLocalStorage();reloadUserData();
      authScreen.classList.add('hidden');
      hideLanding();
      loadFromCloud();loadAccess();jbHandleReturn();
    }
  });
}


/* ---------- Plans, seats and billing ----------
   Per-coach yearly pricing with volume discounts (Stripe "volume" tiers: every seat at the tier price).
   Access comes from the jb_access() database function; if billing isn't set up yet (function missing
   or erroring) everyone keeps full access, so this can ship before Stripe is live. */
function jbTiers(){return [{min:1,max:1,price:150,save:0},{min:2,max:4,price:135,save:10},{min:5,max:9,price:120,save:20},{min:10,max:Infinity,price:105,save:30}]} // a function, so the landing page can use it before this line runs
function jbSeatPrice(n){var T=jbTiers();n=Math.max(1,n|0);for(var i=0;i<T.length;i++)if(n>=T[i].min&&n<=T[i].max)return T[i];return T[T.length-1]}
function jbQuote(n,per){n=Math.max(1,n|0);
  var t=jbSeatPrice(n);
  if(per==='month'){var m=jbMonthly(t);return {n:n,each:jbMoney(m),total:jbMoney(m*n),save:jbMoney(15*n-m*n),pct:t.save,unit:'/mo'}}
  return {n:n,each:t.price,total:t.price*n,save:150*n-t.price*n,pct:t.save,unit:'/yr'}}
// Monthly: $15 per coach with the same volume discounts as yearly ($13.50, $12, $10.50).
function jbMonthly(t){return Math.round(15*(100-t.save))/100}
function jbMoney(v){v=Math.round(v*100)/100;return v%1?v.toFixed(2):String(v)}
function jbQuoteHtml(q,saveWord){return q.n+' &times; $'+q.each+' = <b>$'+q.total+q.unit+'</b>'+(q.save?'<em>'+(saveWord||'Save')+' $'+q.save+(saveWord?'':' ('+q.pct+'%)')+'</em>':'')}
/* ---------- Juice Box Rewards: referral links, signup codes, the Earn Rewards page ----------
   A visit through juiceboxfootball.cc/?ref=CODE is remembered on this device for 60 days (first-party
   storage only: no cookie, nothing about the visitor is sent, the server just counts the visit).
   When a NEW account registers, the code is attached to it once; the server decides if it counts.
   Everything here is silent when the rewards tables are not set up yet. */
var jbRw=null; // the signed-in coach's rewards numbers, or null when the program is off / not set up
var JB_REF_DAYS=60,jbRefBusy=false;
function jbRefClean(c){c=String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return c.length>=4&&c.length<=20?c:''}
function jbRefGet(){try{var r=JSON.parse(localStorage.getItem('jbRef')||'null');if(!r||!r.c)return null;
  if(r.t&&Date.now()-r.t>JB_REF_DAYS*86400000){localStorage.removeItem('jbRef');return null}return r}catch(e){return null}}
function jbRefSet(code,typed){try{localStorage.setItem('jbRef',JSON.stringify({c:code,t:typed?null:Date.now(),typed:!!typed}))}catch(e){}}
function jbRefCapture(){
  var m=/[?&]ref=([^&#]+)/i.exec(location.search);if(!m)return;
  var code=jbRefClean(decodeURIComponent(m[1]));
  try{var q=location.search.replace(/([?&])ref=[^&#]*(&|$)/i,function(_,a,b){return b?a:''}).replace(/[?&]$/,'');history.replaceState(history.state,'',location.pathname+q+location.hash)}catch(_){}
  if(!code)return;
  var had=jbRefGet();if(!had||had.c!==code)jbRefSet(code,false); // the first link clicked keeps its date
  try{var day=new Date().toISOString().slice(0,10),k='jbRefClick_'+code;if(localStorage.getItem(k)===day)return;localStorage.setItem(k,day);
    if(supabase)supabase.rpc('jb_rw_click',{p_code:code}).then(function(){},function(){})}catch(_){}
}
// Once per account: hand the remembered code to the server right after registration.
function jbRefAttach(){
  if(!supabase||!currentUser||demoMode)return;var r=jbRefGet();if(!r)return;
  var k='jbRefDone_'+currentUser.id;try{if(localStorage.getItem(k))return}catch(_){}
  if(jbRefBusy)return;jbRefBusy=true;setTimeout(function(){jbRefBusy=false},8000); // sign-in checks the plan twice
  supabase.rpc('jb_rw_attach',{p_code:r.c,p_source:r.typed?'code':'link',p_clicked_at:r.t?new Date(r.t).toISOString():null}).then(function(res){
    if(res.error)return; // rewards not set up yet: keep the code and try again next time
    try{localStorage.setItem(k,'1');localStorage.removeItem('jbRef')}catch(_){}
    var d=res.data||{};
    if(d.ok&&!d.already){showToast('Referral code applied: $'+jbMoney((d.annual_cents||0)/100)+' off your first year, or $'+jbMoney((d.monthly_cents||0)/100)+' off your first month.');try{jbTrack('referral_attached',{source:r.typed?'code':'link'})}catch(_){}}
    else if(!d.ok&&r.typed&&d.reason)showToast('Referral code not applied. '+d.reason);
  },function(){});
}
function jbRwLoad(then){
  if(!supabase||!currentUser||demoMode){jbRw=null;return}
  supabase.rpc('jb_rw_dashboard').then(function(res){var was=!!jbRw;jbRw=(res&&!res.error&&res.data&&res.data.enabled)?res.data:null;
    if(typeof then==='function')then();else if(was!==!!jbRw)render()},function(){jbRw=null});
}
function jbRwLink(){return jbRw?location.origin+'/?ref='+jbRw.code:''}
function jbUsd(cents){return '$'+jbMoney((cents||0)/100)}
function openRewards(){
  if(!jbRw)return;var old=document.getElementById('jbRwOv');if(old)old.remove();
  var ov=document.createElement('div');ov.id='jbRwOv';ov.className='jb-acct-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Earn rewards');
  function body(){var d=jbRw,link=jbRwLink(),paid=d.paid||0,ms=d.milestones||[1,3,5,10],next=ms.filter(function(n){return n>paid})[0],top=ms[ms.length-1];
    var stat=function(l,v,good){return '<div class="jb-rw-stat'+(good?' good':'')+'"><span>'+l+'</span><b>'+v+'</b></div>'};
    var h='<div class="jb-acct jb-rw"><div class="jb-acct-h"><h2>Earn rewards</h2><button class="jb-x" data-a="close" aria-label="Close">&times;</button></div>'+
      (d.preview?'<div class="jb-rw-preview" role="note"><b>Preview.</b> The program is switched off, so only you can see this page. Your code won&rsquo;t work for new signups until it&rsquo;s turned on.</div>':'')+
      '<p class="jb-rw-lead">Give a coach <b>'+jbUsd(d.annual_cents)+' off</b> their first year. Get <b>'+jbUsd(d.annual_cents)+' in credit</b> when they start a yearly plan ('+jbUsd(d.monthly_cents)+' each way on monthly).</p>'+
      '<div class="jb-rw-link"><input id="jbRwLink" readonly value="'+esc(link)+'" aria-label="Your referral link"/><button class="jb-btn jb-pri" data-a="copy">Copy link</button><button class="jb-btn" data-a="share">Share</button></div>'+
      '<div class="jb-sub">Or tell them your code: <b class="jb-rw-code">'+esc(d.code)+'</b>. They can type it when they sign up.</div>'+
      '<div class="jb-rw-stats">'+stat('Link visits',d.clicks||0)+stat('Trial signups',d.signups||0)+stat('Paid referrals',paid)+stat('Pending rewards',jbUsd(d.pending_cents))+stat('Available credit',jbUsd(d.available_cents),true)+stat('Lifetime rewards',jbUsd(d.lifetime_cents))+'</div>'+
      '<div class="jb-rw-ms"><div class="jb-plan-h">Milestones <span>'+(next?(next-paid)+' more paid referral'+(next-paid===1?'':'s')+' to reach '+next:'All '+top+' reached')+'</span></div>'+
        '<div class="jb-rw-bar" role="progressbar" aria-valuemin="0" aria-valuemax="'+top+'" aria-valuenow="'+Math.min(paid,top)+'"><i style="width:'+Math.min(100,Math.round(paid/top*100))+'%"></i></div>'+
        '<div class="jb-rw-marks">'+ms.map(function(n){return '<span class="'+(paid>=n?'on':'')+'">'+n+'</span>'}).join('')+'</div></div>'+
      '<div class="jb-staff"><div class="jb-plan-h">Activity <span>Coaches you referred are never named here.</span></div>'+
        ((d.history||[]).length?(d.history||[]).map(function(r){return '<div class="jb-member"><span>'+esc(r.who)+' &middot; joined '+esc(jbFmtDate(r.at))+'</span><em>'+esc(r.status)+(r.cents?' &middot; '+jbUsd(r.cents):'')+'</em></div>'}).join(''):'<div class="jb-sub" style="margin:0">No referrals yet. Send your link to a coach you scout with or swap film with.</div>')+'</div>'+
      '<details class="jb-rw-terms"><summary>How it works and program terms</summary>'+
        '<ul><li>Rewards are for new Juice Box customers. Coaches added as seats on a plan you already pay for don&rsquo;t count.</li>'+
        '<li>One reward per new paying account, however many seats they buy.</li>'+
        '<li>A reward is pending for '+(d.hold_days||30)+' days after their first payment. On a monthly plan they also need to make their second payment.</li>'+
        '<li>Credit comes off your next Juice Box bills automatically. It has no cash value and can&rsquo;t be transferred.</li>'+
        '<li>A refund or chargeback on the referred account cancels the reward.</li>'+
        '<li>You can&rsquo;t refer yourself or an account you pay for. Rewards that look like misuse can be held or reversed.</li>'+
        '<li>Juice Box can change or end the program. Rewards already earned stay earned.</li></ul><p><a href="/rewards-terms/" target="_blank" rel="noopener">Read the full program terms</a></p></details>'+
      '<div class="jb-rw-foot"><button class="jb-btn" data-a="amb">Ambassador program</button>'+(d.admin?'<button class="jb-btn" data-a="admin">Admin</button>':'')+'</div>'+
      '<p class="jb-msg" id="jbRwMsg" role="status"></p></div>';
    return h}
  function close(){ov.remove();document.removeEventListener('keydown',onKey,true)}
  function onKey(e){if(e.key==='Escape'){e.stopPropagation();close()}}
  ov.innerHTML=body();
  ov.addEventListener('click',function(e){if(e.target===ov)return close();var b=e.target.closest('[data-a]');if(!b)return;var a=b.getAttribute('data-a'),msg=ov.querySelector('#jbRwMsg'),link=jbRwLink();
    if(a==='close')return close();
    if(a==='amb'){close();return openAmbassador()}
    if(a==='admin'){close();return openRwAdmin()}
    if(a==='copy'){(navigator.clipboard?navigator.clipboard.writeText(link):Promise.reject()).then(function(){msg.textContent='Link copied.'},function(){var i=ov.querySelector('#jbRwLink');i.focus();i.select();msg.textContent='Press Cmd+C to copy.'});try{jbTrack('referral_link_copied')}catch(_){}return}
    if(a==='share'){var text='I build my scout cards and call sheets in Juice Box Football. This link gets you '+jbUsd(jbRw.annual_cents)+' off your first year: '+link;
      if(navigator.share){navigator.share({title:'Juice Box Football',text:text}).catch(function(){})}else{location.href='mailto:?subject='+encodeURIComponent('Juice Box Football')+'&body='+encodeURIComponent(text)}
      try{jbTrack('referral_link_shared')}catch(_){}return}});
  document.addEventListener('keydown',onKey,true);document.body.appendChild(ov);
  jbRwLoad(function(){if(document.body.contains(ov)&&jbRw)ov.innerHTML=body()}); // fresh numbers
  try{jbTrack('rewards_opened')}catch(_){}
}
// ----- Juice Box Ambassadors: apply, then (once approved) a link, the numbers and payout details -----
function jbRwOverlay(id,label){var old=document.getElementById(id);if(old)old.remove();
  var ov=document.createElement('div');ov.id=id;ov.className='jb-acct-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label',label);
  function close(){ov.remove();document.removeEventListener('keydown',onKey,true)}
  function onKey(e){if(e.key==='Escape'){e.stopPropagation();close()}}
  document.addEventListener('keydown',onKey,true);document.body.appendChild(ov);ov.jbClose=close;return ov}
// Ask the server to send any rewards emails that are waiting (it sends each one once). Quiet on failure.
function jbRwMailKick(){try{supabase.functions.invoke('rewards-emails',{body:{}}).catch(function(){})}catch(_){}}
function jbRwErr(res){var m=res&&res.error&&res.error.message||'';return m?m.replace(/^.*?:\s*(?=[A-Z])/,''):''}
function jbCopy(text,msg,done){(navigator.clipboard?navigator.clipboard.writeText(text):Promise.reject()).then(function(){msg.textContent=done||'Copied.'},function(){msg.textContent='Could not copy. Select the text and press Cmd+C.'})}
function openAmbassador(){
  if(!supabase||!currentUser)return;
  var ov=jbRwOverlay('jbAmbOv','Ambassador program'),D=null,busy=false;
  var head='<div class="jb-acct-h"><h2>Ambassador program</h2><button class="jb-x" data-a="close" aria-label="Close">&times;</button></div>';
  var pct=function(r){return Math.round((+r||0)*100)+'%'};
  function form(d,title,note){return '<p class="jb-rw-lead">'+note+'</p>'+
    '<div class="jb-amb-form"><label>Your name<input id="ambName" maxlength="80" value="'+esc(d.name||'')+'" placeholder="Coach Rivera"/></label>'+
    '<label>School, camp or business<input id="ambOrg" maxlength="120" value="'+esc(d.org||'')+'" placeholder="Rivera QB Camps"/></label>'+
    '<label>Where do coaches follow you?<input id="ambAud" maxlength="300" value="'+esc(d.audience||'')+'" placeholder="X @coachrivera (4k), clinics, a newsletter"/></label>'+
    '<label>How would you share Juice Box?<textarea id="ambPitch" maxlength="1000" rows="3" placeholder="A sentence or two is plenty.">'+esc(d.pitch||'')+'</textarea></label>'+
    '<label>Where should we send payouts?<input id="ambPay" maxlength="120" value="'+esc(d.payout_method||'')+'" placeholder="Venmo @name or PayPal email"/></label></div>'+
    '<label class="jb-amb-agree"><input type="checkbox" id="ambAgree"/> I&rsquo;ll tell people I earn a commission when I share my link, and I agree to the program terms below.</label>'+
    '<button class="jb-btn jb-pri" data-a="apply">'+title+'</button>'}
  function terms(d){return '<details class="jb-rw-terms"><summary>Program terms</summary><ul>'+
    '<li>You earn '+pct(d.rate)+' of what a coach you referred pays Juice Box, for their first '+(d.months||12)+' months. Tax is not counted.</li>'+
    '<li>A commission is pending for '+(d.hold_days||30)+' days after each payment, then approved. A refund or chargeback cancels it.</li>'+
    '<li>Approved commission is paid monthly once it reaches '+jbUsd(d.payout_min_cents)+'. Smaller amounts roll over.</li>'+
    '<li>Payouts are sent by Venmo or PayPal. We need a W-9 from you before the first one.</li>'+
    '<li>Say that you earn a commission whenever you share your link or code. No paid search ads on the Juice Box name, no spam, no coupon sites.</li>'+
    '<li>You can&rsquo;t earn commission on your own account or one you pay for.</li>'+
    '<li>Juice Box can change or end the program, or remove an ambassador who breaks these terms. Approved commission is still paid.</li></ul><p><a href="/rewards-terms/" target="_blank" rel="noopener">Read the full program terms</a></p></details>'}
  function body(){var d=D;if(!d)return '<div class="jb-acct jb-rw">'+head+'<p class="jb-sub">Loading&hellip;</p></div>';
    var h='<div class="jb-acct jb-rw">'+head;
    if(d.preview)h+='<div class="jb-rw-preview" role="note"><b>Preview.</b> The ambassador program is switched off, so only you can see this page.</div>';
    if(d.status==='none'&&!d.open)h+='<p class="jb-rw-lead">Applications are closed right now.</p>';
    else if(d.status==='none')h+=form(d,'Apply','Coaches, trainers and creators earn <b>'+pct(d.rate)+'</b> of what the coaches they bring in pay, for <b>'+(d.months||12)+' months</b>. Tell us a little about you.')+terms(d);
    else if(d.status==='applied')h+='<div class="jb-amb-state"><b>Application received.</b> We review every one by hand and will email you. You can update it below.</div>'+form(d,'Update application','')+terms(d);
    else if(d.status==='rejected')h+='<div class="jb-amb-state"><b>Not approved this time.</b> If something has changed, update your details and apply again.</div>'+form(d,'Apply again','')+terms(d);
    else if(d.status==='suspended')h+='<div class="jb-amb-state"><b>Your ambassador account is paused.</b> Your link is switched off. Email support if you think this is a mistake.</div>';
    else{var codes=d.codes||[],stat=function(l,v,good){return '<div class="jb-rw-stat'+(good?' good':'')+'"><span>'+l+'</span><b>'+v+'</b></div>'};
      h+='<p class="jb-rw-lead">You earn <b>'+pct(d.rate)+'</b> of what your coaches pay for their first <b>'+d.months+' months</b>.</p>';
      codes.forEach(function(c,i){var link=location.origin+'/?ref='+c.code;h+='<div class="jb-rw-link"><input readonly value="'+esc(link)+'" aria-label="Your ambassador link"/><button class="jb-btn jb-pri" data-a="copylink" data-v="'+esc(link)+'"'+(c.active?'':' disabled')+'>Copy link</button></div><div class="jb-sub">Code <b class="jb-rw-code">'+esc(c.code)+'</b> &middot; '+(c.clicks||0)+' link visits'+(c.active?'':' &middot; switched off')+'</div>'});
      h+='<div class="jb-rw-stats">'+stat('Trial signups',d.signups||0)+stat('Paying coaches',d.customers||0)+stat('Pending',jbUsd(d.pending_cents))+stat('Approved, not yet paid',jbUsd(d.approved_cents),true)+stat('Paid out',jbUsd(d.paid_cents))+stat('Reversed',jbUsd(d.reversed_cents))+'</div>'+
        '<div class="jb-staff"><div class="jb-plan-h">Payout details <span>Paid monthly once you reach '+jbUsd(d.payout_min_cents)+'</span></div>'+
          '<div class="jb-inline"><input id="ambPay2" maxlength="120" value="'+esc(d.payout_method||'')+'" placeholder="Venmo @name or PayPal email" aria-label="Where to send payouts"/><button class="jb-btn" data-a="savepay">Save</button></div>'+
          '<div class="jb-sub">'+(d.w9?'W-9 on file.':'<b>We need a W-9 before your first payout.</b> We&rsquo;ll email you for it.')+'</div></div>'+
        '<div class="jb-staff"><div class="jb-plan-h">Recent commissions <span>Coaches are never named here.</span></div>'+
          ((d.recent||[]).length?d.recent.map(function(r){return '<div class="jb-member"><span>'+esc(jbFmtDate(r.at))+' &middot; '+jbUsd(r.cents)+' on a '+jbUsd(r.revenue)+' payment</span><em>'+esc(r.state)+'</em></div>'}).join(''):'<div class="jb-sub">Nothing yet. Your first commission shows up here when a coach you referred pays.</div>')+'</div>'+
        ((d.payouts||[]).length?'<div class="jb-staff"><div class="jb-plan-h">Payouts</div>'+d.payouts.map(function(p){return '<div class="jb-member"><span>'+esc(p.period)+' &middot; '+jbUsd(p.cents)+'</span><em>'+(p.state==='paid'?'Paid '+esc(jbFmtDate(p.paid_at)):p.state==='void'?'Canceled':'Coming')+'</em></div>'}).join('')+'</div>':'')+
        '<div class="jb-staff"><div class="jb-plan-h">Ready to post <span>Edit these to sound like you.</span></div>'+
          JB_AMB_POSTS.map(function(t,i){var link=codes[0]?location.origin+'/?ref='+codes[0].code:location.origin;var txt=t.replace('{link}',link);return '<div class="jb-amb-post"><p>'+esc(txt)+'</p><button class="jb-btn" data-a="copypost" data-v="'+esc(txt)+'">Copy</button></div>'}).join('')+'</div>'+
        terms(d)}
    return h+'<p class="jb-msg" id="jbAmbMsg" role="status"></p></div>'}
  function load(keep){supabase.rpc('jb_amb_dashboard').then(function(res){if(!document.body.contains(ov))return;
    if(!res||res.error||!res.data){ov.innerHTML='<div class="jb-acct jb-rw">'+head+'<p class="jb-msg">The ambassador program isn&rsquo;t available yet.</p></div>';return}
    D=res.data;var m=keep&&ov.querySelector('#jbAmbMsg')?ov.querySelector('#jbAmbMsg').textContent:'';ov.innerHTML=body();if(m)ov.querySelector('#jbAmbMsg').textContent=m})}
  ov.innerHTML=body();load();
  ov.addEventListener('click',function(e){if(e.target===ov)return ov.jbClose();var b=e.target.closest('[data-a]');if(!b||busy)return;var a=b.getAttribute('data-a'),msg=ov.querySelector('#jbAmbMsg'),v=function(id){var el=ov.querySelector('#'+id);return el?el.value.trim():''};
    if(a==='close')return ov.jbClose();
    if(a==='copylink')return jbCopy(b.getAttribute('data-v'),msg,'Link copied.');
    if(a==='copypost')return jbCopy(b.getAttribute('data-v'),msg,'Post copied.');
    if(a==='apply'){
      if(!v('ambName')||!v('ambAud')){msg.textContent='Add your name and where coaches follow you.';return}
      if(!ov.querySelector('#ambAgree').checked){msg.textContent='Tick the box to agree to the terms.';return}
      busy=true;b.disabled=true;supabase.rpc('jb_amb_apply',{p_name:v('ambName'),p_org:v('ambOrg'),p_audience:v('ambAud'),p_pitch:v('ambPitch'),p_payout:v('ambPay')}).then(function(res){busy=false;
        if(res&&res.error){b.disabled=false;msg.textContent=jbRwErr(res)||'Could not send that. Try again.';return}
        msg.textContent='Application sent.';try{jbTrack('ambassador_applied')}catch(_){}jbRwMailKick();load(true)},function(){busy=false;b.disabled=false;msg.textContent='Could not send that. Check your connection.'});return}
    if(a==='savepay'){busy=true;supabase.rpc('jb_amb_set_payout',{p_method:v('ambPay2')}).then(function(res){busy=false;msg.textContent=res&&res.error?(jbRwErr(res)||'Could not save.'):'Payout details saved.'},function(){busy=false;msg.textContent='Could not save. Check your connection.'});return}});
}
var JB_AMB_POSTS=[
  'I draw my scout cards, play sheets and call sheets in Juice Box Football. It cut my card prep to minutes. Try it free: {link} (I earn a commission if you subscribe.)',
  'Coaches: if you are still drawing scout cards by hand or in PowerPoint, look at Juice Box Football. Formations, fronts and coverages are preset and it prints clean. {link} #ad',
  'What I use for game week: Juice Box Football for scout cards and call sheets. Free trial here: {link} (affiliate link)'];
// ----- Rewards admin (only accounts in jb_admins): approve ambassadors, track W-9s, record payouts sent by hand -----
function openRwAdmin(){
  if(!supabase||!currentUser)return;
  var ov=jbRwOverlay('jbAdmOv','Rewards admin'),A=null,P=null,tab='amb',busy=false,err='';
  var head='<div class="jb-acct-h"><h2>Rewards admin</h2><button class="jb-x" data-a="close" aria-label="Close">&times;</button></div>';
  function body(){var h='<div class="jb-acct jb-rw jb-adm">'+head;
    if(err)return h+'<p class="jb-msg">'+esc(err)+'</p></div>';
    if(!A||!P)return h+'<p class="jb-sub">Loading&hellip;</p></div>';
    var due=P.payouts.filter(function(p){return p.state==='pending'}),wait=A.filter(function(a){return a.status==='applied'}).length;
    h+='<div class="jb-adm-tabs" role="tablist"><button role="tab" aria-selected="'+(tab==='amb')+'" class="'+(tab==='amb'?'on':'')+'" data-a="tab" data-v="amb">Ambassadors'+(wait?' <i>'+wait+'</i>':'')+'</button><button role="tab" aria-selected="'+(tab==='pay')+'" class="'+(tab==='pay'?'on':'')+'" data-a="tab" data-v="pay">Payouts'+(due.length?' <i>'+due.length+'</i>':'')+'</button></div>';
    if(tab==='amb'){
      if(!A.length)h+='<p class="jb-sub">No applications yet.</p>';
      A.forEach(function(a){var codes=(a.codes||[]).map(function(c){return c.code+(c.active?'':' (off)')}).join(', ');
        h+='<div class="jb-adm-card" data-id="'+esc(a.id)+'"><div class="jb-adm-top"><b>'+esc(a.name||a.email)+'</b><em class="st-'+esc(a.status)+'">'+esc(a.status)+'</em></div>'+
          '<div class="jb-sub">'+esc(a.email)+(a.org?' &middot; '+esc(a.org):'')+' &middot; applied '+esc(jbFmtDate(a.applied_at))+'</div>'+
          (a.audience?'<div class="jb-adm-q"><span>Audience</span>'+esc(a.audience)+'</div>':'')+(a.pitch?'<div class="jb-adm-q"><span>Pitch</span>'+esc(a.pitch)+'</div>':'')+
          '<div class="jb-adm-q"><span>Pay to</span>'+(a.payout_method?esc(a.payout_method):'<i>not given yet</i>')+'</div>'+
          (a.status==='approved'||a.status==='suspended'?'<div class="jb-adm-q"><span>Code</span>'+esc(codes||'none')+' &middot; '+a.signups+' signups &middot; '+a.customers+' paying &middot; '+jbUsd(a.pending_cents)+' pending &middot; '+jbUsd(a.approved_cents)+' approved &middot; '+jbUsd(a.paid_cents)+' paid</div>':'')+
          '<div class="jb-adm-act"><label><input type="checkbox" data-a="w9"'+(a.w9?' checked':'')+'/> W-9 on file</label><span></span>'+
            (a.status!=='approved'?'<button class="jb-btn jb-pri" data-a="decide" data-v="approve">Approve</button>':'')+
            (a.status==='applied'?'<button class="jb-btn" data-a="decide" data-v="reject">Reject</button>':'')+
            (a.status==='approved'?'<button class="jb-btn" data-a="decide" data-v="suspend">Suspend</button>':'')+'</div></div>'});
    }else{
      h+='<p class="jb-sub">You send these yourself (Venmo, PayPal). This page keeps the list and records what you sent. It never moves money.</p>';
      if(!due.length)h+='<p class="jb-sub"><b>Nothing to pay right now.</b></p>';
      due.forEach(function(p){h+='<div class="jb-adm-card" data-pid="'+p.id+'" data-amb="'+esc(p.ambassador_id)+'"><div class="jb-adm-top"><b>'+esc(p.name||p.email)+'</b><em class="amt">'+jbUsd(p.cents)+'</em></div>'+
        '<div class="jb-sub">'+esc(p.email)+' &middot; '+esc(p.period)+'</div><div class="jb-adm-q"><span>Pay to</span>'+(p.payout_method?esc(p.payout_method):'<i>not given yet. Ask them.</i>')+'</div>'+
        (p.w9?'':'<div class="jb-adm-warn">No W-9 on file. Get one before you pay, then tick the box.</div>')+
        '<div class="jb-adm-act"><label><input type="checkbox" data-a="w9"'+(p.w9?' checked':'')+'/> W-9 on file</label><span></span><select aria-label="How you paid"><option>Venmo</option><option>PayPal</option><option>Check</option><option>Other</option></select><input placeholder="Reference (optional)" maxlength="120" aria-label="Payment reference"/><button class="jb-btn jb-pri" data-a="paid"'+(p.w9?'':' disabled title="Needs a W-9 first"')+'>Mark paid</button></div></div>'});
      var build=P.building||[],rec=P.recover||[];
      if(build.length)h+='<div class="jb-staff"><div class="jb-plan-h">Approved, not on the list yet <span>Joins the list on the 1st once it reaches '+jbUsd(P.min_cents)+'</span></div>'+build.map(function(b){return '<div class="jb-member"><span>'+esc(b.name)+'</span><em>'+jbUsd(b.cents)+'</em></div>'}).join('')+'<button class="jb-btn" data-a="build">Add what has reached '+jbUsd(P.min_cents)+' to the list now</button></div>';
      if(rec.length)h+='<div class="jb-staff"><div class="jb-plan-h">Take off their next payout <span>Refunded after you had already paid</span></div>'+rec.map(function(b){return '<div class="jb-member"><span>'+esc(b.name)+'</span><em>'+jbUsd(b.cents)+'</em></div>'}).join('')+'</div>';
      var hist=P.payouts.filter(function(p){return p.state!=='pending'});
      if(hist.length)h+='<div class="jb-staff"><div class="jb-plan-h">History</div>'+hist.map(function(p){return '<div class="jb-member"><span>'+esc(p.name||p.email)+' &middot; '+esc(p.period)+' &middot; '+jbUsd(p.cents)+'</span><em>'+(p.state==='paid'?esc((p.method||'Paid')+(p.reference?' '+p.reference:'')+' · '+jbFmtDate(p.paid_at)):'Canceled')+'</em></div>'}).join('')+'</div>';
    }
    return h+'<p class="jb-msg" id="jbAdmMsg" role="status"></p></div>'}
  function load(note){Promise.all([supabase.rpc('jb_admin_ambassadors'),supabase.rpc('jb_admin_payouts')]).then(function(r){if(!document.body.contains(ov))return;
    if(r[0].error||r[1].error){err=jbRwErr(r[0].error?r[0]:r[1])||'Could not load the admin page.';ov.innerHTML=body();return}
    A=r[0].data||[];P=r[1].data||{payouts:[]};P.payouts=P.payouts||[];ov.innerHTML=body();if(note){var m=ov.querySelector('#jbAdmMsg');if(m)m.textContent=note}},function(){err='Could not load the admin page. Check your connection.';ov.innerHTML=body()})}
  function run(name,args,okNote){busy=true;var msg=ov.querySelector('#jbAdmMsg');if(msg)msg.textContent='Saving…';
    supabase.rpc(name,args).then(function(res){busy=false;if(res&&res.error){load(jbRwErr(res)||'That did not save.');return}if(name==='jb_admin_amb_decide'||name==='jb_admin_payout_paid')jbRwMailKick();load(okNote)},function(){busy=false;load('That did not save. Check your connection.')})}
  ov.innerHTML=body();load();
  ov.addEventListener('click',function(e){if(e.target===ov)return ov.jbClose();var b=e.target.closest('[data-a]');if(!b)return;var a=b.getAttribute('data-a');
    if(a==='close')return ov.jbClose();if(busy){if(a==='w9')e.preventDefault();return}
    if(a==='tab'){tab=b.getAttribute('data-v');ov.innerHTML=body();return}
    var card=b.closest('.jb-adm-card'),id=card&&(card.getAttribute('data-id')||card.getAttribute('data-amb'));
    if(a==='w9')return run('jb_admin_amb_w9',{p_id:id,p_on:b.checked},b.checked?'W-9 marked on file.':'W-9 unticked.');
    if(a==='decide'){var act=b.getAttribute('data-v');return run('jb_admin_amb_decide',{p_id:id,p_action:act},act==='approve'?'Approved. Their link is live.':act==='reject'?'Rejected.':'Suspended. Their link is off.')}
    if(a==='paid'){var pid=+card.getAttribute('data-pid');return run('jb_admin_payout_paid',{p_id:pid,p_method:card.querySelector('select').value,p_reference:card.querySelector('.jb-adm-act input:not([type=checkbox])').value},'Recorded as paid.')}
    if(a==='build')return run('jb_admin_payouts_build',{},'List updated.')});
}
// A quiet nudge after a coach gets something useful out of the app, at most once every two weeks.
function jbRwNudge(){
  if(!jbRw||demoMode||document.getElementById('jbRwNudge'))return;
  try{var last=+localStorage.getItem('jbRwNudgeT')||0;if(Date.now()-last<14*86400000)return;localStorage.setItem('jbRwNudgeT',String(Date.now()))}catch(_){return}
  var n=document.createElement('div');n.id='jbRwNudge';n.className='jb-rw-nudge';n.setAttribute('role','status');
  n.innerHTML='<span>Know a coach who&rsquo;d use this? Give '+jbUsd(jbRw.annual_cents)+', get '+jbUsd(jbRw.annual_cents)+'.</span><button class="jb-btn jb-pri" data-n="open">Earn rewards</button><button class="jb-x" data-n="x" aria-label="Dismiss">&times;</button>';
  n.addEventListener('click',function(e){var b=e.target.closest('[data-n]');if(!b)return;n.remove();if(b.getAttribute('data-n')==='open')openRewards()});
  document.body.appendChild(n);setTimeout(function(){if(n.parentNode)n.remove()},12000);
}
var jbAccess=null; // null = unknown / billing not set up (full access)
window.JBAccess={canEdit:function(){return !jbAccess||jbAccess.active!==false}};
function jbDaysLeft(a){if(!a||!a.trialEnds)return 0;return Math.max(0,Math.ceil((Date.parse(a.trialEnds)-Date.now())/86400000))}
function jbFmtDate(iso){try{return new Date(iso).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}catch(e){return ''}}
function loadAccess(then){
  if(!supabase||!currentUser){jbAccess=null;return}
  supabase.rpc('jb_access').then(function(r){
    if(r.error||!r.data||!r.data.signedIn){jbAccess=null;if(r.error)console.warn('Billing not set up:',r.error.message)}
    else jbAccess=r.data;
    if(typeof then==='function')then();
    render();
    var jbIntent=null;try{jbIntent=sessionStorage.getItem('jbIntent');if(jbAccess&&jbIntent)sessionStorage.removeItem('jbIntent')}catch(_){}
    if(jbAccess){jbRefAttach();
      if(jbIntent==='rw')jbRwLoad(function(){render();if(jbRw)openRewards();else showToast('Juice Box Rewards isn\u2019t open yet. Check back soon.')});else jbRwLoad()}
    if(jbAccess&&jbAccess.active===false&&!jbPaywallSeen){jbPaywallSeen=true;openAccount(true)}
    // An ambassador does not need a paid plan: their page opens on top of the plan screen, which is
    // still there when they close it.
    if(jbAccess&&jbIntent==='amb')openAmbassador();
    // Links in the trial emails (?plan) open the plan picker.
    if(jbAccess&&!jbPlanLinkDone&&/[?&]plan\b/.test(location.search)){jbPlanLinkDone=true;try{history.replaceState(history.state,'',location.pathname+location.hash)}catch(_){}if(!document.getElementById('jbAcct'))openAccount(false)}
    // New trial: send the welcome email (the function sends it only once per account).
    if(jbAccess&&jbAccess.role==='owner'&&jbAccess.status==='trialing'&&jbAccess.active&&!jbWelcomeTried){
      jbWelcomeTried=true;try{supabase.functions.invoke('welcome-email',{body:{}}).then(function(r){if(r&&r.data&&r.data.sent)jbTrack('trial_started')}).catch(function(){})}catch(_){}
    }
  },function(){jbAccess=null});
}
var jbPaywallSeen=false,jbWelcomeTried=false,jbPlanLinkDone=false;
// After Stripe Checkout or the billing portal sends the coach back: say so and refresh the plan.
function jbHandleReturn(){
  var m=/[?&]billing=(success|cancel|portal)/.exec(location.search);if(!m)return;
  try{history.replaceState(history.state,'',location.pathname+location.hash)}catch(_){}
  if(m[1]==='cancel'){showToast('Checkout canceled. Nothing was charged.');return}
  if(m[1]==='portal'){setTimeout(function(){loadAccess()},800);return}
  showToast('Payment received. Setting up your plan…');
  var tries=0;(function poll(){tries++;loadAccess(function(){
    if(jbAccess&&jbAccess.status==='active'){try{jbTrack('paid',{seats:jbAccess.seats,interval:jbAccess.interval})}catch(_){}showToast('You’re all set. Thanks for supporting Juice Box!');return}
    if(tries<8)setTimeout(poll,2000);
  })})();
}
function jbBanner(){
  var a=jbAccess;if(!a||demoMode)return '';
  if(a.active===false)return '<div class="jb-banner jb-banner-stop">'+(a.status==='trialing'?'Your free trial ended.':a.status==='past_due'?'Your payment didn’t go through.':'Your plan has ended.')+' You can still open and export everything, but changes won’t save. <button id="jbBannerBtn">'+(a.role==='coach'?'Details':'Choose a plan')+'</button></div>';
  if(a.status==='trialing'&&a.role==='owner'){var d=jbDaysLeft(a);return '<div class="jb-banner">Free trial: <b>'+d+' day'+(d===1?'':'s')+' left</b>. <button id="jbBannerBtn">Choose a plan</button></div>'}
  if(a.status==='past_due'&&a.role==='owner')return '<div class="jb-banner jb-banner-stop">Your last payment didn’t go through. <button id="jbBannerBtn">Update card</button></div>';
  return '';
}
function jbCall(fn,args){
  return supabase.rpc(fn,args||{}).then(function(r){if(r.error)throw new Error(r.error.message.replace(/^.*?: /,''));jbAccess=r.data;return r.data});
}
function jbBilling(body,btn,msg){
  if(btn){btn.disabled=true;btn.dataset.t=btn.textContent;btn.textContent='Opening Stripe…'}
  supabase.functions.invoke('billing',{body:body}).then(async function(r){
    var url=r&&r.data&&r.data.url;
    if(url){location.href=url;return}
    var msg=(r&&r.data&&r.data.error)||(r&&r.error&&r.error.message)||'Billing is not set up yet';
    try{var ctx=r&&r.error&&r.error.context;if(ctx&&ctx.status!==404){var j=await ctx.json();if(j&&j.error)msg=j.error}}catch(_){}
    throw new Error(msg);
  }).catch(function(e){
    if(btn){btn.disabled=false;btn.textContent=btn.dataset.t}
    if(msg)msg.textContent=/not set up|Failed to send|404|non-2xx|FunctionsFetchError|FunctionsHttpError/i.test(e.message)?'Payments aren’t switched on yet. Email hello@juiceboxfootball.cc and we’ll get you set up.':e.message;
  });
}
function jbPlanLine(a){
  if(a.status==='comped')return '<b>Free forever</b>. Thanks for being an early member.';
  if(a.status==='trialing'){var d=jbDaysLeft(a);return a.active?'<b>Free trial</b>: '+d+' day'+(d===1?'':'s')+' left (ends '+jbFmtDate(a.trialEnds)+')':'<b>Free trial ended</b> '+jbFmtDate(a.trialEnds)}
  if(a.status==='active'){var pr='';if(a.interval==='year'||a.interval==='month'){var q=jbQuote(a.seats,a.interval);pr=' &middot; $'+q.total+q.unit+(q.n>1?' ($'+q.each+' per coach)':'')}
    return '<b>Active</b>: '+a.seats+' coach seat'+(a.seats===1?'':'s')+pr+(a.periodEnd?', renews '+jbFmtDate(a.periodEnd):'')}
  if(a.status==='past_due')return '<b>Payment failed</b>. Update your card to keep editing.';
  return '<b>Canceled</b>';
}
function openAccount(isPaywall){
  var a=jbAccess,old=document.getElementById('jbAcct');if(old)old.remove();
  var ov=document.createElement('div');ov.id='jbAcct';ov.className='jb-acct-ov';
  var per='year';
  function seatPicker(n){
    var q=jbQuote(n,per);
    return '<div class="jb-seatpick"><span>Coaches</span><button type="button" data-a="minus" aria-label="Fewer coaches">&minus;</button><b id="jbSeatN">'+q.n+'</b><button type="button" data-a="plus" aria-label="More coaches">+</button>'+
      '<div class="jb-quote" id="jbQuote">'+jbQuoteHtml(q)+'</div></div>';
  }
  function perToggle(){return '<div class="jb-per"><button type="button" data-a="per" data-v="year" class="'+(per==='year'?'on':'')+'">Yearly <em>save 17%</em></button><button type="button" data-a="per" data-v="month" class="'+(per==='month'?'on':'')+'">Monthly</button></div>'}
  function body(){
    var h='<div class="jb-acct"><div class="jb-acct-h"><h2>'+(isPaywall&&a&&a.active===false?'Keep building with Juice Box':'Account &amp; billing')+'</h2><button class="jb-x" data-a="close" aria-label="Close">&times;</button></div>';
    h+='<div class="jb-acct-who">'+esc(currentUser?currentUser.email:'')+'</div>';
    h+='<div class="jb-brandrow"><div><b>Team branding</b><span>Default logo and colors for sheets, cards and exports. Each sheet builder can still switch brands for a one-off.</span></div><button class="jb-btn" data-a="branding">Edit team branding</button></div>';
    h+='<div class="jb-brandrow"><div><b>Backup</b><span>Download every file and card in your library as one file. Keep it somewhere safe. Juice Box also keeps a daily copy on the server for a week.</span></div><button class="jb-btn" data-a="backup">Download backup</button></div>';
    h+='<div class="jb-brandrow"><div><b>Need a hand?</b><span>Questions, something broken, or a feature your staff needs. It goes straight to the coach who built this.</span></div><button class="jb-btn" data-support="Account">Send a message</button></div>';
    if(!a){
      h+='<p class="jb-note">Plans aren’t switched on yet. Everything is free for now.</p>';
      return h+'<div class="jb-acct-f"><button class="jb-btn" data-a="signout">Sign out</button></div></div>';
    }
    if(a.role==='coach'){
      h+='<div class="jb-row"><span>Team</span><div>'+esc(a.teamName||'Your staff')+'</div></div>';
      h+='<div class="jb-row"><span>Plan</span><div>'+jbPlanLine(a)+'</div></div>';
      h+='<p class="jb-note">Your seat is paid for by <b>'+esc(a.ownerEmail||'your head coach')+'</b>. Billing questions go to them.</p>';
      return h+'<div class="jb-acct-f"><button class="jb-btn" data-a="signout">Sign out</button></div></div>';
    }
    h+='<div class="jb-row"><span>Team name</span><div class="jb-inline"><input id="jbTeamName" maxlength="80" placeholder="e.g. Corner Canyon Football" value="'+esc(a.teamName||'')+'"/><button class="jb-btn" data-a="name">Save</button></div></div>';
    h+='<div class="jb-row"><span>Plan</span><div>'+jbPlanLine(a)+'</div></div>';
    var paid=a.status==='active'||a.status==='past_due';
    if(a.status!=='comped'){
      if(paid){
        h+='<div class="jb-row"><span>Billing</span><div><button class="jb-btn jb-pri" data-a="portal">'+(a.status==='past_due'?'Update card':'Manage billing')+'</button><div class="jb-sub">Add or remove seats, update your card, download invoices or cancel. Opens Stripe.</div></div></div>';
      }else{
        h+='<div class="jb-plan"><div class="jb-plan-h">Choose your plan <span>Per coach. Every feature included.</span></div>'+perToggle()+
          '<div class="jb-tiers">'+jbTiers().map(function(t){return '<div class="jb-tier"><div class="jb-tier-n">'+(t.max===Infinity?t.min+'+':t.min===t.max?t.min:t.min+'&ndash;'+t.max)+' coach'+(t.max===1?'':'es')+'</div><div class="jb-tier-p">$'+(per==='month'?jbMoney(jbMonthly(t)):t.price)+'<small>'+(per==='month'?'/mo':'/yr')+'</small></div>'+(t.save?'<div class="jb-badge">Save '+t.save+'%</div>':'<div class="jb-badge jb-badge-0">&nbsp;</div>')+'</div>'}).join('')+'</div>'+
          (per==='month'?'<div class="jb-sub">Cancel anytime. Yearly costs about 17% less.</div>':'')+
          seatPicker(Math.max(1,a.used||1))+
          '<button class="jb-btn jb-pri jb-wide" data-a="checkout">Continue to checkout</button>'+
          '<div class="jb-sub">Secure checkout with Stripe: card, Apple Pay or Google Pay. Need a school PO or invoice? Email <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a>.</div></div>';
      }
    }
    if(a.status==='comped'){
      h+='<div class="jb-staff"><div class="jb-plan-h">Share with your staff</div>'+
        '<div class="jb-sub" style="margin:0 0 10px">Free forever covers your account. Coaches you share Juice Box with get their own 7-day free trial, then pick a plan.</div>'+
        '<button class="jb-btn" data-a="share">Copy link to Juice Box</button></div>';
      h+='<p class="jb-msg" id="jbMsg" role="status"></p>';
      return h+'<div class="jb-acct-f"><button class="jb-btn" data-a="signout">Sign out</button></div></div>';
    }
    // Staff seats
    var cap=a.status==='comped'?null:(a.status==='trialing'?5:a.seats);
    h+='<div class="jb-staff"><div class="jb-plan-h">Your staff <span>'+(cap?a.used+' of '+cap+' seat'+(cap===1?'':'s')+' used'+(a.status==='trialing'?' during the trial':''):a.used+' coach'+(a.used===1?'':'es'))+'</span></div>'+
      '<div class="jb-member"><span>'+esc(currentUser.email)+'</span><em>You</em></div>'+
      (a.members||[]).map(function(m){return '<div class="jb-member"><span>'+esc(m.email)+'</span><em>'+(m.joined?'Joined':'Invited')+'</em><button class="jb-link" data-a="remove" data-e="'+esc(m.email)+'">Remove</button></div>'}).join('')+
      '<div class="jb-inline"><input id="jbInvite" type="email" placeholder="coach@school.org"/><button class="jb-btn" data-a="invite">Invite</button></div>'+
      '<div class="jb-sub">They sign in to Juice Box with that email and get full access on your plan. Each coach keeps their own cards and playbook. To show them your playbook, send a view-only link from <b>Playbook &rarr; Share</b>.</div></div>';
    h+='<p class="jb-msg" id="jbMsg" role="status"></p>';
    return h+'<div class="jb-acct-f"><button class="jb-btn" data-a="signout">Sign out</button>'+(isPaywall&&a.active===false?'<button class="jb-btn" data-a="close">Just look around</button>':'')+'</div></div>';
  }
  var seats=Math.max(1,(a&&a.used)||1);
  function paint(){ov.innerHTML=body();var n=ov.querySelector('#jbSeatN');if(n){seats=Math.max(seats,1);n.textContent=seats;upd()}}
  function upd(){var q=jbQuote(seats,per),n=ov.querySelector('#jbSeatN'),qq=ov.querySelector('#jbQuote');if(n)n.textContent=q.n;if(qq)qq.innerHTML=jbQuoteHtml(q)}
  function say(t){var m=ov.querySelector('#jbMsg');if(m)m.textContent=t}
  function close(){ov.remove();document.removeEventListener('keydown',onKey,true)}
  function onKey(e){if(e.key==='Escape'){e.stopPropagation();close()}}
  ov.addEventListener('click',function(e){
    if(e.target===ov)return close();
    var b=e.target.closest('[data-a]');if(!b)return;var act=b.getAttribute('data-a');
    if(act==='branding'){close();var bm=document.getElementById('brandingModal');if(bm)bm.style.display='flex';return}
    if(act==='close')return close();
    if(act==='backup'){try{if(!cloudLoaded){showToast('Your files are still loading. Try again in a moment.');return}
        jbSyncActive();var bp=buildSavePayload(),bn=jbCountCards(bp.games);
        psDownload(new Blob([JSON.stringify(bp)],{type:'application/json'}),'JuiceBox_backup_'+new Date().toISOString().slice(0,10)+'.json');
        showToast('Backup downloaded: '+bp.games.length+' file'+(bp.games.length===1?'':'s')+', '+bn+' card'+(bn===1?'':'s')+'.');try{jbTrack('backup_downloaded',{cards:bn})}catch(_){}}catch(err){showToast('Could not build the backup.')}return}
    if(act==='signout'){close();return signOut()}
    if(act==='minus'){seats=Math.max(1,seats-1);return upd()}
    if(act==='plus'){seats=Math.min(200,seats+1);return upd()}
    if(act==='per'){per=b.getAttribute('data-v');return paint()}
    if(act==='checkout'){try{jbTrack('checkout_started',{seats:seats,interval:per})}catch(_){}return jbBilling({action:'checkout',seats:seats,interval:per},b,ov.querySelector('#jbMsg'))}
    if(act==='share'){var url=location.origin+'/';(navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){say('Link copied: '+url)},function(){say(url)});return}
    if(act==='portal')return jbBilling({action:'portal'},b,ov.querySelector('#jbMsg'));
    if(act==='name'){var v=ov.querySelector('#jbTeamName').value;jbCall('jb_set_team_name',{p_name:v}).then(function(){a=jbAccess;say('Saved.')},function(err){say(err.message)});return}
    if(act==='invite'){var em=ov.querySelector('#jbInvite').value.trim();if(!em)return say('Type a coach’s email first.');
      jbCall('jb_invite',{p_email:em}).then(function(){a=jbAccess;paint();say('Invited '+em+'. Tell them to sign in at juiceboxfootball.cc with that email.')},function(err){say(err.message)});return}
    if(act==='remove'){var e2=b.getAttribute('data-e');jbCall('jb_remove_member',{p_email:e2}).then(function(){a=jbAccess;paint();say('Removed '+e2+'.')},function(err){say(err.message)});return}
  });
  document.addEventListener('keydown',onKey,true);
  document.body.appendChild(ov);paint();
}

function showApp(){
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('landing-page').classList.add('hidden');
  try{window.dispatchEvent(new Event('resize'))}catch(e){}
}

function getDemoData(){
  var c1=mkCard();c1.fk='3x1R';c1.play='Dagger';c1.dd='3rd & 7';c1.hash='M';c1.dfk='nickel';
  c1.asgn={X:'go',Z:'dig',H:'seam',Y:'hitch',RB:'bpass'};
  c1.notes='#2 clears the seam, Z digs at 12 behind him. Y sits at 5 as the checkdown.';
  c1.tags=['Pass'];

  var c2=mkCard();c2.fk='3x1R';c2.play='Flood Rt';c2.dd='2nd & 6';c2.hash='R';c2.dfk='43over';
  c2.asgn={X:'comeback',Z:'corner',H:'flat',Y:'bpass',RB:'swing'};
  c2.notes='3-level flood: corner/flat/swing. Read Cover 3 corner.';
  c2.tags=['Pass'];

  var c3=mkCard();c3.fk='doubR';c3.play='Inside Zone';c3.dd='1st & 10';c3.hash='L';c3.dfk='43over';
  c3.asgn={X:'bpass',Z:'bpass',H:'bpass',Y:'bdrive',RB:'riz'};
  c3.notes='Zone right. RB reads the 3-tech. Backside DE is the give/pull key.';
  c3.tags=['Run'];

  var c4=mkCard();c4.fk='treyR';c4.play='Power';c4.dd='2nd & 3';c4.hash='M';c4.dfk='43over';
  c4.asgn={X:'bpass',Z:'bpass',H:'bdrive',Y:'bdrive',RB:'rpwr'};
  c4.notes='Guard pulls, TE kicks DE. Downhill run to the strong side.';
  c4.tags=['Run'];

  var c5=mkCard();c5.fk='3x1R';c5.play='Smash';c5.dd='3rd & 7';c5.hash='R';c5.dfk='43over';
  c5.asgn={X:'hitch',Z:'corner',H:'slant',Y:'bpass',RB:'flat'};
  c5.notes='Smash concept: hitch/corner to the boundary. QB reads CB.';
  c5.tags=['Pass'];

  var c6=mkCard();c6.fk='deuceR';c6.play='Counter';c6.dd='1st & 10';c6.hash='M';c6.dfk='43over';
  c6.asgn={X:'bpass',Z:'bpass',H:'bpass',Y:'bdrive',RB:'rctr'};
  c6.notes='Guard and tackle pull. RB takes counter step then follows pullers.';
  c6.tags=['Run'];

  var g1=mkGame('Demo: Week 1 vs Central');g1.cards=[c1,c2,c3];
  var g2=mkGame('Demo: Week 2 vs Eastside');g2.cards=[c4,c5,c6];
  return{games:[g1,g2],activeGame:0};
}

function enterDemoMode(){
  demoMode=true;
  loadGamesFromData(getDemoData());
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('landing-page').classList.add('hidden');
  render();
}

function exitDemoToAuth(){
  demoMode=false;window.jbDemoSample=false;
  games=[mkGame('Week 1')];activeGameIdx=0;
  cards=games[0].cards;activeIdx=0;gameTitle='Week 1';
  showSignIn('up');
  showLanding();
}

// Card ids restart at 1 every session, so saved files could hold two cards with one id. Play sheets and
// installs find cards by id: give every card in a file its own id and start new ids above all of them.
function jbFixIds(){var max=0,lists=[];games.forEach(function(g){[g.cards,g.playDesigns].forEach(function(L){if(Array.isArray(L)){lists.push(L);L.forEach(function(c){if(c&&typeof c.id==='number'&&c.id>max)max=c.id})}})});
  lists.forEach(function(L){var seen={};L.forEach(function(c){if(!c)return;if(typeof c.id!=='number'||seen[c.id])c.id=++max;seen[c.id]=1})});
  if(max>=nid)nid=max+1}
function loadGamesFromData(d){
  if(d&&d.games&&Array.isArray(d.games)){
    // New multi-game format
    games=d.games;
    activeGameIdx=d.activeGame||0;
    if(activeGameIdx>=games.length)activeGameIdx=0;
  }else if(d&&d.t!==undefined){
    // Old single-game format — migrate
    games=[{name:d.t||'Week 1',cards:d.c||[mkCard()]}];
    activeGameIdx=0;
  }else if(Array.isArray(d)){
    games=[{name:'Week 1',cards:d}];
    activeGameIdx=0;
  }else{
    games=[mkGame('Week 1')];
    activeGameIdx=0;
  }
  jbFixIds();
  cards=games[activeGameIdx].cards;
  gameTitle=games[activeGameIdx].name;
  activeIdx=0;selPlayer=null;selLabel=null;
}

// keepPlace: stay on the file and card the coach is looking at (used when another device's changes
// are pulled in while the app is already open).
function loadFromCloud(keepPlace){
  if(!supabase||!currentUser||loadingCloud)return; // sign-in fires this twice; one load is enough
  loadingCloud=true;
  var keepName=keepPlace?gameTitle:null,keepIdx=keepPlace?activeIdx:0;
  supabase.from('cards').select('*').eq('user_id',currentUser.id).limit(1).then(function(res){
    loadingCloud=false;
    if(res.error){
      console.warn('Cloud load failed:',res.error);
      ensureRenderableData();
      render();
      try{showToast('Could not load your files. Refresh to try again. Nothing will be saved until they load.')}catch(_){}
    }else if(res.data&&res.data.length>0){
      var row=res.data[0],cd=row.cards_data;
      var rec=keepPlace?null:jbUnsavedLocal(Date.parse(row.updated_at)||0);if(rec)cd=rec; // work this device never got to the cloud
      // Another device (or tab) saved a far smaller library than the one open here: ask before taking it.
      if(keepPlace&&cloudLoaded){var mine=jbCountCards(games),theirs=jbCountCards(cd&&cd.games);
        if(jbBigDrop(mine,theirs)&&confirm('The saved copy of your library has '+theirs+' card'+(theirs===1?'':'s')+', but this window has '+mine+'.\n\nOK: keep the '+mine+' cards open here and save them.\nCancel: load the smaller saved copy.')){
          cloudStamp=Date.parse(row.updated_at)||0;jbCloudCount=theirs;jbDropBlocked=false;saveToCloud();return}}
      jbCloudCount=jbCountCards(cd&&cd.games);jbDropBlocked=false;
      loadGamesFromData(cd);
      if(keepName!==null){
        for(var kgi=0;kgi<games.length;kgi++){if(games[kgi]&&games[kgi].name===keepName){activeGameIdx=kgi;activeIdx=keepIdx;break}}
      }
      // Settings changed here and not uploaded yet stay as they are; the pending upload carries them.
      var uploadSettings=settingsDirty?true:applyCloudSettings(cd&&cd.settings);
      cloudStamp=Date.parse(row.updated_at)||0;
      cloudLoaded=true;
      ensureRenderableData();
      // This render only shows what was just loaded, so it must not write the same data straight back.
      skipNextAutoSave=true;render();skipNextAutoSave=false;
      if(rec)saveToCloud();
      if(uploadSettings)syncSettingsSoon();
      setTimeout(jbObCheck,400);
    }else{
      cloudLoaded=true;applyCloudSettings(null);
      // No cloud data — try loading from localStorage as migration
      var loadedLocal=false;
      try{
        var r=localStorage.getItem(lsKey('scoutCards2'));
        if(r){loadGamesFromData(JSON.parse(r));loadedLocal=true}
      }catch(e){console.warn('Local data load failed:',e)}
      ensureRenderableData();
      render();
      if(loadedLocal)saveToCloud();
      setTimeout(jbObCheck,400);
    }
  }).catch(function(err){
    loadingCloud=false;
    console.warn('Cloud load crashed:',err);
    ensureRenderableData();
    render();
  });
}

function getScoutReports(){return games[activeGameIdx].scoutReports||(games[activeGameIdx].scoutReports=[])}

function buildSavePayload(){
  // Sync current state back to games array
  if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
  else{games[activeGameIdx].cards=cards}
  games[activeGameIdx].name=gameTitle;
  return{games:games,activeGame:activeGameIdx,settings:buildSettings()};
}

function ensureRenderableData(){
  if(!Array.isArray(games)||!games.length){
    games=[mkGame('Week 1')];
    activeGameIdx=0;
  }
  if(activeGameIdx<0||activeGameIdx>=games.length)activeGameIdx=0;
  var game=games[activeGameIdx]||(games[activeGameIdx]=mkGame('Week 1'));
  if(!game.name)game.name='Week '+(activeGameIdx+1);
  if(!Array.isArray(game.cards)||!game.cards.length)game.cards=[mkCard()];
  if(!Array.isArray(game.playDesigns))game.playDesigns=[];
  if(!Array.isArray(game.scoutReports))game.scoutReports=[];
  if(appMode==='playdesign'){
    if(!game.playDesigns.length)game.playDesigns=[mkPlayCard()];
    cards=game.playDesigns;
  }else{
    cards=game.cards;
  }
  gameTitle=game.name;
  activeIdx=Math.max(0,Math.min(activeIdx||0,cards.length-1));
}

// Analytics: the first time a coach saves a card with real work on it (routes or assignments).
function jbTrackFirstCard(payload){
  try{
    var k='jbFirstCard_'+(currentUser&&currentUser.id);if(localStorage.getItem(k))return;
    var built=(payload.games||[]).some(function(g){return (g.cards||[]).some(function(c){return (c.asgn&&Object.keys(c.asgn).length)||(c.routePts&&Object.keys(c.routePts).length)||(c.lines&&c.lines.length)})});
    if(built){localStorage.setItem(k,'1');jbTrack('first_card_built')}
  }catch(_){}
}
// Unsaved-work marker: set while a change is waiting to reach the cloud, cleared when it lands. If the
// page is refreshed or closed in that window, the next load takes this device's backup copy instead.
var saveAgain=false;
function jbMarkUnsaved(on){try{if(on)localStorage.setItem(lsKey('jbUnsaved'),String(Date.now()));else localStorage.removeItem(lsKey('jbUnsaved'))}catch(e){}}
function jbSyncActive(){if(!games[activeGameIdx])return;if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}else{games[activeGameIdx].cards=cards}games[activeGameIdx].name=gameTitle}
function jbSavePending(){return !!(autoSaveTimer||savingToCloud||saveAgain)}
// 'off' = nothing is kept (demo or signed out), 'saving', 'saved'
function jbSaveStatus(){return (!supabase||!currentUser||demoMode)?'off':jbSavePending()?'saving':'saved'}
// Save right now instead of waiting out the 2 second pause after an edit.
function jbSaveNow(){if(skipNextAutoSave)return;if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=null}jbSyncActive();if(games[activeGameIdx])games[activeGameIdx].updatedAt=Date.now();saveToCloud()}
// The backup copy from this device, if it holds work the cloud copy (stamped cloudT) never got.
function jbUnsavedLocal(cloudT){try{var t=+localStorage.getItem(lsKey('jbUnsaved'))||0;if(!t)return null;if(t<=cloudT){jbMarkUnsaved(false);return null}
  var r=localStorage.getItem(lsKey('scoutCards2'));var d=r?JSON.parse(r):null;return d&&Array.isArray(d.games)&&d.games.length?d:null}catch(e){return null}}
var jbDropBlocked=false;
function saveToCloud(){
  if(!supabase||!currentUser)return;
  if(savingToCloud){saveAgain=true;return} // a save is in flight: send the newer copy as soon as it lands
  if(!cloudLoaded)return; // never save over the cloud copy before it has been read
  if(window.JBAccess&&!window.JBAccess.canEdit()){try{localStorage.setItem(lsKey('scoutCards2'),JSON.stringify(buildSavePayload()))}catch(e){}return} // view only after the trial
  var payload=buildSavePayload(),nowCount=jbCountCards(payload.games);
  // A save that would drop most of the library is never silent.
  if(jbBigDrop(jbCloudCount,nowCount)){
    if(jbDropBlocked)return;
    jbKeepBackup(true);
    if(!confirm('This would replace your saved library of '+jbCloudCount+' cards with '+nowCount+'.\n\nOK: yes, I deleted those on purpose. Save it.\nCancel: do not save. Refresh the page to get your library back.')){
      jbDropBlocked=true;try{showToast('Not saved. Refresh the page to load your full library.')}catch(_){}return}
  }
  jbKeepBackup(false);
  savingToCloud=true;
  if(settingsSyncTimer){clearTimeout(settingsSyncTimer);settingsSyncTimer=null}
  var iso=new Date().toISOString();
  var hadDirty=settingsDirty;settingsDirty=false;
  function again(){if(saveAgain){saveAgain=false;saveToCloud();return true}return false}
  function saved(r){savingToCloud=false;if(r&&r.error&&/JB_PLAN_ENDED/.test(r.error.message||'')){if(hadDirty)settingsDirty=true;saveAgain=false;loadAccess();return} // the plan ended while the app was open: switch to view only
  if(r&&!r.error){cloudStamp=Date.parse(iso);jbCloudCount=nowCount;jbTrackFirstCard(payload);if(!again()&&!autoSaveTimer)jbMarkUnsaved(false)}else{if(hadDirty)settingsDirty=true;again()}}
  function failed(){savingToCloud=false;if(hadDirty)settingsDirty=true;saveAgain=false} // a dropped connection must not block every later save
  supabase.from('cards').select('id').eq('user_id',currentUser.id).limit(1).then(function(res){
    if(res.data&&res.data.length>0){
      supabase.from('cards').update({cards_data:payload,updated_at:iso}).eq('user_id',currentUser.id).then(saved,failed);
    }else{
      supabase.from('cards').insert({user_id:currentUser.id,cards_data:payload,updated_at:iso}).then(saved,failed);
    }
  },failed);
  // Also keep localStorage as backup
  try{localStorage.setItem(lsKey('scoutCards2'),JSON.stringify(payload))}catch(e){}
}

function autoSave(){
  if(skipNextAutoSave)return;
  // Signed in but the library has not loaded yet: what is on screen is the blank starting file, and
  // saving it would replace the real library in the cloud.
  if(supabase&&currentUser&&!demoMode&&!cloudLoaded)return;
  if(autoSaveTimer)clearTimeout(autoSaveTimer);
  if(supabase&&currentUser&&!demoMode)jbMarkUnsaved(true);
  autoSaveTimer=setTimeout(function(){
    autoSaveTimer=null; // so "is a save pending?" checks are true only while one really is
    if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
    else{games[activeGameIdx].cards=cards}
    games[activeGameIdx].name=gameTitle;
    games[activeGameIdx].updatedAt=Date.now(); // drives the Files browser 'recent' sort
    saveToCloud();
  },2000);
}

// Flush any pending save immediately when leaving the tab
document.addEventListener('visibilitychange',function(){
  if(document.hidden&&(autoSaveTimer||settingsSyncTimer)){
    clearTimeout(autoSaveTimer);autoSaveTimer=null;
    if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
    else{games[activeGameIdx].cards=cards}
    games[activeGameIdx].name=gameTitle;saveToCloud();
  }
});

// Refresh or close while a change has not reached the cloud yet: the request may be cut off, so write
// this device's backup now. The next load picks it up (see jbUnsavedLocal) and sends it to the cloud.
window.addEventListener('pagehide',function(){if(!supabase||!currentUser||demoMode||!cloudLoaded)return;
  if(jbSavePending()){jbSyncActive();try{localStorage.setItem(lsKey('scoutCards2'),JSON.stringify(buildSavePayload()));jbMarkUnsaved(true)}catch(e){}}});

// Coming back to the app (tab shown again, iPad woken up, window focused): if another device has
// saved since this one last loaded or saved, pull that in before the coach starts editing, so this
// device does not overwrite the newer copy with what it had in memory.
var refreshingCloud=false;
function refreshFromCloudIfNewer(){
  if(!supabase||!currentUser||!cloudLoaded||autoSaveTimer||settingsSyncTimer||settingsDirty||savingToCloud||refreshingCloud||loadingCloud)return;
  refreshingCloud=true;
  supabase.from('cards').select('updated_at').eq('user_id',currentUser.id).limit(1).then(function(res){
    refreshingCloud=false;
    var row=res&&res.data&&res.data[0];if(!row)return;
    var t=Date.parse(row.updated_at)||0;
    if(Math.abs(t-cloudStamp)>1000&&!autoSaveTimer&&!settingsSyncTimer&&!savingToCloud)loadFromCloud(true);
  },function(){refreshingCloud=false});
}
document.addEventListener('visibilitychange',function(){if(!document.hidden)refreshFromCloudIfNewer()});
window.addEventListener('focus',refreshFromCloudIfNewer);

function signOut(){
  try{if(window.posthog&&posthog.reset)posthog.reset()}catch(_){}
  if(!supabase)return;
  supabase.auth.signOut().then(function(){
    currentUser=null;
    showLanding();
  });
}

// ===== CONSTANTS =====
var FW = 720, FH = 520;
// Field covers exactly 50 yards. 5-yard increments.
var MARGIN_TOP = 15, MARGIN_BOT = 15;
var FIELD_PX = FH - MARGIN_TOP - MARGIN_BOT; // 490 usable pixels
var TOTAL_YARDS = 35;
var YPX = FIELD_PX / TOTAL_YARDS;             // ~14 px per yard
var Y5 = 5 * YPX;                              // ~70px per 5 yards

// LOS positioned so 25 yards above, 10 yards below
var LOS_YARDS_FROM_TOP = 25;
var LOS_Y = MARGIN_TOP + LOS_YARDS_FROM_TOP * YPX; // ~365

var CX = FW/2;
var OL_SP = 27;
var OL_Y = LOS_Y + 12; // OL right on the ball

// Player colors matching pro apps
var COL_OL = '#cc0000';     // Red - OL
var COL_SKILL = '#cc0000';  // Red - skill offense
var COL_QB = '#cc0000';     // Red - QB
var COL_DEF_DL = '#0055cc'; // Blue - DL
var COL_DEF_LB = '#0055cc'; // Blue - LB
var COL_DEF_DB = '#0055cc'; // Blue - DB
var COL_ROUTE = '#000000';
var COL_RUN = '#000000';
var COL_BLOCK = '#000000';
var COL_MOTION = '#9333ea';

// ===== FORMATIONS (Offense) =====
// side types: 'c'=center, 'ol'=guard/tackle, 'qb', 'wr', 'rb', 'te'
// Coordinates from FORMATIONS-REFERENCE.md (0-100 scale converted to SVG)
function olBase(){return{C:{x:CX,y:OL_Y,l:'C',side:'c'},LG:{x:CX-OL_SP,y:OL_Y,l:'LG',side:'ol'},RG:{x:CX+OL_SP,y:OL_Y,l:'RG',side:'ol'},LT:{x:CX-OL_SP*2,y:OL_Y,l:'LT',side:'ol'},RT:{x:CX+OL_SP*2,y:OL_Y,l:'RT',side:'ol'}}}
// Tight OL splits for jumbo/goal line
function olTight(){return{C:{x:CX,y:OL_Y,l:'C',side:'c'},LG:{x:CX-OL_SP*.9,y:OL_Y,l:'LG',side:'ol'},RG:{x:CX+OL_SP*.9,y:OL_Y,l:'RG',side:'ol'},LT:{x:CX-OL_SP*1.8,y:OL_Y,l:'LT',side:'ol'},RT:{x:CX+OL_SP*1.8,y:OL_Y,l:'RT',side:'ol'}}}
// Reference coordinate conversion: ref 0-100 → SVG pixels
var _YS=70/17; // Y scale factor (ref 58→OL_Y, ref 75→OL_Y+70)
function _rx(v){return Math.round(v/100*FW)}
function _ry(v){return Math.round(OL_Y+(v-58)*_YS)}
function _p(px,py,l,s){return{x:_rx(px),y:_ry(py),l:l,side:s}}
var FORMATIONS={
// — SHOTGUN —
'doubR':{name:'Doubles Rt',p:function(){var o=olBase();o.X=_p(10,58,'X','wr');o.H=_p(25,61,'H','wr');o.Y=_p(75,61,'Y','wr');o.Z=_p(90,58,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(56,75,'RB','rb');return o}},
'doubL':{name:'Doubles Lt',p:function(){var o=olBase();o.X=_p(90,58,'X','wr');o.H=_p(75,61,'H','wr');o.Y=_p(25,61,'Y','wr');o.Z=_p(10,58,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(44,75,'RB','rb');return o}},
'3x1R':{name:'Trips Rt',p:function(){var o=olBase();o.X=_p(10,58,'X','wr');o.Z=_p(90,61,'Z','wr');o.H=_p(75,61,'H','wr');o.Y=_p(65,61,'Y','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(44,75,'RB','rb');return o}},
'3x1L':{name:'Trips Lt',p:function(){var o=olBase();o.X=_p(90,58,'X','wr');o.Z=_p(10,61,'Z','wr');o.H=_p(25,61,'H','wr');o.Y=_p(35,61,'Y','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(56,75,'RB','rb');return o}},
'treyR':{name:'Trey Rt',p:function(){var o=olBase();o.Y=_p(65,58,'Y','te');o.H=_p(72,61,'H','te');o.X=_p(10,58,'X','wr');o.Z=_p(88,61,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(44,75,'RB','rb');return o}},
'treyL':{name:'Trey Lt',p:function(){var o=olBase();o.Y=_p(35,58,'Y','te');o.H=_p(28,61,'H','te');o.X=_p(90,58,'X','wr');o.Z=_p(12,61,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(56,75,'RB','rb');return o}},
'deuceR':{name:'Deuce Rt',p:function(){var o=olBase();o.Y=_p(65,58,'Y','te');o.X=_p(10,58,'X','wr');o.H=_p(25,61,'H','wr');o.Z=_p(90,61,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(56,75,'RB','rb');return o}},
'deuceL':{name:'Deuce Lt',p:function(){var o=olBase();o.Y=_p(35,58,'Y','te');o.X=_p(90,58,'X','wr');o.H=_p(75,61,'H','wr');o.Z=_p(10,61,'Z','wr');o.QB=_p(50,75,'QB','qb');o.RB=_p(44,75,'RB','rb');return o}},
'empty':{name:'Empty 3x2',p:function(){var o=olBase();o.X=_p(10,58,'X','wr');o.H=_p(25,61,'H','wr');o.Z=_p(90,58,'Z','wr');o.W=_p(75,61,'W','wr');o.F=_p(65,61,'F','wr');o.QB=_p(50,75,'QB','qb');return o}},
};

// ===== DEFENSIVE FRONTS =====
// _dp: defensive position using actual yards from LOS (not the ref coordinate system)
// _dp(xPct, yardsOffLOS, label, side) — xPct is 0-100 field width, yards is depth above LOS
function _dp(px,yds,l,s){return{x:_rx(px),y:Math.round(LOS_Y-yds*YPX-6),l:l,side:s}}
// Standard depths: DL=1yd, LB=5yd, CB=3yd, Safety=12yd
// _dl: a defensive lineman by technique, measured from the offensive line itself (px left/right of
// the center) so the front sits on the linemen instead of floating wide of them. 4-3 strength is right.
var DL_T={0:0,1:10,'2i':20,2:OL_SP,3:34,'4i':46,4:OL_SP*2,5:66,7:74};
function _dl(tech,sideSign,l){return{x:Math.round(CX+sideSign*DL_T[tech]),y:Math.round(LOS_Y-0.5*YPX-6),l:l,side:'dl'}}
// A flipped card should name the formation it now shows: Trips Rt flipped is Trips Lt. When the
// mirrored formation exists, switch to it and drop the mirror flag (the Lt set is already mirrored);
// the flipped player positions stay as stored overrides, so the picture does not move.
function jbMirrorKey(dict,k){var f=dict&&dict[k];if(!f||!f.name)return null;
  var sw={Rt:'Lt',Lt:'Rt',Right:'Left',Left:'Right',RT:'LT',LT:'RT'};
  var m=f.name.replace(/\b(Rt|Lt|Right|Left|RT|LT)\b/g,function(w){return sw[w]});if(m===f.name)return null;
  for(var kk in dict)if(dict[kk]&&dict[kk].name===m)return kk;return null}
function jbFlipFormation(card){var k=jbMirrorKey(FORMATIONS,card.fk);if(k){card.fk=k;card.mir=!card.mir}}
var DEF_FRONTS={
'none':{name:'No Defense',p:function(){return{}}},
'43over':{name:'4-3 Over',p:function(){return{
  E1:_dl(5,-1,'E'),N:_dl(1,-1,'N'),T:_dl(3,1,'T'),E2:_dl(5,1,'E'),
  W:_dp(38,5,'W','lb'),M:_dp(50,5,'M','lb'),S:_dp(60,5,'$','lb'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'43under':{name:'4-3 Under',p:function(){return{
  E1:_dl(5,-1,'E'),T:_dl(3,-1,'T'),N:_dl(1,1,'N'),E2:_dl(5,1,'E'),
  W:_dp(35,5,'W','lb'),M:_dp(50,5,'M','lb'),S:_dp(62,5,'$','lb'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'tite':{name:'Tite',p:function(){return{
  E1:_dl('4i',-1,'E'),N:_dl(0,1,'N'),E2:_dl('4i',1,'E'),
  W:_dp(33,5,'W','lb'),M:_dp(50,5,'M','lb'),S:_dp(67,5,'$','lb'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'odd':{name:'3-4 / Odd',p:function(){return{
  E1:_dl(4,-1,'E'),N:_dl(0,1,'N'),E2:_dl(4,1,'E'),
  OLB1:_dp(32,3,'S','lb'),OLB2:_dp(68,3,'J','lb'),M1:_dp(45,5,'M','lb'),M2:_dp(55,5,'W','lb'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'bear':{name:'Bear',p:function(){return{
  E1:_dl(7,-1,'E'),T1:_dl(3,-1,'T'),N:_dl(0,1,'N'),T2:_dl(3,1,'T'),E2:_dl(7,1,'E'),
  S:_dp(70,3,'$','lb'),M:_dp(50,5,'M','lb'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'nickel':{name:'Nickel 4-2-5',p:function(){return{
  E1:_dl(5,-1,'E'),T:_dl(3,1,'T'),N:_dl(1,-1,'N'),E2:_dl(5,1,'E'),
  M:_dp(50,5,'M','lb'),W:_dp(40,5,'W','lb'),NB:_dp(25,5,'NB','db'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
'dime':{name:'Dime 4-1-6',p:function(){return{
  E1:_dl(5,-1,'E'),T:_dl(3,1,'T'),N:_dl(1,-1,'N'),E2:_dl(5,1,'E'),
  M:_dp(50,5,'M','lb'),NB:_dp(25,5,'NB','db'),DB:_dp(75,5,'DB','db'),
  CB1:_dp(10,3,'C','db'),CB2:_dp(90,3,'C','db'),BS:_dp(40,12,'BS','db'),FS:_dp(60,12,'FS','db')
}}},
};

// ===== ROUTES =====
var ROUTES={
// Vertical
go:{n:'Go',t:'pass',c:COL_ROUTE},
post:{n:'Post',t:'pass',c:COL_ROUTE},
corner:{n:'Corner',t:'pass',c:COL_ROUTE},
seam:{n:'Seam',t:'pass',c:COL_ROUTE},
wheel:{n:'Wheel',t:'pass',c:COL_ROUTE},
// Intermediate
dig:{n:'Dig',t:'pass',c:COL_ROUTE},
out:{n:'Out',t:'pass',c:COL_ROUTE},
comeback:{n:'Comeback',t:'pass',c:COL_ROUTE},
slant:{n:'Slant',t:'pass',c:COL_ROUTE},
over:{n:'Over',t:'pass',c:COL_ROUTE},
hitch:{n:'Hitch',t:'pass',c:COL_ROUTE},
// Quick/Short
flat:{n:'Flat',t:'pass',c:COL_ROUTE},
screen:{n:'Screen',t:'pass',c:COL_ROUTE},
drag:{n:'Drag',t:'pass',c:COL_ROUTE},
arrow:{n:'Arrow',t:'pass',c:COL_ROUTE},
swing:{n:'Swing',t:'pass',c:COL_ROUTE},
// Run
riz:{n:'IZ',t:'run',c:COL_RUN},roz:{n:'OZ',t:'run',c:COL_RUN},rpwr:{n:'Power',t:'run',c:COL_RUN},
rctr:{n:'Counter',t:'run',c:COL_RUN},rdraw:{n:'Draw',t:'run',c:COL_RUN},rswp:{n:'Sweep',t:'run',c:COL_RUN},
// Block — `cap` picks the endpoint symbol: bar (base block), arrow (movement block),
// bar2 (combo/double-team), cup (a rounded pass set, no longer used by a preset), x (cut).
// Pass Pro is a flat bar like the other blocks. Missing cap falls back to bar.
bpass:{n:'Pass Pro',t:'block',c:COL_BLOCK,cap:'bar'},
bdrive:{n:'Drive',t:'block',c:COL_BLOCK,cap:'bar'},
bdown:{n:'Down',t:'block',c:COL_BLOCK,cap:'bar'},
breach:{n:'Reach',t:'block',c:COL_BLOCK,cap:'bar'},
bzone:{n:'Zone',t:'block',c:COL_BLOCK,cap:'bar'},
// Directional variants — point a FIXED screen direction (R=right, L=left) instead of
// auto-mirroring off the center, so the coach picks the side explicitly.
bzoneR:{n:'Zone Rt',t:'block',c:COL_BLOCK,cap:'bar'},
bzoneL:{n:'Zone Lt',t:'block',c:COL_BLOCK,cap:'bar'},
bcombo:{n:'Combo',t:'block',c:COL_BLOCK,cap:'bar2'},
blead:{n:'Lead',t:'block',c:COL_BLOCK,cap:'bar'},
bpull:{n:'Pull',t:'block',c:COL_BLOCK,cap:'arrow'},
btrap:{n:'Trap',t:'block',c:COL_BLOCK,cap:'arrow'},
bkick:{n:'Kickout',t:'block',c:COL_BLOCK,cap:'bar'},
bkickR:{n:'Kick Rt',t:'block',c:COL_BLOCK,cap:'bar'},
bkickL:{n:'Kick Lt',t:'block',c:COL_BLOCK,cap:'bar'},
bfold:{n:'Fold',t:'block',c:COL_BLOCK,cap:'arrow'},
bcut:{n:'Cut',t:'block',c:COL_BLOCK,cap:'x'},
// Motion
motl:{n:'Mot L',t:'motion',c:COL_MOTION},motr:{n:'Mot R',t:'motion',c:COL_MOTION},
jetl:{n:'Jet L',t:'motion',c:COL_MOTION},jetr:{n:'Jet R',t:'motion',c:COL_MOTION},
// Hand-drawn (CHLK-style chain segments) — pass-type so it draws an arrow endpoint
custom:{n:'Custom',t:'pass',c:COL_ROUTE}
};

var RGROUPS={
  'Vertical'    :['go','post','corner','seam','wheel'],
  'Intermediate':['dig','out','comeback','slant','over','hitch'],
  'Quick/Short' :['flat','screen','drag','arrow','swing'],
  'Run'         :['riz','roz','rpwr','rctr','rdraw','rswp'],
  'Block'       :['bdrive','bdown','breach','bzone','bcombo','blead','bpull','btrap','bkick','bfold','bcut','bpass'],
  'Motion'      :['motl','motr','jetl','jetr']
};

// Route paths — multi-point for smooth curves via smoothPath()
function routePath(rk,px,py,playerIsOnRight,dirDown){
  var m = playerIsOnRight ? -1 : 1; // mirror for right-side players
  var Y = YPX; // ~14 pixels per yard vertical
  var X = YPX * 0.7; // horizontal scale
  var P={
    // VERTICAL — deep routes
    go:       [[0,-8*Y],[0,-17*Y]],                                  // Go — straight vertical
    post:     [[0,-10*Y],[6*X*m,-10*Y]],                              // Post — stem, break inside
    corner:   [[0,-10*Y],[-8*X*m,-10*Y]],                             // Corner — stem, break outside
    seam:     [[0,-8*Y],[0,-14*Y]],                                  // Seam — vertical up the hash
    wheel:    [[-2*X*m,0.5*Y],[-1*X*m,-3*Y],[0,-18*Y]], // Wheel — short flat, curve up, long vertical

    // INTERMEDIATE — 8-18 yard routes
    dig:      [[0,-10*Y],[14*X*m,0]],                                 // Dig — stem, 90 break inside
    out:      [[0,-5*Y],[-12*X*m,0]],                                 // Out — 5yd stem, 90 break outside
    comeback: [[0,-16*Y],[-4*X*m,5*Y]],                               // Comeback — stem, break back
    slant:    [[0,-3*Y],[8*X*m,-10*Y]],                               // Slant — short stem, angle inside
    over:     [[0,-10*Y],[2*X*m,-1*Y],[6*X*m,0],[12*X*m,0],[16*X*m,0]], // Over — deep cross, flatten
    hitch:    [[0,-6*Y],[-1*X*m,2*Y]],                                // Hitch — stem, settle back

    // QUICK/SHORT — under 8 yards
    flat:     [[-2*X*m,-0.5*Y],[-5*X*m,-1*Y],[-8*X*m,-2*Y]],       // Flat — release outside
    screen:   [[-1*X*m,1*Y],[-3*X*m,1.5*Y],[-6*X*m,1*Y]],          // Screen — drift behind LOS
    drag:     [[0,-2*Y],[2*X*m,-0.5*Y],[8*X*m,0],[16*X*m,0]],       // Drag — shallow cross
    arrow:    [[-1*X*m,-1*Y],[-3*X*m,-3*Y],[-6*X*m,-5*Y]],          // Arrow — angle out and up
    swing:    [[-2*X*m,1*Y],[-5*X*m,0.5*Y],[-6*X*m,-2*Y],[-5*X*m,-5*Y],[-3*X*m,-7*Y]], // Swing — release flat, arc upfield

    // RUN
    riz:  [[2*X*m,-6*Y]],
    roz:  [[-3*X*m,-1*Y],[-5*X*m,-3*Y],[-4*X*m,-5*Y]],
    rpwr: [[2*X*m,-2*Y],[1*X*m,-4*Y],[0,-5*Y]],
    rctr: [[-2*X*m,-0.5*Y],[0,-2*Y],[3*X*m,-4*Y],[5*X*m,-6*Y]],
    rdraw:[[0,0.5*Y],[0.5*X*m,-2*Y],[1*X*m,-6*Y],[2*X*m,-10*Y]],
    rswp: [[-5*X*m,0],[-8*X*m,-1*Y],[-6*X*m,-4*Y],[-4*X*m,-7*Y]],

    // BLOCK — sign convention: -X*m angles OUTSIDE (away from center), +X*m angles INSIDE
    bpass:  [[0,1.2*Y]],                                             // Pass Pro — set back
    bdrive: [[0,-1.5*Y]],                                           // Drive — straight ahead
    bdown:  [[2*X*m,-0.4*Y],[3.5*X*m,-1*Y]],                        // Down — flat angle inside to next gap
    breach: [[-2*X*m,-0.5*Y],[-3*X*m,-1.5*Y]],                     // Reach — angle outside
    bzone:  [[-1.5*X*m,-0.4*Y],[-2*X*m,-2.2*Y]],                   // Zone — lateral step, climb playside
    bzoneR: [[0,-3.6*Y],[2.8*X,0]],                               // Zone Rt — stem straight up, right-angle hook to the right
    bzoneL: [[0,-3.6*Y],[-2.8*X,0]],                              // Zone Lt — stem up, hook left
    bcombo: [[1*X*m,-1.2*Y],[1.5*X*m,-2.6*Y]],                     // Combo — double-team inside, climb
    blead:  [[0.3*X*m,-1.5*Y],[0.8*X*m,-3.2*Y]],                   // Lead — iso up to LB level
    bpull:  [[-3*X*m,1.5*Y],[-8*X*m,1*Y],[-10*X*m,0],[-10*X*m,-2*Y]], // Pull — deep behind OL, turn up
    btrap:  [[2*X*m,1.2*Y],[5*X*m,0.8*Y],[7.5*X*m,-0.8*Y]],        // Trap — short pull across, kick first man
    bkick:  [[-3*X*m,2*Y],[-4.5*X*m,3.5*Y]],                       // Kickout — step down and out, block-surface bar
    bkickR: [[0,3.4*Y],[2.8*X,0]],                                // Kickout Rt — stem down, right-angle hook to the right
    bkickL: [[0,3.4*Y],[-2.8*X,0]],                               // Kickout Lt — stem down, hook left
    bfold:  [[1.8*X*m,0.8*Y],[3.5*X*m,0],[4*X*m,-1.8*Y]],          // Fold — loop around neighbor, up to LB
    bcut:   [[0.3*X*m,-1*Y]],                                       // Cut — short fire out low

    // MOTION
    motl:[[-45,0]],motr:[[45,0]],
    jetl:[[-55,0]],jetr:[[55,0]]
  };
  // Custom routes stored with offsets
  if(rk.indexOf('cr_')===0){
    var crIdx=parseInt(rk.substring(3));
    if(customRoutes[crIdx]&&customRoutes[crIdx].offsets){
      var offsets=customRoutes[crIdx].offsets;
      var mirFlip=playerIsOnRight!==customRoutes[crIdx].wasRight?-1:1;
      var pts=[{x:px,y:py}];
      var cx2=px,cy2=py;
      var yd2=dirDown?-1:1;
      for(var oi=0;oi<offsets.length;oi++){cx2+=offsets[oi][0]*mirFlip;cy2+=offsets[oi][1]*yd2;pts.push({x:cx2,y:cy2})}
      return pts;
    }
  }
  var segs=P[rk]||[[0,-8*Y]];
  var pts=[{x:px,y:py}];
  var cx=px,cy=py;
  var yd=dirDown?-1:1;
  for(var i=0;i<segs.length;i++){cx+=segs[i][0];cy+=segs[i][1]*yd;pts.push({x:cx,y:cy})}
  return pts;
}

function mirrorPlayers(players){
  var p={};var keys=Object.keys(players);
  for(var i=0;i<keys.length;i++){var k=keys[i];p[k]={x:CX+(CX-players[k].x),y:players[k].y,l:players[k].l,side:players[k].side}}
  return p;
}

var OL_KEYS=['C','LG','RG','LT','RT'];

// ===== STATE =====
var nid=1;
function mkCard(){return{id:nid++,fk:'doubR',dfk:'none',play:'',hash:'M',dd:'',notes:'',mir:false,asgn:{},pn:{},opos:null,dpos:null,lines:[],lpos:{},lsz:{},cl:{},routePts:{},routeCurves:{},textBoxes:[],tags:[],hudlUrl:'',olShade:{},fieldType:'hs',fieldZone:'mid',redLine:false,oStyle:'color',rpFlipped:false}}
function mkPlayCard(){var c=mkCard();c.dfk='43over';c.frontNotes='';c.coverageNotes='';c.pdOpos={};c.pdDpos={};return c}

// Multi-week game system
function mkGame(name){return{name:name||'Week 1',cards:[mkCard()],scoutReports:[],playDesigns:[]}}
var appMode='scout'; // 'scout' or 'playdesign'
var games=[mkGame('Week 1')];
var activeGameIdx=0;
var cards=games[0].cards;
var activeIdx=0;
var selPlayer=null;
var popupCat=null; // active category in floating player popup (label/color/shade/route/block)
// Player-popup presentation: 'dock' (fixed bottom bar, default/chosen), 'popover' (tethered card),
// 'classic' (original radial bubbles). Override via ?ui=classic / ?ui=popover (persisted per-device).
// (popupUI A/B removed — the floating context card is the one player-edit surface)
var selLabel=null;
var selSide='off';
var gameTitle='Week 1';
var dragInfo=null;
var viewPerspective='def'; // 'def' or 'off'
var coachView=false;
// Canvas pinch zoom — a viewBox override on the LIVE svg only. Exports build their own
// SVG string (buildFullSVG) with a fixed viewBox, so zoom never leaks into output.
// null = fit-to-card; {x,y,w,h} when zoomed in. Aspect is always FW:FH.
var fieldVB=null;
// Card whose per-card styles (routeCurves/routeStyle/routeSegStyle/oStyle/olShade) buildPlayers
// should read. buildFullSVG sets this to the card being exported so multi-card print/grid
// exports don't style every card from whichever card happens to be active on screen.
var _bpCardOverride=null;
function bpCard(){return _bpCardOverride||cards[activeIdx];}
var coachFit=false;

function getPlayDesigns(){return games[activeGameIdx].playDesigns||(games[activeGameIdx].playDesigns=[])}

function switchMode(mode){
  // Sync current cards back before switching
  if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
  else{games[activeGameIdx].cards=cards;games[activeGameIdx].name=gameTitle}
  appMode=mode;
  if(mode==='playdesign'){
    var pd=getPlayDesigns();
    if(pd.length===0)pd.push(mkPlayCard());
    cards=pd;
  }else{
    cards=games[activeGameIdx].cards;
  }
  activeIdx=0;selPlayer=null;selLabel=null;selLine=null;selTextBox=null;
  drawMode=false;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;currentLine=null;currentShape=null;currentStraightLine=null;
  undoStack=[];redoStack=[];
  render();
}

function switchGame(idx){
  if(idx<0||idx>=games.length)return;
  // Sync current mode's data before switching
  if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
  else{games[activeGameIdx].cards=cards;games[activeGameIdx].name=gameTitle}
  activeGameIdx=idx;
  gameTitle=games[idx].name;
  if(appMode==='playdesign'){
    var pd=games[idx].playDesigns||(games[idx].playDesigns=[]);
    if(pd.length===0)pd.push(mkPlayCard());
    cards=pd;
  }else{
    cards=games[idx].cards;
  }
  activeIdx=0;selPlayer=null;selLabel=null;selLine=null;selTextBox=null;
  cardSelectMode=false;cardSel=[];
  undoStack=[];redoStack=[];
  render();
}
function addGame(name){
  var g=mkGame(name||'Week '+(games.length+1));
  games.push(g);
  switchGame(games.length-1);
}
function deleteGame(idx){
  if(games.length<=1)return;
  games.splice(idx,1);
  if(activeGameIdx>=games.length)activeGameIdx=games.length-1;
  switchGame(activeGameIdx);
}

// Undo stack
var undoStack=[];
var redoStack=[];
var MAX_UNDO=50;
function pushUndo(preserveRedo){
  // Remember which view (offense or defense at the bottom) each card was last edited in, so sheets
  // and prints of other cards draw them the way they were built.
  try{if(cards[activeIdx])cards[activeIdx].lastView=viewPerspective}catch(e){}
  undoStack.push(JSON.stringify(cards));
  if(undoStack.length>MAX_UNDO)undoStack.shift();
  if(!preserveRedo)redoStack=[];
}
function popUndo(){
  if(undoStack.length===0)return false;
  redoStack.push(JSON.stringify(cards));
  if(redoStack.length>MAX_UNDO)redoStack.shift();
  var snap=JSON.parse(undoStack.pop());
  cards=snap;
  if(activeIdx>=cards.length)activeIdx=cards.length-1;
  selPlayer=null;selLine=null;selTextBox=null;selLabel=null;
  return true;
}
function popRedo(){
  if(redoStack.length===0)return false;
  pushUndo(true);
  var snap=JSON.parse(redoStack.pop());
  cards=snap;
  if(activeIdx>=cards.length)activeIdx=cards.length-1;
  selPlayer=null;selLine=null;selTextBox=null;selLabel=null;
  return true;
}

// Delete whatever is selected. Returns true if something was deleted, false otherwise.
function deleteSelected(){
  var card=cards[activeIdx];if(!card)return false;
  if(selLabel){
    if(selLabel==='fmhash'){selLabel=null;render();return true;}
    pushUndo();
    if(selLabel==='play'){card.play=''}
    else if(selLabel==='dd'){card.dd=''}
    else if(selLabel==='notes'){card.notes=''}
    else if(selLabel.indexOf('pn_')===0){var pnk=selLabel.substring(3);delete card.pn[pnk];delete card.lpos[selLabel];if(card.lsz)delete card.lsz[selLabel]}
    selLabel=null;render();return true;
  }
  var delLines=getCurLines(card);
  if(selLine!==null&&delLines[selLine]!==undefined){
    pushUndo();delLines.splice(selLine,1);selLine=null;render();return true;
  }
  var dsTBs=getCurTB(card);
  if(selTextBox!==null&&dsTBs[selTextBox]!==undefined){
    pushUndo();dsTBs.splice(selTextBox,1);selTextBox=null;render();return true;
  }
  if(typeof multiSel!=='undefined'&&multiSel.length){
    pushUndo();
    var delLineIdx=[],delTbIdx=[];
    for(var msi=0;msi<multiSel.length;msi++){
      var mk=multiSel[msi];var pre=mk.substring(0,2);
      if(pre==='o_'||pre==='d_'){var pk=mk.substring(2);delete card.asgn[pk];if(card.routePts)delete card.routePts[pk];if(card.routeCurves)delete card.routeCurves[pk];}
      else if(mk.charAt(0)==='L')delLineIdx.push(parseInt(mk.substring(2)));
      else if(mk.charAt(0)==='B')delTbIdx.push(parseInt(mk.substring(2)));
    }
    // Splice highest index first so earlier removals don't shift the ones still to delete.
    if(delLineIdx.length){var lnsD=getCurLines(card);delLineIdx.sort(function(a,b){return b-a}).forEach(function(ix){if(lnsD[ix]!==undefined)lnsD.splice(ix,1)});}
    if(delTbIdx.length){var tbsD=getCurTB(card);delTbIdx.sort(function(a,b){return b-a}).forEach(function(ix){if(tbsD[ix]!==undefined)tbsD.splice(ix,1)});}
    multiSel=[];selLine=null;selTextBox=null;render();return true;
  }
  if(selPlayer&&card.asgn[selPlayer]){
    pushUndo();delete card.asgn[selPlayer];if(card.routePts)delete card.routePts[selPlayer];if(card.routeCurves)delete card.routeCurves[selPlayer];render();return true;
  }
  return false;
}

// Drawing state
var drawMode=false;
var eraserMode=false;
var textMode=false;
var readMode=false; // Read numbers tool: tap the field to drop the next numbered QB read circle
var shapeMode=false; // 'circle' or 'rect' or false
var lineMode=false; // straight line click-to-place mode
var selectMode=false; // box-select tool active
var multiSel=[]; // array of player keys (prefixed: 'o_X', 'd_T') currently multi-selected
var marquee=null; // {x1,y1,x2,y2} during drag
// Pointer id currently captured to the field SVG (marquee/draw/route-build/curve). Tracked so we can
// release it BEFORE a render() detaches the SVG — otherwise the capture strands on the detached node
// and iOS routes future touches there, freezing the field while the dock (click-based) still works.
var _svgCapPid=null;
var drawColor='#000000';
var drawWidth=2;
var drawStyle='curved'; // curved, curvedarrow, curvedblock, dot
var drawDashed=false;
var currentLine=null; // {pts:[], color, width, style}
var currentShape=null; // {type, x1, y1, x2, y2, color, width}
var currentStraightLine=null; // {pts:[], color, width, style} for click-to-place straight lines
var DRAW_COLORS=['#cc0000','#0055cc','#000000','#888888','#9333ea','#16a34a','#1A3C2B'];
// Coverage zones: translucent filled shapes drawn under players and routes.
var ZONE_COLORS=['#3b82f6','#ef4444','#eab308','#22c55e','#8b5cf6','#f97316','#6b7280'];
var ZONE_SHAPES=[['zoval','Oval','<ellipse cx="12" cy="12" rx="10" ry="6"/>'],['zcircle','Circle','<circle cx="12" cy="12" r="8"/>'],['zsquare','Square','<rect x="4" y="4" width="16" height="16" rx="1.5"/>'],['ztri','Triangle','<path d="M12 4 21 20H3z"/>']];
var zoneColor='#3b82f6',lastZoneShape='zoval';
function isZoneMode(m){return typeof m==='string'&&m.charAt(0)==='z'}
// Circle/square zones keep equal width and height while dragging.
function zoneBox(t,x1,y1,x2,y2){
  if(t==='zcircle'||t==='zsquare'){var dx=x2-x1,dy=y2-y1,m=Math.max(Math.abs(dx),Math.abs(dy));x2=x1+(dx<0?-m:m);y2=y1+(dy<0?-m:m)}
  return{x1:x1,y1:y1,x2:x2,y2:y2};
}
function zoneSvg(ln,extra){
  var x=Math.min(ln.x1,ln.x2),y=Math.min(ln.y1,ln.y2),w=Math.abs(ln.x2-ln.x1),h=Math.abs(ln.y2-ln.y1);
  var paint=' fill="'+ln.color+'" fill-opacity="0.32" stroke="'+ln.color+'" stroke-opacity="0.6" stroke-width="1.5"'+(extra||'');
  if(ln.shape==='circle')return'<ellipse cx="'+(x+w/2)+'" cy="'+(y+h/2)+'" rx="'+(w/2)+'" ry="'+(h/2)+'"'+paint+'/>';
  if(ln.shape==='tri')return'<path d="M'+(x+w/2)+' '+y+' L'+(x+w)+' '+(y+h)+' L'+x+' '+(y+h)+' Z" stroke-linejoin="round"'+paint+'/>';
  return'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="3"'+paint+'/>';
}
function buildZones(lines){
  var s='';
  for(var li=0;li<lines.length;li++){var ln=lines[li];if(!ln.zone)continue;
    var isSel=(selLine===li)||(typeof multiSel!=='undefined'&&multiSel.indexOf('L_'+li)>=0);
    s+=zoneSvg(ln,' data-linesel="'+li+'" data-line="'+li+'" style="cursor:pointer"'+(isSel?' filter="url(#selGlow)"':''));}
  return s;
}
var DRAW_WIDTHS=[1.5,2.5,4];

// Feature 3: Tags
var TAG_OPTIONS=['Run','Pass','Screen','RPO','Play Action','Boot','Gadget','Special Teams'];
var activeTagFilter=null;

// ===== USER-SCOPED LOCALSTORAGE =====
// Prefix localStorage keys with user ID so each account has its own data
function lsKey(base){
  if(currentUser&&currentUser.id)return currentUser.id+'_'+base;
  return base;
}
// Migrate unscoped data to user-scoped keys on login
function migrateLocalStorage(){
  if(!currentUser||!currentUser.id)return;
  var keys=['scoutPlaybooks','scoutGlossary','scoutBranding','scoutScript','scoutCards2','scoutPresets','scoutQuickTexts'];
  for(var i=0;i<keys.length;i++){
    var oldVal=localStorage.getItem(keys[i]);
    var newKey=currentUser.id+'_'+keys[i];
    if(oldVal&&!localStorage.getItem(newKey)){
      localStorage.setItem(newKey,oldVal);
    }
  }
}
// Reload all user-scoped data after login
function reloadUserData(){
  loadScript();loadBranding();loadPlaybooks();loadQuickTexts();loadGlossary();loadPresets();loadDockRecent();
}

// Feature 5: Practice Script
var practiceScript=[];
var PERIODS=['Indy','Team','7on7','Blitz Period','Red Zone','2-Minute','Special Teams'];
var scriptMode=false;
var scriptDragIdx=null;
function loadScript(){try{var r=localStorage.getItem(lsKey('scoutScript'));if(r)practiceScript=JSON.parse(r)}catch(e){}}
function saveScript(){try{localStorage.setItem(lsKey('scoutScript'),JSON.stringify(practiceScript))}catch(e){}syncSettingsSoon()}
loadScript();

var selTextBox=null; // index of selected text box
var tbNid=1;
var selLine=null; // index of selected drawn line

// ===== TEAM BRANDING =====
var teamBranding={logoUrl:'',teamName:'',primaryColor:'#8b5cf6'};
function loadBranding(){try{var r=localStorage.getItem(lsKey('scoutBranding'));if(r)teamBranding=Object.assign(teamBranding,JSON.parse(r))}catch(e){}}
function saveBranding(){try{localStorage.setItem(lsKey('scoutBranding'),JSON.stringify(teamBranding))}catch(e){}syncSettingsSoon()}
loadBranding();

// ===== PERSISTENT PLAYBOOKS =====
// Stored in localStorage: [{name, path, thumb}]
// path = Supabase Storage path, thumb = data URL of first page
var userPlaybooks=[];
function loadPlaybooks(){try{var r=localStorage.getItem(lsKey('scoutPlaybooks'));if(r)userPlaybooks=JSON.parse(r)}catch(e){}}
function savePlaybooks(){try{localStorage.setItem(lsKey('scoutPlaybooks'),JSON.stringify(userPlaybooks))}catch(e){}syncSettingsSoon()}
loadPlaybooks();

// Quick Text stamps
var DEFAULT_QUICK_TEXTS=['Wall 2','Squat','Pole','1/2','1/4','Curl/Flat','Hook','Seam','Carry','Buzz','Rob','Cut','Peel','Spy','MEG','MOD','Banjo','Trap','Bracket','3 Match','Invert','Push'];
var quickTexts=[];
function loadQuickTexts(){try{var r=localStorage.getItem(lsKey('scoutQuickTexts'));if(r)quickTexts=JSON.parse(r);else quickTexts=DEFAULT_QUICK_TEXTS.slice()}catch(e){quickTexts=DEFAULT_QUICK_TEXTS.slice()}}
function saveQuickTexts(){try{localStorage.setItem(lsKey('scoutQuickTexts'),JSON.stringify(quickTexts))}catch(e){}syncSettingsSoon()}
loadQuickTexts();

var glossaryPdf=null; // {name, path, thumb}
function loadGlossary(){try{var r=localStorage.getItem(lsKey('scoutGlossary'));if(r)glossaryPdf=JSON.parse(r)}catch(e){}}
function saveGlossary(){try{if(glossaryPdf)localStorage.setItem(lsKey('scoutGlossary'),JSON.stringify(glossaryPdf));else localStorage.removeItem(lsKey('scoutGlossary'))}catch(e){}syncSettingsSoon()}
loadGlossary();

// Generate PDF thumbnail using PDF.js
async function pdfThumbnail(file){
  try{
    if(!window.pdfjsLib)return'';
    pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    var buf=await file.arrayBuffer();
    var pdf=await pdfjsLib.getDocument({data:buf}).promise;
    var page=await pdf.getPage(1);
    var vp=page.getViewport({scale:1});
    var scale=Math.min(400/vp.width,520/vp.height);
    var svp=page.getViewport({scale:scale});
    var c=document.createElement('canvas');c.width=svp.width;c.height=svp.height;
    var ctx=c.getContext('2d');
    await page.render({canvasContext:ctx,viewport:svp}).promise;
    return c.toDataURL('image/jpeg',0.7);
  }catch(e){console.warn('PDF thumb failed:',e);return''}
}

// Generate thumbnail from URL (for share viewer)
async function pdfThumbnailFromUrl(url){
  try{
    if(!window.pdfjsLib)return'';
    pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    var pdf=await pdfjsLib.getDocument(url).promise;
    var page=await pdf.getPage(1);
    var vp=page.getViewport({scale:1});
    var scale=Math.min(400/vp.width,520/vp.height);
    var svp=page.getViewport({scale:scale});
    var c=document.createElement('canvas');c.width=svp.width;c.height=svp.height;
    var ctx=c.getContext('2d');
    await page.render({canvasContext:ctx,viewport:svp}).promise;
    return c.toDataURL('image/jpeg',0.7);
  }catch(e){console.warn('PDF thumb from URL failed:',e);return''}
}

// ===== PRESETS (saved to localStorage) =====
// Each preset: {name:string, data:object}
// offPresets: saves current offensive player positions {fk, opos}
// defPresets: saves current defensive player positions {dfk, dpos}
// routePresets: saves route assignments for all players {asgn}
var offPresets=[];
var defPresets=[];
var routePresets=[];
var customRoutes=[];
var savedPlays=[];

function loadPresets(){
  try{
    var raw=localStorage.getItem(lsKey('scoutPresets'));
    if(raw){var d=JSON.parse(raw);offPresets=d.off||[];defPresets=d.def||[];routePresets=d.route||[];customRoutes=d.croutes||[];customSchemes=d.schemes||[];savedPlays=d.savedPlays||[];customConcepts=d.concepts||[];customCoverages=d.coverages||[]}
    // Register custom routes into ROUTES and RGROUPS
    rebuildCustomRoutes();
  }catch(e){}
}
function savePresets(){
  try{localStorage.setItem(lsKey('scoutPresets'),JSON.stringify({off:offPresets,def:defPresets,route:routePresets,croutes:customRoutes,schemes:customSchemes,savedPlays:savedPlays,concepts:customConcepts,coverages:customCoverages}))}catch(e){}
  syncSettingsSoon();
}

// ===== SETTINGS SYNC =====
// Saved formations, fronts, combos, custom routes, saved plays, quick texts, branding, the PDF
// library list, the glossary and the practice script used to live only in this browser. They now
// ride along in the same cloud document as the cards (cards_data.settings), so every device signed
// in to the same account has them. Saving is whole-document, last write wins; refreshFromCloudIfNewer
// keeps an already-open device from writing an older copy over a newer one.
function buildSettings(){
  return {v:1,presets:{off:offPresets,def:defPresets,route:routePresets,croutes:customRoutes,schemes:customSchemes,savedPlays:savedPlays,concepts:customConcepts,coverages:customCoverages},
    branding:teamBranding,playbooks:userPlaybooks,glossary:glossaryPdf||null,quickTexts:quickTexts,script:practiceScript};
}
function syncSettingsSoon(){
  if(!supabase||!currentUser||!cloudLoaded)return;
  settingsDirty=true;
  if(settingsSyncTimer)clearTimeout(settingsSyncTimer);
  settingsSyncTimer=setTimeout(function(){
    settingsSyncTimer=null;
    if(savingToCloud){syncSettingsSoon();return} // a save is mid-flight: go again after it
    saveToCloud();
  },1500);
}
function writeSettingsLocal(){ // the same keys the load*/save* functions use
  try{
    localStorage.setItem(lsKey('scoutPresets'),JSON.stringify({off:offPresets,def:defPresets,route:routePresets,croutes:customRoutes,schemes:customSchemes,savedPlays:savedPlays,concepts:customConcepts,coverages:customCoverages}));
    localStorage.setItem(lsKey('scoutBranding'),JSON.stringify(teamBranding));
    localStorage.setItem(lsKey('scoutPlaybooks'),JSON.stringify(userPlaybooks));
    localStorage.setItem(lsKey('scoutQuickTexts'),JSON.stringify(quickTexts));
    localStorage.setItem(lsKey('scoutScript'),JSON.stringify(practiceScript));
    if(glossaryPdf)localStorage.setItem(lsKey('scoutGlossary'),JSON.stringify(glossaryPdf));else localStorage.removeItem(lsKey('scoutGlossary'));
  }catch(e){}
}
// Applies the account's settings to this device. Returns true when this device holds something the
// cloud copy lacks, so the caller should upload.
// The first time a device syncs, lists are merged (cloud first, then anything only this device has)
// so nothing saved before syncing existed is lost. After that the cloud copy is the truth, which is
// what lets a delete on one device stick on the others.
function applyCloudSettings(st){
  var first=true;try{first=!localStorage.getItem(lsKey('scoutSettingsSynced'))}catch(e){}
  try{localStorage.setItem(lsKey('scoutSettingsSynced'),'1')}catch(e){}
  if(!st||typeof st!=='object')return true; // nothing in the cloud yet: this device's copy goes up
  var upload=false,p=st.presets||{};
  function byName(x){return String((x&&x.name)||'').toLowerCase()}
  function take(cloud,local,keyFn){
    var c=Array.isArray(cloud)?cloud:[];
    if(!first)return c;
    var out=c.slice(),seen={},loc=Array.isArray(local)?local:[];
    for(var i=0;i<out.length;i++)seen[keyFn(out[i])]=1;
    for(var j=0;j<loc.length;j++){var k=keyFn(loc[j]);if(!seen[k]){seen[k]=1;out.push(loc[j]);upload=true}}
    return out;
  }
  offPresets=take(p.off,offPresets,byName);
  defPresets=take(p.def,defPresets,byName);
  routePresets=take(p.route,routePresets,byName);
  customRoutes=take(p.croutes,customRoutes,byName);
  customSchemes=take(p.schemes,customSchemes,byName);
  savedPlays=take(p.savedPlays,savedPlays,byName);
  customConcepts=take(p.concepts,customConcepts,byName);
  customCoverages=take(p.coverages,customCoverages,byName);
  userPlaybooks=take(st.playbooks,userPlaybooks,function(x){return String((x&&(x.path||x.name))||'')});
  // Quick texts start from a built-in list on every device, so merging would bring back ones the
  // coach removed. The cloud list wins whenever there is one.
  if(Array.isArray(st.quickTexts))quickTexts=st.quickTexts;else upload=true;
  var cb=st.branding,cloudHasBrand=!!(cb&&(cb.teamName||cb.logoUrl));
  if(cloudHasBrand||!first)teamBranding=Object.assign({logoUrl:'',teamName:'',primaryColor:'#8b5cf6'},cb||{});
  else if(teamBranding.teamName||teamBranding.logoUrl)upload=true;
  if(st.glossary||!first)glossaryPdf=st.glossary||null;
  else if(glossaryPdf)upload=true;
  if((Array.isArray(st.script)&&st.script.length)||!first)practiceScript=Array.isArray(st.script)?st.script:[];
  else if(practiceScript.length)upload=true;
  rebuildCustomRoutes();
  writeSettingsLocal();
  return upload;
}
// Cards point at a saved formation by its position in the list (card._offPreset / card._defPreset),
// so moving or deleting one has to re-point every card in every game.
function remapPresetRefs(key,map){
  var seen=[];
  function fix(list){
    if(!list)return;
    for(var i=0;i<list.length;i++){var c=list[i];if(!c||seen.indexOf(c)>=0)continue;seen.push(c);if(c[key]!=null)c[key]=map(c[key])}
  }
  fix(cards);
  for(var g=0;g<games.length;g++){fix(games[g].cards);fix(games[g].playDesigns)}
}
function movePreset(kind,from,dir){
  var list=kind==='off'?offPresets:defPresets,to=from+dir;
  if(from<0||to<0||from>=list.length||to>=list.length)return;
  var t=list[from];list[from]=list[to];list[to]=t;
  remapPresetRefs(kind==='off'?'_offPreset':'_defPreset',function(i){return i===from?to:(i===to?from:i)});
  savePresets();autoSave();render();
}
function deletePreset(kind,idx){
  var list=kind==='off'?offPresets:defPresets;
  if(idx<0||idx>=list.length)return;
  list.splice(idx,1);
  remapPresetRefs(kind==='off'?'_offPreset':'_defPreset',function(i){return i===idx?null:(i>idx?i-1:i)});
  savePresets();autoSave();render();
}
function presetMoveBtns(kind,i,n){
  return '<button class="sp-del sp-move" data-movepreset="'+kind+'" data-idx="'+i+'" data-dir="-1" title="Move up" aria-label="Move up"'+(i===0?' disabled':'')+'>&#9650;</button>'+
         '<button class="sp-del sp-move" data-movepreset="'+kind+'" data-idx="'+i+'" data-dir="1" title="Move down" aria-label="Move down"'+(i===n-1?' disabled':'')+'>&#9660;</button>';
}
var radialToolState={menu:null,closeTimer:null,longTimer:null,longTarget:null,suppressClick:false};
var dockRecent={};
function loadDockRecent(){try{var r=localStorage.getItem(lsKey('scoutDockRecent'));dockRecent=r?JSON.parse(r):{}}catch(e){dockRecent={}}}
function saveDockRecent(){try{localStorage.setItem(lsKey('scoutDockRecent'),JSON.stringify(dockRecent))}catch(e){}}
loadDockRecent();
function radialSourceSelector(){
  return 'button.tb:not(.radial-launcher),button.tb-action:not(.radial-launcher),button.color-btn:not(.radial-launcher),button.width-btn:not(.radial-launcher),button.it-btn:not(.radial-launcher),button.it-color:not(.radial-launcher),button.it-width:not(.radial-launcher)';
}
function radialButtonKey(btn){
  return btn.getAttribute('data-dock-action')||btn.id||btn.getAttribute('data-lstyle')||btn.getAttribute('data-dc')||btn.getAttribute('data-dw')||btn.getAttribute('data-istool')||btn.getAttribute('data-islstyle')||btn.getAttribute('data-iscolor')||btn.getAttribute('data-iswidth')||btn.getAttribute('title')||'tool';
}
function rememberDockAction(group,btn){
  var key=group&&group.getAttribute('data-dock-key');
  if(!key||!btn)return;
  dockRecent[key]=radialButtonKey(btn);
  saveDockRecent();
}
function recentDockSource(group,buttons){
  var key=group&&group.getAttribute('data-dock-key');
  var recent=key?dockRecent[key]:null;
  if(!recent)return null;
  for(var i=0;i<buttons.length;i++){
    if(radialButtonKey(buttons[i])===recent)return buttons[i];
  }
  return null;
}
function radialActiveSource(buttons,group){
  var primary=null;
  for(var i=0;i<buttons.length;i++){
    var b=buttons[i];
    if(b.classList.contains('on')||b.classList.contains('act')||b.classList.contains('it-on')||b.classList.contains('text-on')||b.classList.contains('eraser-on'))return b;
    if(!primary&&b.classList.contains('dock-primary-action'))primary=b;
  }
  if(primary)return primary;
  var recent=recentDockSource(group,buttons);
  if(recent)return recent;
  return buttons[0];
}
function syncRadialLauncher(group,buttons){
  var launcher=group.querySelector('.radial-launcher');
  var active=radialActiveSource(buttons,group);
  if(!launcher){
    launcher=document.createElement('button');
    launcher.type='button';
    group.insertBefore(launcher,group.firstChild);
  }
  var isIpad=!!group.closest('.ipad-top');
  var isActive=active&&(active.classList.contains('on')||active.classList.contains('act')||active.classList.contains('it-on')||active.classList.contains('text-on')||active.classList.contains('eraser-on'));
  launcher.className=(isIpad?'it-btn':'tb')+' radial-launcher'+(isIpad&&isActive?' it-on':'')+(!isIpad&&isActive?' on':'')+(!isIpad&&active&&active.classList.contains('dock-primary-action')?' dock-primary-action':'');
  launcher.innerHTML=radialButtonMarkup(active);
  launcher.setAttribute('title','Choose '+radialButtonLabel(active));
  launcher.setAttribute('aria-label','Choose '+radialButtonLabel(active));
  if(launcher.getAttribute('data-radial-ready')!=='1'){
    launcher.setAttribute('data-radial-ready','1');
    launcher.addEventListener('mouseenter',function(){
      if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
      showRadialTools(this,'hover');
    });
    launcher.addEventListener('mouseover',function(e){
      if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
      if(e.relatedTarget&&this.contains(e.relatedTarget))return;
      showRadialTools(this,'hover');
    });
    launcher.addEventListener('mouseleave',function(){
      if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
      scheduleRadialClose();
    });
    launcher.addEventListener('mouseout',function(e){
      if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
      if(e.relatedTarget&&this.contains(e.relatedTarget))return;
      scheduleRadialClose();
    });
    launcher.addEventListener('pointerdown',function(e){
      if(e.pointerType==='mouse')return;
      clearTimeout(radialToolState.longTimer);
      radialToolState.longTarget=this;
      radialToolState.longTimer=setTimeout(function(){
        radialToolState.suppressClick=true;
        showRadialTools(radialToolState.longTarget,'hold');
      },320);
    });
    launcher.addEventListener('pointerup',function(){
      clearTimeout(radialToolState.longTimer);
      radialToolState.longTarget=null;
    });
    launcher.addEventListener('pointercancel',function(){
      clearTimeout(radialToolState.longTimer);
      radialToolState.longTarget=null;
      radialToolState.suppressClick=false;
    });
    launcher.addEventListener('click',function(e){
      e.preventDefault();
      e.stopPropagation();
      showRadialTools(this,'select');
      radialToolState.suppressClick=false;
    });
  }
}
function setupRadialToolMenus(){
  var groups=document.querySelectorAll('.draw-bar .tb-group, .ipad-top .it-group');
  for(var gi=0;gi<groups.length;gi++){
    var group=groups[gi];
    if(group.getAttribute('data-no-radial')==='1')continue;
    var buttons=group.querySelectorAll(radialSourceSelector());
    if(buttons.length<2)continue;
    group.classList.add('radial-compact');
    syncRadialLauncher(group,Array.prototype.slice.call(buttons));
    for(var bi=0;bi<buttons.length;bi++){
      var btn=buttons[bi];
      if(btn.getAttribute('data-radial-ready')==='1')continue;
      btn.setAttribute('data-radial-ready','1');
      btn.addEventListener('mouseenter',function(e){
        if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
        showRadialTools(this,'hover');
      });
      btn.addEventListener('mouseover',function(e){
        if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
        if(e.relatedTarget&&this.contains(e.relatedTarget))return;
        showRadialTools(this,'hover');
      });
      btn.addEventListener('mouseleave',function(){
        if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
        scheduleRadialClose();
      });
      btn.addEventListener('mouseout',function(e){
        if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
        if(e.relatedTarget&&this.contains(e.relatedTarget))return;
        scheduleRadialClose();
      });
      btn.addEventListener('pointerdown',function(e){
        if(e.pointerType==='mouse')return;
        clearTimeout(radialToolState.longTimer);
        radialToolState.longTarget=this;
        radialToolState.longTimer=setTimeout(function(){
          radialToolState.suppressClick=true;
          showRadialTools(radialToolState.longTarget,'hold');
        },420);
      });
      btn.addEventListener('pointerup',function(e){
        clearTimeout(radialToolState.longTimer);
        radialToolState.longTarget=null;
        if(radialToolState.suppressClick){
          if(e&&e.preventDefault)e.preventDefault();
          if(e&&e.stopImmediatePropagation)e.stopImmediatePropagation();
        }
        setTimeout(function(){radialToolState.suppressClick=false},0);
      });
      btn.addEventListener('pointercancel',function(){
        clearTimeout(radialToolState.longTimer);
        radialToolState.longTarget=null;
        radialToolState.suppressClick=false;
      });
      btn.addEventListener('click',function(e){
        if(radialToolState.suppressClick){
          e.preventDefault();
          e.stopPropagation();
          radialToolState.suppressClick=false;
        }
      },true);
    }
  }
}
function scheduleRadialClose(){
  clearTimeout(radialToolState.closeTimer);
  radialToolState.closeTimer=setTimeout(function(){hideRadialTools()},180);
}
function hideRadialTools(){
  clearTimeout(radialToolState.closeTimer);
  if(radialToolState.menu){
    radialToolState.menu.remove();
    radialToolState.menu=null;
  }
}
function radialButtonLabel(btn){
  var color=btn.getAttribute('data-dc')||btn.getAttribute('data-iscolor');
  if(color)return 'Color '+color;
  var width=btn.getAttribute('data-dw')||btn.getAttribute('data-iswidth');
  if(width)return 'Width '+width;
  return btn.getAttribute('title')||btn.getAttribute('aria-label')||btn.textContent.trim()||'Tool';
}
function radialButtonMarkup(btn){
  var color=btn.getAttribute('data-dc')||btn.getAttribute('data-iscolor');
  if(color)return '<span class="radial-dot" style="background:'+esc(color)+'"></span>';
  var width=btn.getAttribute('data-dw')||btn.getAttribute('data-iswidth');
  if(width){
    var size=Math.max(5,Math.min(18,parseFloat(width)*3));
    return '<span class="radial-width" style="width:'+size+'px;height:'+size+'px"></span>';
  }
  var svg=btn.querySelector('svg');
  if(svg)return svg.outerHTML;
  return '<span style="font-family:\'JetBrains Mono\',monospace;font-size:9px;font-weight:700">'+esc((btn.textContent.trim()||'?').substring(0,3))+'</span>';
}
function showRadialTools(anchor,mode){
  if(!anchor||!anchor.parentElement)return;
  var group=anchor.parentElement;
  var buttons=Array.prototype.slice.call(group.querySelectorAll(radialSourceSelector()));
  if(buttons.length<2)return;
  hideRadialTools();
  var rect=anchor.getBoundingClientRect();
  var menu=document.createElement('div');
  menu.className='dock-menu open';
  menu.style.left=(rect.left+rect.width/2)+'px';
  menu.style.top=(rect.top-10)+'px';
  menu.addEventListener('mouseenter',function(){clearTimeout(radialToolState.closeTimer)});
  menu.addEventListener('mouseleave',function(){if(mode==='hover')scheduleRadialClose()});
  for(var i=0;i<buttons.length;i++){
    var source=buttons[i];
    if(source.getAttribute('data-dock-break')==='before'){
      var sep=document.createElement('div');
      sep.className='dock-menu-sep';
      menu.appendChild(sep);
    }
    var opt=document.createElement('button');
    opt.type='button';
    opt.className='dock-menu-option'+((source.classList.contains('on')||source.classList.contains('act')||source.classList.contains('it-on')||source.classList.contains('text-on')||source.classList.contains('eraser-on'))?' active':'')+(source.classList.contains('dock-primary-action')?' primary':'');
    opt.setAttribute('title',radialButtonLabel(source));
    // icon + visible text — icon-only menu options weren't self-explanatory. Only buttons with a
    // human title get a label (color swatches / width dots stay as-is, they read visually).
    var optTitle=source.getAttribute('title')||'';
    opt.innerHTML=radialButtonMarkup(source)+(optTitle?'<span class="dock-menu-lbl">'+esc(optTitle)+'</span>':'');
    if(optTitle)opt.className+=' has-lbl';
    opt.addEventListener('click',(function(btn){return function(e){
      e.preventDefault();
      e.stopPropagation();
      rememberDockAction(group,btn);
      syncRadialLauncher(group,buttons);
      hideRadialTools();
      btn.click();
    }})(source));
    menu.appendChild(opt);
  }
  if(mode!=='hover'){
    var close=document.createElement('button');
    close.type='button';
    close.className='dock-menu-close';
    close.innerHTML='&times;';
    close.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();hideRadialTools()});
    menu.appendChild(close);
  }
  document.body.appendChild(menu);
  var mr=menu.getBoundingClientRect();
  var center=parseFloat(menu.style.left);
  if(mr.left<8)center+=8-mr.left;
  if(mr.right>window.innerWidth-8)center-=mr.right-(window.innerWidth-8);
  menu.style.left=center+'px';
  radialToolState.menu=menu;
}
// ===== HELP SEARCH =====
// Answers for the search box at the top of Help. q = the question, k = extra words coaches might
// type, a = the answer (HTML). Keep these in step with the UI, like the Help text itself.
var JB_HELP_QA=[
  {q:'How do I export a video with a play card?',k:'teaching card film clip movie mp4 hudl make create video social twitter instagram reel',a:'<ol><li>Open the card, then <b>Create &rarr; Teaching card</b>.</li><li>Tap <b>Choose film clip / photo</b> and pick the clip (MP4 or MOV, like an iPhone or Hudl clip).</li><li>Pick a format: <b>9:16</b> (phone / stories), <b>16:9</b> (TV, Twitter) or <b>1:1</b> (square).</li><li>Set the title bar, caption, branding, play/film size and zoom.</li><li>Tap <b>Create Video</b>. It builds the whole clip, then shares or downloads the .mp4.</li></ol>'},
  {q:'How do I make the video longer or shorter?',k:'length time seconds minute clip trim long short duration',a:'The video is always as long as the clip you pick. There is no time limit. To make it shorter, trim the clip first (on an iPhone: open it in Photos, tap Edit and drag the ends), then pick the trimmed clip.'},
  {q:'How do I show more of the play or more of the film in a teaching card?',k:'size split half bigger smaller video play card film layout',a:'In the Teaching Card, drag the <b>Play / film size</b> slider. Left gives the film more room, right gives the play more. It works in every format. <b>Reset</b> puts it back to 50 / 50.'},
  {q:'How do I zoom in on the play or the film?',k:'zoom in out bigger crop move pan pinch teaching card video',a:'In the Teaching Card, use the <b>Zoom</b> sliders for Play and Film (50% to 300%). Drag on the preview to move whichever one you are on, and scroll or pinch on it to zoom. The export uses exactly what you see.'},
  {q:'How do I change the title on a teaching card?',k:'title bar name text heading play call down distance rename teaching card',a:'In the Teaching Card, type in the <b>Title bar</b> boxes: the play call on the left, down &amp; distance on the right. They start from the card and your changes are saved with it.'},
  {q:'How do I save a teaching card as a picture?',k:'png image photo jpg graphic share send teaching card',a:'In the Teaching Card, tap <b>Save PNG</b> to download it, or <b>Share</b> to send it with your phone or iPad share sheet.'},
  {q:'How do I draw a curved line?',k:'curve curved bend bent arc round line pen route',a:'<b>Pen:</b> pick the Pen, then drag in the shape you want. The line follows your finger and smooths into a curve.<br><b>Route:</b> drag the small grey handle in the middle of a leg to bend it.<br><b>Route editor:</b> drag the &#9670; in the middle of a leg. Tap the leg, then <b>Straighten</b>, to undo it.'},
  {q:'How do I draw a straight line?',k:'straight line pen shift ruler snap',a:'With the Pen, hold <kbd>Shift</kbd> while you draw for a straight line. For routes, tap a receiver, open <b>Routes</b> and turn on <b>Snap to yards</b> for clean straight, flat or 45&deg; breaks.'},
  {q:'How do I draw a route?',k:'route receiver pattern path player line run',a:'Tap a player, then drag from the green dot and let go to set the first leg. The dot moves to the end of the route, so drag again for the next leg. Drag any point to move it, or double-tap a point to remove it.'},
  {q:'How do I make a line dashed?',k:'dash dashed dotted line style route leg',a:'<b>Pen:</b> turn on <b>Dashed</b> in the strip under the toolbar before you draw.<br><b>Route:</b> tap the player, open <b>Line</b>, and set the style for the whole route or one leg.<br><b>Route editor:</b> tap a leg and pick Dashed, or use <b>Start of route</b> to dash just the first part.'},
  {q:'How do I draw a motion line?',k:'motion squiggle zigzag jet orbit shift line',a:'Pick the Pen and choose <b>Motion</b> in the style strip. It draws a squiggle that turns into a solid line. In the route editor, the Line row has a squiggle style too.'},
  {q:'How do I delete a line or drawing?',k:'delete remove erase eraser clear line drawing route',a:'Pick the <b>Eraser</b> and tap the line. Or use <b>Select</b>, box the items and press <b>Delete Selected</b> (or the Delete key). <b>Clear All</b> wipes every drawing, route and text box on the card.'},
  {q:'How do I undo?',k:'undo redo mistake back',a:'Tap the arrows at the top left of the field, or press <kbd>Ctrl/Cmd + Z</kbd> (redo: <kbd>Ctrl/Cmd + Shift + Z</kbd>).'},
  {q:'How do I add QB read numbers (progression)?',k:'read reads progression number numbers 1 2 3 circle qb quarterback order first second third',a:'Tap the <b>circled 1</b> in the toolbar over the field, then tap where each read goes: the first tap drops 1, then 2, then 3. Drag them to move them, double-tap one to change its number, and select one for size and color.'},
  {q:'How do I mark the option read man with a triangle or square?',k:'option read key triangle square circle give keep pitch dive read defender mark',a:'Tap the defender, open <b>Read</b> in his menu and pick <b>Triangle</b>, <b>Square</b> or <b>Circle</b>. It draws around him in red. Tap it again, or &#x2715;, to remove it.'},
  {q:'How do I add text to the field?',k:'text label words note write type',a:'Pick the <b>Text</b> tool and tap the field to place a text box. Double-tap it to edit. Select it to change the size and color, or duplicate it. Click an empty part of the field to deselect it.'},
  {q:'How do I draw a coverage zone?',k:'zone coverage drop area shade oval circle',a:'Pick the <b>Zone</b> tool: oval, circle, square or triangle, in the color you pick. Drag the corner handles to resize it. Tap it for color, duplicate and delete.'},
  {q:'How do I change a player’s number, label or color?',k:'player label number jersey color colour name position shade',a:'Tap the player to open his menu. <b>Label</b> sets a number or short label, <b>Color</b> changes the marker color, and <b>Shade</b> shades a lineman left, right or full.'},
  {q:'How do I make the players circles instead of ovals?',k:'circle circles oval ovals round shape marker player look',a:'In the left panel under <b>View</b>, tap <b>Circle</b> (next to Oval). It changes the offense on that card, and new cards you add start with your last pick. The center stays a square, and Oval switches it back.'},
  {q:'How do I add or remove players?',k:'add remove delete extra player players 12 men 10 fewer more 3 three take off bring back',a:'<b>Add:</b> in the left panel, tap <b>+ Add player</b> under Offense or Defense, then drag him where he goes and give him a label.<br><b>Remove:</b> tap the player &rarr; <b>Remove</b> (the trash can at the end of his menu).<br><b>Bring back:</b> removed players are listed under Offense or Defense; tap <b>Bring back</b>. Undo works too.'},
  {q:'How do I move players?',k:'move drag player position reset align',a:'Drag any player. Positions save per card. <b>Reset</b> in the left panel puts everyone back where the formation starts them.'},
  {q:'How do I flip a play?',k:'flip mirror reverse other side left right trips lt rt',a:'<b>Flip</b> in the left panel mirrors the card and switches the formation to match (Trips Rt becomes Trips Lt). To keep the original too, use <b>Flip</b> in the library, which copies the card and mirrors the copy.'},
  {q:'How do I switch between the offense and defense view?',k:'view offense defense bottom top side perspective',a:'In the left panel, under <b>View</b>, pick <b>Offense</b> (offense on the bottom) or <b>Defense</b> (defense on the bottom). Drawings are kept separately for each view.'},
  {q:'How do I save my own formation or front?',k:'save formation front custom my own personnel alignment',a:'Move the players where you want them, type a name under the Offense or Defense list, and tap <b>Save</b>. It shows with a dashed outline under the built-in list.'},
  {q:'How do I save a route to reuse it?',k:'save route reuse library my routes custom route editor',a:'Open <b>Build &rarr; Route editor</b> (or a receiver &rarr; <b>Routes</b> &rarr; <b>+ New route</b>), draw it on the yard grid, name it and Save. It then shows on every receiver&rsquo;s Routes tab, and one tap puts it on a player, flipped to his side.'},
  {q:'How do I draw blocking for the offensive line?',k:'block blocking scheme line ol linemen o-line power counter zone pull down reach pass pro protection combo double team climb branch second level',a:'<ol><li>Open <b>Build &rarr; Blocking schemes</b>, or tap a lineman &rarr; <b>Scheme</b> &rarr; <b>Open scheme builder</b>.</li><li>Pick the play side, then start from a starter (Inside zone, Outside zone, Power, Counter, Pass pro, Drive) or quick blocks for the linemen you pick.</li><li>Tap linemen to pick them (several at once to edit them together), tap the grid to add steps, and drag points to adjust.</li><li>For a second block off the first (a double team that climbs), tap a point &rarr; <b>+ Branch from here</b> and tap the grid. <b>Combo</b> does it in one tap.</li><li>Name it and <b>Save scheme</b>, or <b>Put on this card</b>.</li></ol>Saved schemes show on every lineman&rsquo;s <b>Scheme</b> tab: tap one to put it on the whole line, or &#x21C4; for the other side.'},
  {q:'How do I add an option or choice route?',k:'option choice branch read sight adjust route',a:'In the route editor, tap a break point (or the player) and <b>+ Option from here</b>. On the field, start a Pen line on a route and it branches off it.'},
  {q:'How do I delete or rename a saved route?',k:'delete rename manage saved route remove',a:'Open the route editor and tap <b>Manage</b> under My routes. Check routes to delete several, use the arrows to reorder, or duplicate one. To rename, open it, change the name and save.'},
  {q:'How do I print my cards or save them as a PDF?',k:'print pdf paper binder scout cards download',a:'<b>Export &rarr; Print / PDF</b> opens a print view with one card per page. Choose <b>Save as PDF</b> in the print window to get a file. To print only some cards, use <b>Select</b> in the library, pick them, then <b>Print</b>.'},
  {q:'How do I save a card as an image?',k:'png image picture photo screenshot export card',a:'<b>Export &rarr; PNG</b> saves the card you are on. For several, use <b>Select</b> in the library, pick the cards, then <b>Share</b>.'},
  {q:'How do I make a color-coded call sheet?',k:'call sheet color bands sections coded left right hash lt rt situation openers third down red zone ohio state style personnel',a:'<b>Create &rarr; Call sheet</b>, then the <b>Color bands</b> layout. Each section has a name, a color and two lists that print side by side (left and right hash, or the Lt and Rt version of a call). Type one call per line. Start a call with its personnel number (11, 12) to get it in a tab. Sections run down two columns and on to more pages as they fill.'},
  {q:'How do I put files in a folder?',k:'folder folders group organize season year files library select move',a:'In the <b>Library</b>, tap <b>Select</b> next to Files, tick the files, then <b>Move to folder</b> and name it (2026 Scout Cards). Tap the folder to open or close it. <b>Take out of folder</b> puts a file back in the main list.'},
  {q:'Can I open a Playbook call back in the card editor?',k:'playbook open in editor edit card adjust change call picture source',a:'Yes, for calls you added from Juice Box. Open the call in the <b>Playbook</b> and tap <b>Open in editor</b> under its picture. It takes you to the card it was made from. Change the card, then use <b>+ Add to Playbook</b> again to replace the picture. Pictures from an uploaded PDF or photo have no card behind them.'},
  {q:'How do I put two plays on one page?',k:'play sheet two 2 plays stacked full page top bottom versus 2x2 3x1 large',a:'<b>Create &rarr; Play sheet</b>, choose the <b>2 plays &middot; full page</b> layout and pick two cards. Each play prints large under its own title bar, one over the other.'},
  {q:'What play sheet layouts are there?',k:'play sheet layouts styles notes assignments four formations package two plays concept table technique coaching point route notes protection quarterback',a:'Seven, under <b>Create &rarr; Play sheet &rarr; Layout</b>: Notes boxes; Assignments with 4 or 2 plays and a rules table (turn on <b>Three text columns</b> for rules, technique and coaching point); 4 formations on a full page; Package with 6 plays; 2 plays on a full page; and Concept, with one play, a facts table, a route notes table and two boxes for protection and quarterback notes.'},
  {q:'Can I change the color or size of a title or table cell on a play sheet?',k:'color colour size bold italic underline title caption tag label table cell heading style format play sheet',a:'Yes. Every text field on a play sheet takes the same styling. Click into the field in the form, or tap the text on the preview, highlight the words and use the toolbar: <b>B</b>, <i>I</i>, <u>U</u>, the colour dots, and <b>A&minus;</b> / <b>A+</b> for size.'},
  {q:'Can I bold words on a play sheet?',k:'bold words text emphasis play sheet notes coaching points stars red highlight',a:'Yes. In the sheet\'s text boxes, highlight the words and tap <b>B</b> (or press Cmd+B) for bold, or <b>Red</b> for red. <b>Plain</b> takes the styling off. The box shows the styling as you type and the preview updates beside it.'},
  {q:'How do I put a package of plays on one page?',k:'play sheet package six 6 plays sub package coaching points install landscape grid numbered',a:'<b>Create &rarr; Play sheet</b>, choose the <b>Package &middot; 6 plays</b> layout and pick up to six cards. Coaching points go in two columns across the top, the plays sit in a numbered grid underneath, and the page prints landscape.'},
  {q:'How do I show one call against four formations?',k:'play sheet four formations 4 plays quadrant landscape doubles trips bunch check adjustments',a:'Draw the call on four cards, one per formation. Then <b>Create &rarr; Play sheet</b>, choose the <b>4 formations &middot; full page</b> layout and pick the four cards. Each corner is labeled with its formation, the title runs across the top, and the page prints landscape.'},
  {q:'How do I make a play sheet?',k:'play sheet playbook page notes boxes fronts coverage pdf',a:'<b>Create &rarr; Play sheet</b>. Pick the Defense, Offense pass or Offense run template, fill in the two note boxes, choose the branding, then download a PDF or PNG (or every card in the file as one PDF).'},
  {q:'How do I make a play sheet with assignments by position?',k:'play sheet assignment assignments rules position table pst psg c bsg bst rows multiple plays 4 grid even odd install',a:'<b>Create &rarr; Play sheet</b>, then pick a <b>Layout</b>: <b>Assignments &middot; 4 plays</b> (a 2&times;2 grid with a caption under each) or <b>Assignments &middot; 2 plays</b> (stacked, with a tag like Even / Odd and a notes box). Pick the plays (the arrows reorder them), give each a corner tag and a caption (turn the caption bar on or off), start the rows from Run, Pass or Defense (or type your own positions), and fill in the rules. Drag a play in the preview to move it anywhere in its box. <b>+ Add row</b> and &#x2715; change the rows.'},
  {q:'How do I zoom in on a play on the play sheet?',k:'play sheet zoom bigger crop move drag play picture caption edit text column title',a:'In <b>Create &rarr; Play sheet</b>, use the <b>Zoom</b> slider for the play (each play has its own on the assignment layouts), then drag the play in the preview to move it. Scroll or pinch on it to zoom too. Tap any words on the preview (title, captions, tags, column titles, rules) to jump to the box that edits them.'},
  {q:'How do I build a packet of every 3rd & long (or any group of cards)?',k:'packet cutup cutups filter every 3rd long sorted by front group title page bundle collection find all print set',a:'<b>Create &rarr; Scout packet</b>. Pick This file or All files, tap filters (down, distance, formation, front, field zone, tags) or type words, and choose <b>Group by</b> (front, formation, D&amp;D&hellip;). Each group gets a title page. Then <b>Print / PDF</b>, fill an <b>Install sheet</b>, or <b>Copy to a new file</b> in that order. Cards are found by their D&amp;D, formation, front and tags, so fill those in.'},
  {q:'How do I make an install sheet?',k:'install sheet multiple plays page grid 4 6 8 print',a:'<b>Create &rarr; Install sheet</b>. Pick 2, 4, 6, 8, 10 or 12 boxes, tap plays to fill the boxes (or tap a box first), choose the branding, then <b>Print / PDF</b>. Each install is saved by its title with the file. Use <b>+ New install</b> for a different day, and the <b>Install</b> list to go back to one.'},
  {q:'How do I add my team logo and colors?',k:'logo branding brand team color colour name school',a:'<b>Account &rarr; Team branding</b>: team name, logo (upload the file) and team color. Then pick <b>Team brand</b> in the Play sheet, Install sheet or Teaching Card. Or pick <b>Custom</b> there to upload a different logo and color just for that.'},
  {q:'How do I share my playbook with my staff?',k:'share staff coaches link view only playbook send',a:'Open <b>Playbook</b> and tap <b>Share</b>. It makes a view-only link: your staff need no account and can&rsquo;t change anything. You can turn the link off any time.'},
  {q:'How do I send cards to my players?',k:'send share players text group chat images',a:'In the library, tap <b>Select</b>, pick the cards, then <b>Share</b>. They go out as images through your share sheet.'},
  {q:'How do I import my playbook?',k:'import csv pdf upload playbook calls slides existing',a:'Open <b>Playbook &rarr; Import</b>. Upload your call list as a CSV (a blank template is in the Import window), then your playbook PDF. Each call with a slide number gets that page as its picture.'},
  {q:'How do I find a call in my playbook?',k:'find call playbook search pressure front coverage concept',a:'Open <b>Playbook</b>. Defense: pick a pressure type, then a front, then a coverage. Offense: play type, formation, then concept. Or search by name.'},
  {q:'How do I search my plays?',k:'search find play card library filter',a:'Use the search box at the top of the library (press <kbd>/</kbd> to jump to it). It searches every file: play names, notes, D&amp;D, tags, routes, formation, front and text on the card.'},
  {q:'How do I copy or move a card to another file?',k:'copy move duplicate card file week',a:'<b>Dup</b> copies the card you are on. To move or copy several to another file, tap <b>Select</b> in the library, pick them, then <b>Copy</b> or <b>Move</b>.'},
  {q:'How do I show a card full screen?',k:'coach view full screen present tv projector meeting film session',a:'Tap <b>Coach View</b> in the toolbar over the field. Use the arrows to step through cards. Escape or the exit button leaves it.'},
  {q:'How do I turn on dark mode?',k:'dark mode night theme black field',a:'Tap <b>Dark</b> in the top bar. Prints and exports stay white.'},
  {q:'How do I add a grid or line to gain?',k:'grid yard lines line to gain first down field hash',a:'In the left panel under <b>Field</b>: <b>Grid</b> adds a light 1-yard grid (it prints too) and <b>Line to Gain</b> adds the first-down line.'},
  {q:'How do I use it on my iPad like an app?',k:'ipad iphone home screen app install add',a:'Open juiceboxfootball.cc in Safari, tap the Share button, then <b>Add to Home Screen</b>. It opens full-screen like an app.'},
  {q:'Does my work save? Can I use it on other devices?',k:'save sync account devices lost backup sign in',a:'Everything saves on its own as you work. Signed in, it also syncs to your account, so it&rsquo;s there on your other devices.'},
  {q:'How do I contact support?',k:'help support contact email bug problem broken',a:'<button class="jb-suplink" data-support="Help">Send a message</button> and it comes straight to the coach who built Juice Box. He writes back by email. You can also email <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a>.'}
  ,{q:'How do I save a concept (a whole play) to reuse it?',k:'concept concepts combo route combination save reuse dagger smash mesh flood whole play all routes my concepts',a:'Draw the routes (and the line&rsquo;s blocks) on a card. In the left panel under <b>My concepts</b>, type a name and tap <b>Save</b>. On any other card, tap it and every route lands by position (#1, #2, #3 to the strength, the weak side, the back and the line), flipped for the side it is on.'}
  ,{q:'How do I save a coverage to reuse it?',k:'coverage coverages cover 3 quarters tampa zone drops save reuse my coverages rules',a:'Draw the zones with the <b>Zone</b> tool and a drop line from each defender with the <b>Pen</b>. In the left panel under <b>My coverages</b>, type a name and tap <b>Save</b>. Tap it on any card to draw it. <b>Clear coverage</b> removes it. Rules typed on that card&rsquo;s play sheet come along.'}
  ,{q:'Where are the built-in routes?',k:'preset presets built-in route tree go post dig slant library default routes missing empty',a:'There are none: every route is one you build. Tap a receiver &rarr; <b>Routes</b> &rarr; <b>+ New route</b>, draw it on the yard grid, name it and Save. After that it is one tap on any receiver.'}
  ,{q:'How do I make a call sheet?',k:'call sheet game day sideline situations down distance red zone third down openers offense defense wristband',a:'<b>Create &rarr; Call sheet</b>. Pick <b>Offense</b> or <b>Defense</b> at the top, then type one call per line in each box (you can rename the boxes). <b>Fill</b> pulls calls from your cards and Playbook. Download a PDF or PNG. Each side is saved with the file.'}
  ,{q:'Can I build a call sheet by personnel?',k:'call sheet personnel 10 11 12 21 empty grouping down distance run pass percent tendency red zone bands short yardage goal line two minute',a:'<b>Create &rarr; Call sheet</b> &rarr; <b>By personnel</b>. Personnel groups run down the page and down and distance runs across, so each cell is what you call against that group in that situation. Type a run percent in a cell and the sheet prints the run and pass split above the calls. Page 2 has a red zone block by field band, a notes box, and short yardage, goal line and 2-minute. It prints as two landscape pages.'}
  ,{q:'How do I make a two-page defensive game plan call sheet?',k:'game plan call sheet two pages color coded coverage third down favorites by front twist empty notes tendencies defensive',a:'<b>Create &rarr; Call sheet</b> &rarr; <b>Defense</b> &rarr; <b>Game plan (2 pages)</b>. Type one call per line in each box. Colors come from the words in the call (the word list is at the bottom of the editor); end a line with a tag like <b>[c3]</b> or <b>[man]</b> to set it yourself. Start a line with <b>*</b> for a red box and <b>##</b> for a group title. In Notes, type tendencies as <b>Label | note</b>.'}
  ,{q:'How do I export to PowerPoint and edit the play there?',k:'powerpoint pptx ppt keynote slides editable shapes export deck google slides',a:'<b>Export &rarr; Editable PowerPoint</b>, then <b>This card</b> or <b>All cards in this file</b>. Each card is a slide where every player, route, block and label is a real shape. In PowerPoint, drag a player to move him, or right-click a route and choose <b>Edit Points</b> to bend it. Changes there do not come back into Juice Box.'}
  ,{q:'How do I add the card I am on to my Playbook?',k:'add card playbook save play picture arrow',a:'Tap the small arrow next to <b>Playbook</b> in the top bar, then <b>Add this card to Playbook</b>. The formation, concept and play type are filled in from the card; check them and save.'}
  ,{q:'How do I print a play sheet for one position group or for players?',k:'position group print for players copy hide coach notes linebackers secondary line receivers handout',a:'In <b>Create &rarr; Play sheet</b>, pick an Assignments layout. <b>Print for</b> prints only one group&rsquo;s rows (line, receivers, backs, D-line, linebackers or secondary). <b>Player copy</b> leaves the Notes column out (or the side box, on the 2-play layout) in the preview, the PDF and the PNG.'}
  ,{q:'Where did the Tools menu go?',k:'tools menu missing gone where find branding snap packet builder',a:'It is now three menus in the top bar. <b>Build</b>: Route editor, Blocking schemes. <b>Create</b>: Call sheet, Play sheet, Install sheet, Scout packet, Teaching card. <b>Export</b>: Print / PDF, PNG, Editable PowerPoint. Branding is under <b>Account</b>, Snap to yards is in a receiver&rsquo;s <b>Routes</b> tab, and the arrow next to <b>Playbook</b> adds the card you are on.'}
  ,{q:'My logo does not show up on a sheet. Why?',k:'logo missing invisible white disappear not showing install sheet header color bar',a:'Sheets have a solid bar in your team color, and a logo close to that color used to disappear on it. Logos that blend in now get a small white or dark backing automatically. This only works for an <b>uploaded</b> logo, so if yours is a pasted link, upload the file in <b>Account &rarr; Edit team branding</b>.'}
  ,{q:'What is the difference between adding a coach and sharing a link?',k:'staff seat coach add invite share link difference see my cards login account',a:'A coach you add under <b>Account &rarr; Your staff</b> gets his own login with his own cards and playbook. A share link lets anyone <i>see</i> yours without an account and without changing it. To show staff your playbook, use <b>Playbook &rarr; Share</b>.'}
];
var JB_HELP_SYN=[['curve','curved','curves','curvy','bend','bent','bending','arc','round'],['video','videos','film','clip','clips','movie','mp4','hudl','reel'],['export','save','download','share','send','output'],['print','printing','pdf','paper','printout'],['delete','remove','erase','eraser','clear','get rid'],['line','lines','arrow','path'],['route','routes','pattern'],['player','players','receiver','receivers','wr','defender','guy'],['logo','branding','brand','colors','colours'],['text','words','write','type'],['image','picture','png','photo','jpg','screenshot'],['zoom','bigger','enlarge','closer','crop'],['dash','dashed','dotted','dots'],['copy','duplicate','dup'],['flip','mirror','reverse'],['playbook','calls','call'],['title','heading','name','rename'],['long','longer','length','short','shorter','time','seconds','duration']];
function jbHelpNorm(w){
  w=w.toLowerCase();
  for(var i=0;i<JB_HELP_SYN.length;i++)if(JB_HELP_SYN[i].indexOf(w)>=0)return JB_HELP_SYN[i][0];
  if(w.length>4&&/ing$/.test(w))w=w.slice(0,-3);else if(w.length>4&&/ed$/.test(w))w=w.slice(0,-2);else if(w.length>3&&/s$/.test(w))w=w.slice(0,-1);
  for(var j=0;j<JB_HELP_SYN.length;j++)if(JB_HELP_SYN[j].indexOf(w)>=0)return JB_HELP_SYN[j][0];
  return w;
}
var JB_HELP_STOP={how:1,do:1,i:1,to:1,a:1,an:1,the:1,with:1,my:1,can:1,you:1,is:1,in:1,on:1,of:1,for:1,and:1,it:1,what:1,where:1,does:1,make:1,get:1,me:1,way:1,there:1,want:1,use:1,using:1,that:1,this:1,or:1,be:1,at:1,from:1,into:1,will:1,would:1,should:1,which:1,are:1,am:1,some:1,any:1};
function jbHelpTokens(s){
  return String(s||'').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').toLowerCase().split(/[^a-z0-9:]+/).filter(function(w){return w&&!JB_HELP_STOP[w]}).map(jbHelpNorm);
}
var _jbHelpIdx=null;
function jbHelpWire(){
  var inp=document.getElementById('helpSearch'),res=document.getElementById('helpResults'),pop=document.getElementById('helpPopular'),guide=document.getElementById('helpGuide');
  if(!inp||inp._wired)return;inp._wired=1;
  function show(q){
    q=q.trim();
    if(!q){res.hidden=true;res.innerHTML='';pop.hidden=false;guide.hidden=false;return}
    pop.hidden=true;guide.hidden=true;res.hidden=false;
    var hits=jbHelpSearch(q),h='';
    hits.forEach(function(e,i){h+='<details class="hs-ans"'+(i===0?' open':'')+'><summary>'+e.q+'</summary><div class="hs-a">'+e.a+'</div></details>'});
    // Matching lines from the full guide below the answers.
    var qt=jbHelpTokens(q),more=[];
    guide.querySelectorAll('.hg-item').forEach(function(el){var t=jbHelpTokens(el.textContent),n=0;qt.forEach(function(w){if(t.indexOf(w)>=0)n++});if(n&&n>=Math.ceil(qt.length/2))more.push({el:el,n:n})});
    more.sort(function(a,b){return b.n-a.n});
    if(more.length){h+='<div class="hs-moreh">From the guide</div>';more.slice(0,5).forEach(function(m){h+='<div class="hs-more">'+m.el.innerHTML+'</div>'})}
    if(!h)h='<p class="hs-none">No answer for that yet. Try other words, like &ldquo;video&rdquo;, &ldquo;curve&rdquo; or &ldquo;print&rdquo;, or email <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a>.</p>';
    res.innerHTML=h;
  }
  var t=0;inp.addEventListener('input',function(){clearTimeout(t);t=setTimeout(function(){show(inp.value)},80)});
  inp.addEventListener('keydown',function(e){if(e.key==='Escape'&&inp.value){e.stopPropagation();inp.value='';show('')}});
  pop.addEventListener('click',function(e){var b=e.target.closest('[data-hq]');if(!b)return;var en=JB_HELP_QA[+b.getAttribute('data-hq')];inp.value=en.q;show(en.q)});
}
try{window.jbHelpSearch=function(q){return jbHelpSearch(q)}}catch(_){}
function jbHelpSearch(query){
  var qt=jbHelpTokens(query);if(!qt.length)return [];
  if(!_jbHelpIdx)_jbHelpIdx=JB_HELP_QA.map(function(e){return {e:e,q:jbHelpTokens(e.q),k:jbHelpTokens(e.k),a:jbHelpTokens(e.a)}});
  var out=[];
  _jbHelpIdx.forEach(function(x){
    var sc=0,hit=0;
    qt.forEach(function(t){
      var pre=function(arr){return arr.some(function(w){return w===t||(t.length>=4&&w.indexOf(t)===0)})};
      var s=(x.q.indexOf(t)>=0?3:pre(x.q)?2:0)+(x.k.indexOf(t)>=0?2:pre(x.k)?1:0)+(x.a.indexOf(t)>=0?1:0);
      if(s)hit++;sc+=s;
    });
    if(sc)out.push({e:x.e,s:sc*(hit/qt.length)});
  });
  out.sort(function(a,b){return b.s-a.s});
  var top=out.length?out[0].s:0;
  return out.filter(function(r){return r.s>=top*0.45}).slice(0,5).map(function(r){return r.e});
}
// ===== WHAT'S NEW =====
var JB_WHATS_NEW=[
  {id:'2026-12-10',date:'December 10, 2026',items:[
    ['Build, Create and Export menus','The Tools menu is now three menus by job. Branding moved to Account, and the arrow next to Playbook adds the card you are on.'],
    ['Call sheets','Create &rarr; Call sheet: one page of calls by situation, with separate Offense and Defense sheets. Defense also has a two-page Game plan layout, color-coded by coverage.'],
    ['Editable PowerPoint','Export &rarr; Editable PowerPoint: every player, route and label is a real shape you can move and redraw.'],
    ['My concepts and My coverages','Save a whole play&rsquo;s routes, or a coverage&rsquo;s zones and drops, and put them on any card. Concepts land by #1, #2, #3 on any formation.'],
    ['Play sheet copies','Print one position group, or a player copy without your coach notes. PDF text can now be selected and searched.'],
    ['Smarter branding','The install sheet has a solid team-color header, and logos that would blend into your team color get a backing automatically.'],
    ['Fixes','Flip now renames the formation (Trips Rt becomes Trips Lt). PNG always downloads on a computer. Trial buttons open signup. Clicking empty field deselects a text box.']
  ]},
  {id:'2026-12-07',date:'December 7, 2026',items:[
    ['Packet builder','Create &rarr; Scout packet: every 3rd &amp; long, sorted by front, in one tap. Filter by down, distance, formation, front, field zone or tags across one file or all of them; each group gets a title page; print it, make an install sheet, or copy it to a new file.']
  ]},
  {id:'2026-12-04',date:'December 4, 2026',items:[
    ['Tags and captions on every sheet','Both assignment layouts now take a corner tag (Even / Odd) and a caption bar for each play, plays can be reordered, and you can drag a play anywhere in its box.'],
    ['Zoom and edit on play sheets','Zoom and drag each play on a play sheet, rename the table&rsquo;s column titles, and tap any words on the preview to edit them.'],
    ['New play sheet layouts','Play sheets can now show up to 4 plays across the top with a rules-by-position table below (PST, PSG, C&hellip;), or 2 stacked plays with a notes box. Create &rarr; Play sheet &rarr; Layout.']
  ]},
  {id:'2026-12-03',date:'December 3, 2026',items:[
    ['Add and remove players','Put as many or as few players on the card as you want: + Add player in the left panel, or tap a player &rarr; Remove.'],
    ['QB read numbers','A new tool drops circled 1, 2, 3 read numbers on the field: tap, tap, tap.'],
    ['Option read keys','Tap a defender &rarr; Read to put a triangle, square or circle around the read man.'],
    ['Circles or ovals','Draw the offense as circles instead of ovals: View &rarr; Oval / Circle.'],
    ['Combo blocks','In the scheme builder, branch a second block off any point, like a double team that climbs to a linebacker. Combo draws it in one tap.'],
    ['Blocking schemes','Draw all five linemen&rsquo;s blocks at once on a yard grid, start from Zone, Power, Counter or Pass pro, save the scheme and put it on any card with one tap. Build &rarr; Blocking schemes, or tap a lineman &rarr; Scheme.']
  ]},
  {id:'2026-12-02b',date:'December 2, 2026',items:[
    ['Search help','Type a question at the top of Help, like &ldquo;export a video&rdquo; or &ldquo;curved line&rdquo;, and get the answer right there.'],
    ['Teaching card videos','Full-length videos that export fast, the play call in a branded title bar you can edit, zoom and drag the play and film, and choose how much room each gets.'],
    ['Branding everywhere','Play sheet, Install sheet and Teaching Card each let you pick Team brand, Juice Box, or a Custom logo and color right there.']
  ]},
  {id:'2026-12-02',date:'December 2, 2026',items:[
    ['Route editor','Build a route once on a yard grid, exactly: every break snaps to whole yards and shows its depth, length and angle. Build &rarr; Route editor, or a receiver&rsquo;s Routes tab.'],
    ['Saved routes','Your routes live on every receiver&rsquo;s Routes tab. One tap puts one on a player, flipped to his side automatically.'],
    ['Option routes','Add choice and option branches off any break.'],
    ['Bends and styles','Drag the &#9670; on a leg to curve it. Style the whole route or one leg solid, dashed or squiggle, or make just the start of the route squiggle or dashed.'],
    ['Manage routes','Delete several at once, set their order, or duplicate one to make a variation.'],
    ['Snap to yards on the field','Optional: turn it on in the Routes tab and the routes you draw on the field snap to clean yards and breaks too.']
  ]},
  {id:'2026-12-01',date:'December 1, 2026',items:[
    ['Dark mode','The Dark button in the top bar turns the field dark gray with white lines. Easier on the eyes; prints stay white.'],
    ['Install sheets','Create &rarr; Install sheet: 2 to 12 plays per sheet from any file, numbered, with your logo and team color.'],
    ['Field grid','A light 1-yard grid on the field: Field &rarr; Grid.']
  ]},
  {id:'2026-11-30',date:'November 30, 2026',items:[
    ['Coverage zones','See-through ovals, circles, squares and triangles with resize handles.'],
    ['Branch lines','Start a line on a route and it branches off it, staying attached when things move.'],
    ['Movable menus','Drag any pop-up menu by its grip to move it out of the way.']
  ]}
];

// ===== ROUTE EDITOR =====
// A separate mode for building routes precisely on a yard grid (CHLK-style). Points snap to whole
// yards, and every break shows its depth, leg lengths and angle. Routes are saved by name to
// "My routes" (synced with the account) and put on any skill player from the player's Routes tab.
// Points are kept in yards from the player: x = yards toward the sideline (+) or the ball (-),
// y = yards upfield. The editor draws the receiver on the right side of the ball; routes mirror
// automatically for players on the left.
function jbXpy(){return (FIELD_W||640)/53.333} // px per yard across the field
var RE={open:false,pts:[[0,0]],seg:{},curve:{},head:null,br:[],ap:-1,sel:null,leg:null,name:'',style:'solid',end:'arrow',width:'med',edit:-1,player:null,side:'off',hist:[]};
var RE_S=22,RE_X0=-15,RE_X1=15,RE_Y0=-3,RE_Y1=26;
// RE.flip mirrors the view for a receiver on the left (sideline left, ball right). Points stay stored
// as 'outside = +x', so a route reads the same either way.
function reX(x){return ((RE.flip?-x:x)-RE_X0)*RE_S}
function reY(y){return (RE_Y1-y)*RE_S}
// Every path as a list of yard points: path -1 is the main route; path i is option i, which starts at main point br[i].at.
function rePath(p){return p<0?RE.pts:[RE.pts[RE.br[p].at]].concat(RE.br[p].pts)}
function reEntryFromYards(name){
  var pts=RE.pts,offsets=[];
  for(var i=1;i<pts.length;i++)offsets.push([(pts[i][0]-pts[i-1][0])*jbXpy(),-(pts[i][1]-pts[i-1][1])*YPX]);
  var cp=function(o){return JSON.parse(JSON.stringify(o))};
  var e={name:name,offsets:offsets,wasRight:true,type:'pass',yd:cp(pts),style:{style:'solid',end:RE.end,width:RE.width}};
  var seg={};Object.keys(RE.seg).forEach(function(k){if(RE.seg[k]&&+k<pts.length-1)seg[k]=RE.seg[k]});
  if(Object.keys(seg).length)e.ydSeg=seg;
  var cvs={};Object.keys(RE.curve||{}).forEach(function(k){if(RE.curve[k]&&+k<pts.length-1)cvs[k]=cp(RE.curve[k])});
  if(Object.keys(cvs).length)e.curves=cvs;
  if(RE.head&&RE.head.st&&pts.length>1)e.head={st:RE.head.st,frac:RE.head.frac};
  var br=RE.br.filter(function(b){return b.pts.length&&b.at<pts.length}).map(function(b){var st=b.st||(b.dashed?'dashed':'solid');return {at:b.at,pts:cp(b.pts),st:st,dashed:st==='dashed'}});
  if(br.length)e.br=br;
  return e;
}
function reYardsFromEntry(cr){
  if(cr.yd)return cr.yd.map(function(p){return [p[0],p[1]]});
  var mir=cr.wasRight?1:-1,pts=[[0,0]],x=0,y=0;
  (cr.offsets||[]).forEach(function(o){x+=o[0]*mir/jbXpy();y+=-o[1]/YPX;pts.push([Math.round(x),Math.round(y)])});
  return pts;
}
function reLoad(cr){
  RE.pts=reYardsFromEntry(cr);RE.seg=cr.ydSeg?JSON.parse(JSON.stringify(cr.ydSeg)):{};RE.curve=cr.curves?JSON.parse(JSON.stringify(cr.curves)):{};RE.head=cr.head?{st:cr.head.st,frac:cr.head.frac}:null;
  RE.br=cr.br?JSON.parse(JSON.stringify(cr.br)):[];RE.ap=-1;RE.sel=null;RE.leg=null;RE.hist=[];
  RE.style=(cr.style&&cr.style.style)||'solid';RE.end=(cr.style&&cr.style.end)||'arrow';RE.width=(cr.style&&cr.style.width)||'med';RE.name=cr.name;
  RE.br.forEach(function(b){if(!b.st)b.st=b.dashed?'dashed':'solid'});
}
function reReset(){RE.pts=[[0,0]];RE.seg={};RE.curve={};RE.head=null;RE.br=[];RE.ap=-1;RE.sel=null;RE.leg=null;RE.hist=[];RE.name='';RE.style='solid';RE.end='arrow';RE.width='med'}
function reOpen(o){
  o=o||{};
  RE.open=true;RE.player=o.player||null;RE.side=o.side||'off';RE.edit=-1;reReset();RE.manage=!!o.manage&&customRoutes.length>0;RE.pick={};
  // Show the route from the selected receiver's side of the ball.
  RE.flip=false;
  if(RE.player){try{var oc=cards[activeIdx],ops=RE.side==='def'?getCurDefPlayers(oc):getCurOffPlayers(oc),opp=ops&&ops[RE.player];if(opp)RE.flip=opp.x<CX}catch(e){}}
  if(o.edit!=null&&customRoutes[o.edit]){RE.edit=o.edit;reLoad(customRoutes[o.edit])}
  else if(o.pts){RE.pts=o.pts;RE.seg=o.seg||{};RE.curve=o.curve||{};RE.name=o.name||'';if(o.style){RE.style=o.style.style||'solid';RE.end=o.style.end||'arrow'}}
  var ov=document.getElementById('reOv');
  if(!ov){ov=document.createElement('div');ov.id='reOv';ov.className='re-ov';document.body.appendChild(ov)}
  ov.style.display='flex';reRender();
  if(typeof jbTrack==='function')jbTrack('route_editor_opened',{edit:RE.edit>=0});
}
function reClose(){RE.open=false;var ov=document.getElementById('reOv');if(ov)ov.style.display='none'}
function rePush(){RE.hist.push(JSON.stringify({pts:RE.pts,seg:RE.seg,curve:RE.curve,head:RE.head,br:RE.br,ap:RE.ap}));if(RE.hist.length>80)RE.hist.shift()}
function rePop(){if(!RE.hist.length)return;var h=JSON.parse(RE.hist.pop());RE.pts=h.pts;RE.seg=h.seg;RE.curve=h.curve||{};RE.head=h.head||null;RE.br=h.br;RE.ap=h.ap<RE.br.length?h.ap:-1;RE.sel=null;RE.leg=null}
function reTag(x,y,txt,anchor,cls){
  var w=txt.length*7+12,ax=anchor==='end'?x-w:anchor==='middle'?x-w/2:x;
  return '<g class="re-tag'+(cls?' '+cls:'')+'"><rect x="'+ax.toFixed(1)+'" y="'+(y-10).toFixed(1)+'" width="'+w.toFixed(1)+'" height="17" rx="4"/><text x="'+(ax+w/2).toFixed(1)+'" y="'+(y+2.5).toFixed(1)+'" text-anchor="middle">'+txt+'</text></g>';
}
function reLen(a,b){var dx=b[0]-a[0],dy=b[1]-a[1];return Math.sqrt(dx*dx+dy*dy)}
function reFmt(n){var r=Math.round(n*2)/2;return (r%1===0?r.toFixed(0):r.toFixed(1))}
function reAngle(a,b,c){var v1x=a[0]-b[0],v1y=a[1]-b[1],v2x=c[0]-b[0],v2y=c[1]-b[1];var d=Math.sqrt(v1x*v1x+v1y*v1y)*Math.sqrt(v2x*v2x+v2y*v2y);if(!d)return null;return Math.round(Math.acos(Math.max(-1,Math.min(1,(v1x*v2x+v1y*v2y)/d)))*180/Math.PI)}
function reLegSt(p,j){if(p<0)return RE.seg[j]||'solid';var b=RE.br[p];return b.st||(b.dashed?'dashed':'solid')}
function reLegDashed(p,j){return reLegSt(p,j)==='dashed'}
function reSetLegSt(p,j,st){if(p<0){if(st==='solid')delete RE.seg[j];else RE.seg[j]=st}else{RE.br[p].st=st;RE.br[p].dashed=st==='dashed'}}
// One style for the whole route: every leg of the main route and every option.
function reWholeSt(){var all=[];for(var j=0;j<RE.pts.length-1;j++)all.push(reLegSt(-1,j));RE.br.forEach(function(b,i){all.push(reLegSt(i,0))});if(!all.length)return 'solid';return all.every(function(x){return x===all[0]})?all[0]:'mixed'}
// Bends (main route legs only): stored like the field's route curves ({a,b} offsets of the leg's
// middle), so a saved route carries its bends onto players.
function reLegPts(p,j){var P=rePath(p);return [{x:reX(P[j][0]),y:reY(P[j][1])},{x:reX(P[j+1][0]),y:reY(P[j+1][1])}]}
function reLegCurve(p,j){var c=p<0&&RE.curve?RE.curve[j]:null;return c&&RE.flip?{a:c.a,b:-c.b}:c}
function reLegD(p,j){var L=reLegPts(p,j),c=reLegCurve(p,j);return c?routeSegD(L,{0:c}):'M '+L[0].x+' '+L[0].y+' L '+L[1].x+' '+L[1].y}
function reLegMid(p,j){var L=reLegPts(p,j),c=reLegCurve(p,j);return c?routeSegMid(L[0],L[1],c):{x:(L[0].x+L[1].x)/2,y:(L[0].y+L[1].y)/2}}
function reLegSamples(p,j,n){var L=reLegPts(p,j),c=reLegCurve(p,j),out=[];n=n||16;
  if(!c){for(var i=0;i<=n;i++)out.push({x:L[0].x+(L[1].x-L[0].x)*i/n,y:L[0].y+(L[1].y-L[0].y)*i/n});return out}
  var M=routeSegMid(L[0],L[1],c),Cx=2*M.x-(L[0].x+L[1].x)/2,Cy=2*M.y-(L[0].y+L[1].y)/2;
  for(var k=0;k<=n;k++){var t=k/n,u=1-t;out.push({x:u*u*L[0].x+2*u*t*Cx+t*t*L[1].x,y:u*u*L[0].y+2*u*t*Cy+t*t*L[1].y})}return out}
function reLegYds(p,j){var S=reLegSamples(p,j,24),d=0;for(var i=1;i<S.length;i++)d+=Math.hypot(S[i].x-S[i-1].x,S[i].y-S[i-1].y);return d/RE_S}
function reShiftCurves(fn){var nc={};Object.keys(RE.curve||{}).forEach(function(k){var t=fn(+k);if(t!=null)nc[t]=RE.curve[k]});RE.curve=nc}
// 'Start of route' (like the field's motion lines): the first part of the main route, by length,
// is squiggle or dashed and the rest keeps its own leg styles. Returns the leg's samples split at
// the head boundary, or null when the leg is entirely past the head.
function reHeadLegs(){
  if(!RE.head||!RE.head.st||RE.pts.length<2)return null;
  var L=[],tot=0;for(var j=0;j<RE.pts.length-1;j++){var y=reLegYds(-1,j);L.push(y);tot+=y}
  return {lens:L,head:tot*RE.head.frac};
}
function reHeadSplit(j,hl){
  var before=0;for(var i=0;i<j;i++)before+=hl.lens[i];
  if(before>=hl.head-1e-6)return null;
  var S=reLegSamples(-1,j,40),need=(hl.head-before)*RE_S,acc=0,head=[S[0]];
  for(var k=1;k<S.length;k++){var d=Math.hypot(S[k].x-S[k-1].x,S[k].y-S[k-1].y);
    if(acc+d>=need){var f=(need-acc)/(d||1),P={x:S[k-1].x+(S[k].x-S[k-1].x)*f,y:S[k-1].y+(S[k].y-S[k-1].y)*f};head.push(P);return {head:head,tail:[P].concat(S.slice(k))}}
    acc+=d;head.push(S[k])}
  return {head:head,tail:[]};
}
function rePolyD(P){var d='';for(var i=0;i<P.length;i++)d+=(i?' L ':'M ')+P[i].x.toFixed(1)+' '+P[i].y.toFixed(1);return d}
function reSwPx(){return RE.width==='thin'?2.5:RE.width==='thick'?6:4}
function reEndCap(a,b){
  var s='',ang=Math.atan2(-(b[1]-a[1]),b[0]-a[0]);
  if(RE.end==='block'){var nx=-Math.sin(ang)*9,ny=Math.cos(ang)*9;s+='<line x1="'+(reX(b[0])+nx)+'" y1="'+(reY(b[1])+ny)+'" x2="'+(reX(b[0])-nx)+'" y2="'+(reY(b[1])-ny)+'" class="re-route"/>'}
  else if(RE.end==='dot')s+='<circle cx="'+reX(b[0])+'" cy="'+reY(b[1])+'" r="5" fill="#f2f1ed"/>';
  return s;
}
function reSvg(ghost){
  var W=(RE_X1-RE_X0)*RE_S,H=(RE_Y1-RE_Y0)*RE_S,s='<svg id="reSvg" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMid meet" aria-label="Route grid">';
  s+='<defs><marker id="reArr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path class="re-arrhd" d="M0,0 L10,5 L0,10 z" fill="#f2f1ed"/></marker></defs>';
  s+='<rect class="re-bgr" width="'+W+'" height="'+H+'" fill="#1f1f1d"/>';
  for(var x=RE_X0;x<=RE_X1;x++){s+='<line x1="'+reX(x)+'" y1="0" x2="'+reX(x)+'" y2="'+H+'" class="'+(x%5===0?'re-g5':'re-g1')+'"/>'}
  for(var y=RE_Y0;y<=RE_Y1;y++){s+='<line x1="0" y1="'+reY(y)+'" x2="'+W+'" y2="'+reY(y)+'" class="'+(y===0?'re-los':(y%5===0?'re-g5':'re-g1'))+'"/>';if(y>0&&y%5===0)s+='<text x="6" y="'+(reY(y)-4)+'" class="re-ylab">'+y+'</text>'}
  if(RE.flip)s+='<text x="'+(W-8)+'" y="'+(reY(0)+16)+'" text-anchor="end" class="re-side">BALL &rarr;</text><text x="8" y="'+(reY(0)+16)+'" class="re-side">&larr; SIDELINE</text>';
  else s+='<text x="'+(W-8)+'" y="'+(reY(0)+16)+'" text-anchor="end" class="re-side">SIDELINE &rarr;</text><text x="8" y="'+(reY(0)+16)+'" class="re-side">&larr; BALL</text>';
  var paths=[-1];for(var bi=0;bi<RE.br.length;bi++)paths.push(bi);
  // legs (each its own stroke so a leg can be solid or dashed), with a wide invisible hit line to select it
  var HL=reHeadLegs();
  paths.forEach(function(p){
    var P=rePath(p);
    for(var j=0;j<P.length-1;j++){
      var a=P[j],b=P[j+1],last=(j===P.length-2),selLeg=RE.leg&&RE.leg.p===p&&RE.leg.j===j;
      var lst=reLegSt(p,j),cls='re-route'+(p>=0?' re-opt':'')+(selLeg?' re-legsel':''),sw=' style="stroke-width:'+reSwPx()+'"';
      var hs=(p<0&&HL)?reHeadSplit(j,HL):null;
      if(hs){
        // head part in the start-of-route style, the rest of this leg in its own style
        s+=RE.head.st==='zig'?'<path d="'+zigzagD(hs.head)+'" class="'+cls+'"'+sw+'/>':'<path d="'+rePolyD(hs.head)+'" fill="none" class="'+cls+'"'+sw+' stroke-dasharray="10,7"/>';
        if(hs.tail.length>=2){var tl=hs.tail;s+='<path d="'+(lst==='zig'?zigzagD(tl):rePolyD(tl))+'" fill="none" class="'+cls+'"'+sw+(lst==='dashed'?' stroke-dasharray="10,7"':'')+(last&&RE.end==='arrow'?' marker-end="url(#reArr)"':'')+'/>'}
        else if(last&&RE.end==='arrow'){var hh=hs.head,n=hh.length;s+='<line x1="'+hh[n-2].x+'" y1="'+hh[n-2].y+'" x2="'+hh[n-1].x+'" y2="'+hh[n-1].y+'" class="'+cls+'"'+sw+' marker-end="url(#reArr)"/>'}
        if(last)s+=reEndCap(a,b);
        continue;
      }
      if(lst==='zig'){var zp=zigzagD(reLegCurve(p,j)?reLegSamples(p,j,16):[{x:reX(a[0]),y:reY(a[1])},{x:reX(b[0]),y:reY(b[1])}]);s+='<path d="'+zp+'" class="'+cls+'"'+sw+'/>';if(last&&RE.end==='arrow')s+='<line x1="'+(reX(b[0])-(reX(b[0])-reX(a[0]))*0.02)+'" y1="'+(reY(b[1])-(reY(b[1])-reY(a[1]))*0.02)+'" x2="'+reX(b[0])+'" y2="'+reY(b[1])+'" class="'+cls+'"'+sw+' marker-end="url(#reArr)"/>'}
      else s+='<path d="'+reLegD(p,j)+'" fill="none" class="'+cls+'"'+sw+(lst==='dashed'?' stroke-dasharray="10,7"':'')+(last&&RE.end==='arrow'?' marker-end="url(#reArr)"':'')+'/>';
      if(last)s+=reEndCap(a,b);
    }
  });
  if(ghost){var AP=rePath(RE.ap),G=AP[AP.length-1];s+='<line x1="'+reX(G[0])+'" y1="'+reY(G[1])+'" x2="'+reX(ghost[0])+'" y2="'+reY(ghost[1])+'" class="re-ghost"/>';
    s+=reTag(reX(ghost[0])+12,reY(ghost[1])-12,reFmt(reLen(G,ghost))+' yd · '+ghost[1]+' deep','start','re-tag-live')}
  s+='<ellipse cx="'+reX(0)+'" cy="'+reY(0)+'" rx="15" ry="11" fill="#cc0000" stroke="#f2f1ed" stroke-width="2"/><text x="'+reX(0)+'" y="'+(reY(0)+4.5)+'" text-anchor="middle" class="re-pl">'+(RE.player?esc(String(RE.player)).slice(0,2):'Z')+'</text>';
  // measurements
  paths.forEach(function(p){
    var P=rePath(p);
    for(var j=1;j<P.length;j++){
      var a=P[j-1],b=P[j],lm=reLegMid(p,j-1),mx=lm.x,my=lm.y,flat=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1]),ly=reFmt(reLegYds(p,j-1));
      s+=flat?reTag(mx,my+20,ly+' yd','middle','re-tag-len'):reTag(mx+12,my,ly+' yd','start','re-tag-len');
      var leftLeg=(reX(a[0])<reX(b[0]))||(j<P.length-1&&reX(P[j+1][0])<reX(b[0]));
      s+=leftLeg?reTag(reX(b[0])+12,reY(b[1])-14,b[1]+' Yds','start'):reTag(reX(b[0])-12,reY(b[1])-14,b[1]+' Yds','end');
      if(j<P.length-1){var dg=reAngle(a,b,P[j+1]);if(dg!==null&&dg!==180)s+=reTag(reX(b[0])+(leftLeg?12:-12),reY(b[1])+18,dg+'°',leftLeg?'start':'end','re-tag-ang')}
    }
  });
  // leg hit lines on top of tags, then point handles on top of everything
  paths.forEach(function(p){var P=rePath(p);for(var j=0;j<P.length-1;j++)s+='<path d="'+reLegD(p,j)+'" fill="none" class="re-leghit" data-releg="'+p+'_'+j+'"/>'});
  // A bend handle sits in the middle of every main-route leg, always visible: drag it to curve the leg.
  for(var bj=0;bj<RE.pts.length-1;bj++){var bm=reLegMid(-1,bj),bsel=RE.leg&&RE.leg.p<0&&RE.leg.j===bj,bsz=bsel?18:14;
    if(reLegYds(-1,bj)<1.5)continue;
    s+='<rect x="'+(bm.x-bsz/2)+'" y="'+(bm.y-bsz/2)+'" width="'+bsz+'" height="'+bsz+'" rx="3" transform="rotate(45 '+bm.x+' '+bm.y+')" class="re-bend'+(bsel||RE.curve[bj]?' on':'')+'" data-rebend="'+bj+'"><title>Drag to bend this leg</title></rect>'}
  paths.forEach(function(p){var P=rePath(p);for(var k=(p<0?1:1);k<P.length;k++){var sel=RE.sel&&RE.sel.p===p&&RE.sel.k===k;
    s+='<circle cx="'+reX(P[k][0])+'" cy="'+reY(P[k][1])+'" r="'+(sel?10:8)+'" class="re-pt'+(p>=0?' re-opt':'')+(sel?' sel':'')+'" data-rept="'+p+'_'+k+'"/>'}});
  if(RE.ap<0||true){var sp=RE.sel&&RE.sel.p<0&&RE.sel.k===0;s+='<circle cx="'+reX(0)+'" cy="'+reY(0)+'" r="18" fill="transparent" data-rept="-1_0" style="cursor:pointer"/>'+(sp?'<circle cx="'+reX(0)+'" cy="'+reY(0)+'" r="18" fill="none" stroke="#8b5cf6" stroke-width="3"/>':'')}
  s+='</svg>';
  return s;
}
// Icon buttons for the route editor panel (labels stay as title / aria-label for screen readers).
function reIco(k){
  var z='M3 8 l3-4 l3 8 l3-8 l3 8 l3-8 l3 8 l3-8 l3 8 l3-4',o='<svg viewBox="0 0 40 16" aria-hidden="true" class="re-ico">',e='</svg>';
  var L=function(x1,x2,extra){return '<line x1="'+x1+'" y1="8" x2="'+x2+'" y2="8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"'+(extra||'')+'/>'};
  switch(k){
    case 'solid':return o+L(3,37)+e;
    case 'dashed':return o+L(3,37,' stroke-dasharray="5,4"')+e;
    case 'zig':return o+'<path d="'+z+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'+e;
    case 'h-zig':return o+'<path d="M3 8 l2.5-4 l2.5 8 l2.5-8 l2.5 8 l2.5-8 l2.5 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'+L(18,37)+e;
    case 'h-dashed':return o+L(3,18,' stroke-dasharray="4,3"')+L(21,37)+e;
    case 'thin':return o+'<line x1="3" y1="8" x2="37" y2="8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'+e;
    case 'med':return o+'<line x1="3" y1="8" x2="37" y2="8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'+e;
    case 'thick':return o+'<line x1="3" y1="8" x2="37" y2="8" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'+e;
    case 'arrow':return o+L(3,31)+'<path d="M29 3 L37 8 L29 13 z" fill="currentColor"/>'+e;
    case 'block':return o+L(3,35)+'<line x1="36" y1="2" x2="36" y2="14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'+e;
    case 'dot':return o+L(3,32)+'<circle cx="34" cy="8" r="3.6" fill="currentColor"/>'+e;
    case 'none':return o+L(3,37)+e;
    case 'undo':return '<svg viewBox="0 0 24 24" aria-hidden="true" class="re-ico re-ico-sq"><path d="M9 7 L4 12 L9 17 M4 12 H15 a5 5 0 0 1 0 10 H12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate(0,-4)"/></svg>';
    case 'clear':return '<svg viewBox="0 0 24 24" aria-hidden="true" class="re-ico re-ico-sq"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  return '';
}
function reIB(cls,attr,icon,label){return '<button class="re-b re-ib'+cls+'" '+attr+' title="'+label+'" aria-label="'+label+'">'+reIco(icon)+'</button>'}
function reRender(){
  var ov=document.getElementById('reOv');if(!ov)return;
  var h='<div class="re-box" role="dialog" aria-label="Route editor"><div class="re-top"><div class="re-ttl">Route editor</div>';
  h+='<input id="reName" class="re-in" maxlength="24" placeholder="Route name (e.g. Spray Basic)" value="'+esc(RE.name)+'"/>';
  h+='<button class="re-save" id="reSave">'+(RE.edit>=0?'Save changes':'Save route')+(RE.player?' &amp; use on '+esc(String(RE.player)):'')+'</button><button class="re-x" id="reClose" aria-label="Close">&#x2715;</button></div>';
  h+='<div class="re-body"><div class="re-side-panel">';
  var hDraw='';(function(){var h='';
  h+='<div class="re-h">Drawing</div><div class="re-row">';
  h+='<button class="re-b'+(RE.ap<0?' on':'')+'" data-re-ap="-1">Main route</button>';
  for(var bi=0;bi<RE.br.length;bi++)h+='<button class="re-b re-optb'+(RE.ap===bi?' on':'')+'" data-re-ap="'+bi+'">Option '+(bi+1)+'</button>';
  h+='</div><p class="re-p">Tap the grid to add the next break to <b>'+(RE.ap<0?'the main route':'option '+(RE.ap+1))+'</b>. Drag a point to move it. Everything snaps to whole yards.</p><p class="re-p"><b>Bend a leg:</b> drag the &#9670; in the middle of it.</p>';
  h+='<div class="re-row">'+reIB('','id="reUndo"'+(RE.hist.length?'':' disabled'),'undo','Undo')+reIB('','id="reClear"','clear','Clear the route')+'</div>';
  // context: selected point or leg
  if(RE.sel){
    var sp=RE.sel,isPlayer=sp.p<0&&sp.k===0;
    h+='<div class="re-h">'+(isPlayer?'Player':'Point')+'</div><div class="re-row">';
    if(sp.p<0)h+='<button class="re-b on" id="reBranch">+ Option from here</button>';
    if(!isPlayer)h+='<button class="re-b" id="reDelPt">Delete point</button>';
    h+='</div>';
  } else if(RE.leg){
    var lg=RE.leg,lst2=reLegSt(lg.p,lg.j);
    h+='<div class="re-h">'+(lg.p<0?'This leg (leg '+(lg.j+1)+')':'Option '+(lg.p+1))+'</div><div class="re-row">';
    [['solid','Solid'],['dashed','Dashed'],['zig','Squiggle']].forEach(function(o){h+=reIB(lst2===o[0]?' on':'','data-re-leg="'+o[0]+'"',o[0],o[1]+' leg')});
    h+='</div>';
    h+='<div class="re-row"><button class="re-b" id="reSplit">Split in half</button>'+(lg.p<0&&RE.curve[lg.j]?'<button class="re-b" id="reStraight">Straighten</button>':'')+'</div>';
    h+='<p class="re-p">'+(lg.p<0?'Drag the &#9670; on the leg to bend it.':'Options stay straight.')+'</p>';
    h+='<p class="re-p">'+(lg.p<0?'Split a leg, then dash one half for a route that goes solid into dashed.':'Options are one style end to end.')+'</p>';
  }
  if(RE.ap>=0)h+='<div class="re-row"><button class="re-b re-danger" id="reDelOpt">Delete option '+(RE.ap+1)+'</button></div>';
  var whole=reWholeSt();
  h+='<div class="re-h">Line (whole route)</div><div class="re-row">';
  [['solid','Solid'],['dashed','Dashed'],['zig','Squiggle']].forEach(function(o){h+=reIB(whole===o[0]?' on':'','data-re-whole="'+o[0]+'"',o[0],o[1]+' route')});
  h+='</div>'+(whole==='mixed'?'<p class="re-p">Legs are mixed. Tap a leg to change just that leg.</p>':'<p class="re-p">Tap a single leg to style just that leg.</p>');
  var hd=RE.head&&RE.head.st?RE.head:null;
  h+='<div class="re-h">Start of route</div><div class="re-row">';
  [['','solid','Solid start'],['zig','h-zig','Squiggle start'],['dashed','h-dashed','Dashed start']].forEach(function(o){h+=reIB((hd?hd.st:'')===o[0]?' on':'','data-re-head="'+o[0]+'"',o[1],o[2])});
  h+='</div>';
  if(hd){h+='<div class="re-row">';[[0.33,'&#8531;'],[0.5,'&#189;'],[0.66,'&#8532;'],[1,'All']].forEach(function(o){h+='<button class="re-b'+(Math.abs(hd.frac-o[0])<0.01?' on':'')+'" data-re-hfrac="'+o[0]+'" title="How much of the route">'+o[1]+'</button>'});h+='</div><p class="re-p">The first part of the route, by length, is '+(hd.st==='zig'?'squiggle':'dashed')+'; the rest stays as drawn.</p>'}
  h+='<div class="re-h">Width</div><div class="re-row">';
  [['thin','Thin'],['med','Medium'],['thick','Thick']].forEach(function(o){h+=reIB(RE.width===o[0]?' on':'','data-re-width="'+o[0]+'"',o[0],o[1]+' line')});
  h+='</div><div class="re-h">End</div><div class="re-row">';
  [['arrow','Arrow'],['block','Bar'],['dot','Dot'],['none','No end']].forEach(function(o){h+=reIB(RE.end===o[0]?' on':'','data-re-end="'+o[0]+'"',o[0],o[1])});
  h+='</div>';hDraw=h})();
  if(!RE.manage)h+=hDraw;
  h+='<div class="re-h">My routes</div>';
  if(!customRoutes.length)h+='<p class="re-p">Nothing saved yet.</p>';
  if(customRoutes.length){
    h+='<div class="re-row"><button class="re-b'+(RE.manage?' on':'')+'" id="reManage" aria-pressed="'+(RE.manage?'true':'false')+'">'+(RE.manage?'Done':'Manage')+'</button>';
    if(RE.manage){var nSel=Object.keys(RE.pick||{}).length;
      h+='<button class="re-b" id="rePickAll">'+(nSel===customRoutes.length?'None':'All')+'</button>';
      h+='<button class="re-b re-danger" id="reDelPicked"'+(nSel?'':' disabled')+'>Delete'+(nSel?' ('+nSel+')':'')+'</button>';}
    h+='</div>';
    if(RE.manage)h+='<p class="re-p">Check routes to delete them. Arrows set the order they show on the Routes tab. To rename, open a route, change its name and save.</p>';
  }
  for(var i=0;i<customRoutes.length;i++){
    var cri=customRoutes[i];
    h+='<div class="re-item'+(RE.edit===i?' on':'')+'">';
    if(RE.manage)h+='<label class="re-chk"><input type="checkbox" data-re-pick="'+i+'"'+(RE.pick&&RE.pick[i]?' checked':'')+' aria-label="Select '+esc(cri.name)+'"/></label>';
    h+='<button class="re-load" data-re-load="'+i+'">'+reThumb(cri)+'<span class="re-nm">'+esc(cri.name)+'</span>'+(cri.br?'<span class="re-badge">'+cri.br.length+' opt</span>':'')+'</button>';
    if(RE.manage){h+='<button class="re-mv" data-re-mv="'+i+'_-1"'+(i?'':' disabled')+' aria-label="Move '+esc(cri.name)+' up">&#x2191;</button><button class="re-mv" data-re-mv="'+i+'_1"'+(i<customRoutes.length-1?'':' disabled')+' aria-label="Move '+esc(cri.name)+' down">&#x2193;</button><button class="re-mv" data-re-dup="'+i+'" aria-label="Duplicate '+esc(cri.name)+'" title="Duplicate">&#x29C9;</button>'}
    else h+='<button class="re-del" data-re-del="'+i+'" aria-label="Delete '+esc(cri.name)+'">&#x2715;</button>';
    h+='</div>';
  }
  h+='<button class="re-b re-new" id="reNew">+ New route</button>';
  h+='</div><div class="re-canvas" id="reCanvas">'+reSvg(null)+'</div></div></div>';
  ov.innerHTML=h;reBind();
}
// Tiny picture of a saved route for the list.
function reThumb(cr){
  var paths=[reYardsFromEntry(cr)];(cr.br||[]).forEach(function(b){paths.push([paths[0][b.at]||[0,0]].concat(b.pts||[]))});
  var xs=[],ys=[];paths.forEach(function(P){P.forEach(function(p){xs.push(p[0]);ys.push(p[1])})});
  var x0=Math.min.apply(null,xs),x1=Math.max.apply(null,xs),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys),sp=Math.max(x1-x0,y1-y0,1),k=26/sp;
  var ox=(30-(x1-x0)*k)/2,oy=(30-(y1-y0)*k)/2,out='<svg class="re-th" viewBox="0 0 30 30" aria-hidden="true">';
  paths.forEach(function(P,pi){var d='';P.forEach(function(p,i){d+=(i?'L':'M')+(ox+(p[0]-x0)*k).toFixed(1)+' '+(30-oy-(p[1]-y0)*k).toFixed(1)});out+='<path d="'+d+'" fill="none" stroke="'+(pi?'#c9b6ff':'#f2f1ed')+'" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'});
  return out+'</svg>';
}
function reSvgPt(svg,e){var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;var q=p.matrixTransform(svg.getScreenCTM().inverse());
  var x=Math.round(q.x/RE_S+RE_X0),y=Math.round(RE_Y1-q.y/RE_S);if(RE.flip)x=-x;return [Math.max(RE_X0,Math.min(RE_X1,x)),Math.max(RE_Y0,Math.min(RE_Y1,y))]}
// Redraw inside the same <svg> element so an in-progress drag keeps its pointer capture and listeners.
function reRedraw(ghost){var svg=document.getElementById('reSvg');if(!svg)return;svg.innerHTML=reSvg(ghost).replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'')}
function reGetPt(p,k){return p<0?RE.pts[k]:RE.br[p].pts[k-1]}
function reSetPt(p,k,v){if(p<0)RE.pts[k]=v;else RE.br[p].pts[k-1]=v}
function reBindSvg(){
  var svg=document.getElementById('reSvg');if(!svg)return;
  // Drag state lives on RE (not in this closure): the SVG is rebuilt on every move, so a local
  // variable would be lost after the first redraw and a RE.drag would stop after one step.
  svg.addEventListener('pointerdown',function(e){
    var t=e.target.getAttribute&&e.target;
    var rp=t.getAttribute('data-rept');
    if(rp){var a=rp.split('_'),p=+a[0],k=+a[1];
      if(p<0&&k===0){RE.sel={p:-1,k:0};RE.leg=null;reRender();return}
      RE.drag={p:p,k:k,moved:false};RE.sel={p:p,k:k};RE.leg=null;svg.setPointerCapture&&svg.setPointerCapture(e.pointerId);rePush();e.preventDefault();return}
    var bd=t.getAttribute('data-rebend');
    if(bd!=null){RE.drag={bend:+bd,moved:false};RE.leg={p:-1,j:+bd};RE.sel=null;svg.setPointerCapture&&svg.setPointerCapture(e.pointerId);rePush();e.preventDefault();return}
    var lg=t.getAttribute('data-releg');
    if(lg){var b=lg.split('_');RE.leg={p:+b[0],j:+b[1]};RE.sel=null;if(+b[0]>=0)RE.ap=+b[0];reRender();return}
    if(RE.sel||RE.leg){RE.sel=null;RE.leg=null;reRender();return} // first tap off a selection just clears it
    var pt=reSvgPt(svg,e),AP=rePath(RE.ap),L=AP[AP.length-1];
    if(pt[0]===L[0]&&pt[1]===L[1])return;
    var inh=reWholeSt();rePush();if(RE.ap<0){RE.pts.push(pt);if(inh!=='solid'&&inh!=='mixed'&&RE.pts.length>2)RE.seg[RE.pts.length-2]=inh}else RE.br[RE.ap].pts.push(pt);reRender();
  });
  svg.addEventListener('pointermove',function(e){
    if(RE.drag&&RE.drag.bend!=null){var sp=svg.createSVGPoint();sp.x=e.clientX;sp.y=e.clientY;var q=sp.matrixTransform(svg.getScreenCTM().inverse());
      var L=reLegPts(-1,RE.drag.bend),cv=routeSegDecompose(L[0],L[1],q.x,q.y);
      if(Math.abs(cv.b)<0.04&&Math.abs(cv.a)<0.06)delete RE.curve[RE.drag.bend];else RE.curve[RE.drag.bend]=RE.flip?{a:cv.a,b:-cv.b}:cv;
      RE.drag.moved=true;reRedraw(null);return}
    if(RE.drag){var p=reSvgPt(svg,e),cur=reGetPt(RE.drag.p,RE.drag.k);if(p[0]!==cur[0]||p[1]!==cur[1]){reSetPt(RE.drag.p,RE.drag.k,p);RE.drag.moved=true;reRedraw(null)}return}
    if(e.pointerType==='mouse'&&!RE.sel&&!RE.leg)reRedraw(reSvgPt(svg,e));
  });
  var up=function(){if(RE.drag){if(!RE.drag.moved)RE.hist.pop();RE.drag=null;reRender()}};
  svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
  svg.addEventListener('pointerleave',function(e){if(!RE.drag&&e.pointerType==='mouse')reRedraw(null)});
}
function reBind(){
  var ov=document.getElementById('reOv'),$=function(id){return document.getElementById(id)},on=function(id,f){var el=$(id);if(el)el.onclick=f};
  reBindSvg();
  var nm=$('reName');nm.oninput=function(){RE.name=nm.value;nm.classList.remove('re-need')};
  on('reClose',reClose);
  on('reUndo',function(){rePop();reRender()});
  on('reClear',function(){rePush();RE.pts=[[0,0]];RE.seg={};RE.curve={};RE.head=null;RE.br=[];RE.ap=-1;RE.sel=null;RE.leg=null;reRender()});
  on('reNew',function(){RE.edit=-1;reReset();reRender()});
  on('reBranch',function(){if(!RE.sel||RE.sel.p>=0)return;rePush();RE.br.push({at:RE.sel.k,pts:[],dashed:false});RE.ap=RE.br.length-1;RE.sel=null;reRender()});
  on('reDelPt',function(){var sp=RE.sel;if(!sp)return;rePush();
    if(sp.p<0){RE.pts.splice(sp.k,1);
      // keep options attached: ones on the deleted point move back one point; leg styles shift with the legs
      RE.br.forEach(function(b){if(b.at>=sp.k)b.at=Math.max(0,b.at-1)});
      var ns={};Object.keys(RE.seg).forEach(function(j){j=+j;if(j<sp.k-1)ns[j]=RE.seg[j];else if(j>sp.k-1)ns[j-1]=RE.seg[j]});RE.seg=ns;
      reShiftCurves(function(j){return j<sp.k-1?j:(j>sp.k?j-1:null)});
    } else RE.br[sp.p].pts.splice(sp.k-1,1);
    RE.sel=null;reRender()});
  on('reDelOpt',function(){if(RE.ap<0)return;rePush();RE.br.splice(RE.ap,1);RE.ap=-1;RE.sel=null;RE.leg=null;reRender()});
  on('reStraight',function(){if(!RE.leg)return;rePush();delete RE.curve[RE.leg.j];reRender()});
  on('reSplit',function(){var lg=RE.leg;if(!lg)return;var P=rePath(lg.p),a=P[lg.j],b=P[lg.j+1];
    var m=[Math.round((a[0]+b[0])/2),Math.round((a[1]+b[1])/2)];if((m[0]===a[0]&&m[1]===a[1])||(m[0]===b[0]&&m[1]===b[1]))return;
    rePush();
    if(lg.p<0){RE.pts.splice(lg.j+1,0,m);RE.br.forEach(function(br){if(br.at>lg.j)br.at++});
      var ns={};Object.keys(RE.seg).forEach(function(j){j=+j;ns[j>lg.j?j+1:j]=RE.seg[j]});if(RE.seg[lg.j])ns[lg.j+1]=RE.seg[lg.j];RE.seg=ns;
      reShiftCurves(function(j){return j<lg.j?j:(j===lg.j?null:j+1)});}
    else RE.br[lg.p].pts.splice(lg.j,0,m);
    RE.leg={p:lg.p,j:lg.j+1};reRender()});
  ov.querySelectorAll('[data-re-ap]').forEach(function(b){b.onclick=function(){RE.ap=+b.getAttribute('data-re-ap');RE.sel=null;RE.leg=null;reRender()}});
  ov.querySelectorAll('[data-re-leg]').forEach(function(b){b.onclick=function(){var lg=RE.leg;if(!lg)return;rePush();reSetLegSt(lg.p,lg.j,b.getAttribute('data-re-leg'));reRender()}});
  ov.querySelectorAll('[data-re-whole]').forEach(function(b){b.onclick=function(){rePush();var st=b.getAttribute('data-re-whole');
    for(var j=0;j<RE.pts.length-1;j++)reSetLegSt(-1,j,st);RE.br.forEach(function(br,i){reSetLegSt(i,0,st)});reRender()}});
  ov.querySelectorAll('[data-re-head]').forEach(function(b){b.onclick=function(){rePush();var st=b.getAttribute('data-re-head');RE.head=st?{st:st,frac:RE.head&&RE.head.frac||0.5}:null;reRender()}});
  ov.querySelectorAll('[data-re-hfrac]').forEach(function(b){b.onclick=function(){if(!RE.head)return;rePush();RE.head.frac=parseFloat(b.getAttribute('data-re-hfrac'));reRender()}});
  ov.querySelectorAll('[data-re-width]').forEach(function(b){b.onclick=function(){RE.width=b.getAttribute('data-re-width');reRender()}});
  ov.querySelectorAll('[data-re-end]').forEach(function(b){b.onclick=function(){RE.end=b.getAttribute('data-re-end');reRender()}});
  ov.querySelectorAll('[data-re-load]').forEach(function(b){b.onclick=function(){var i=+b.getAttribute('data-re-load'),cr=customRoutes[i];if(!cr)return;RE.edit=i;reLoad(cr);reRender()}});
  on('reManage',function(){RE.manage=!RE.manage;RE.pick={};reRender()});
  on('rePickAll',function(){var all=Object.keys(RE.pick||{}).length===customRoutes.length;RE.pick={};if(!all)customRoutes.forEach(function(_,i){RE.pick[i]=1});reRender()});
  ov.querySelectorAll('[data-re-pick]').forEach(function(c){c.onchange=function(){var i=+c.getAttribute('data-re-pick');RE.pick=RE.pick||{};if(c.checked)RE.pick[i]=1;else delete RE.pick[i];reRender()}});
  on('reDelPicked',function(){var ids=Object.keys(RE.pick||{}).map(Number).sort(function(a,b){return b-a});if(!ids.length)return;
    if(!confirm('Delete '+ids.length+' saved route'+(ids.length>1?'s':'')+'? Plays that already use them keep their routes.'))return;
    var editName=RE.edit>=0&&customRoutes[RE.edit]?customRoutes[RE.edit]:null;
    ids.forEach(function(i){customRoutes.splice(i,1)});RE.edit=editName?customRoutes.indexOf(editName):-1;RE.pick={};
    if(!customRoutes.length)RE.manage=false;rebuildCustomRoutes();savePresets();reRender()});
  ov.querySelectorAll('[data-re-mv]').forEach(function(b){b.onclick=function(){var a=b.getAttribute('data-re-mv').split('_'),i=+a[0],j=i+(+a[1]);if(j<0||j>=customRoutes.length)return;
    var cur=RE.edit>=0?customRoutes[RE.edit]:null,t=customRoutes[i];customRoutes[i]=customRoutes[j];customRoutes[j]=t;
    var pk=RE.pick||{},pi=!!pk[i],pj=!!pk[j];delete pk[i];delete pk[j];if(pi)pk[j]=1;if(pj)pk[i]=1;
    RE.edit=cur?customRoutes.indexOf(cur):-1;rebuildCustomRoutes();savePresets();reRender()}});
  ov.querySelectorAll('[data-re-dup]').forEach(function(b){b.onclick=function(){var i=+b.getAttribute('data-re-dup'),cr=customRoutes[i];if(!cr)return;
    var cp=JSON.parse(JSON.stringify(cr)),base=cr.name.replace(/ \(copy( \d+)?\)$/,''),n=1,nm;
    do{nm=base+' (copy'+(n>1?' '+n:'')+')';n++}while(customRoutes.some(function(r){return r.name.toLowerCase()===nm.toLowerCase()}));
    cp.name=nm.slice(0,40);customRoutes.splice(i+1,0,cp);RE.pick={};rebuildCustomRoutes();savePresets();reRender()}});
  ov.querySelectorAll('[data-re-del]').forEach(function(b){b.onclick=function(){var i=+b.getAttribute('data-re-del'),cr=customRoutes[i];if(!cr)return;
    if(!confirm('Delete the saved route "'+cr.name+'"? Plays that already use it keep their route.'))return;
    customRoutes.splice(i,1);if(RE.edit===i)RE.edit=-1;else if(RE.edit>i)RE.edit--;rebuildCustomRoutes();savePresets();reRender()}});
  on('reSave',function(){
    var name=(RE.name||'').trim();
    if(!name){nm.focus();nm.classList.add('re-need');return}
    if(RE.pts.length<2){alert('Tap the grid to draw the route first.');return}
    var entry=reEntryFromYards(name);
    var at=RE.edit;
    if(at>=0){for(var jj=0;jj<customRoutes.length;jj++){if(jj!==at&&customRoutes[jj].name.toLowerCase()===name.toLowerCase()){alert('You already have a route named "'+customRoutes[jj].name+'". Pick another name.');nm.focus();return}}}
    if(at<0)for(var j=0;j<customRoutes.length;j++){if(customRoutes[j].name.toLowerCase()===name.toLowerCase()){at=j;break}}
    if(at>=0&&RE.edit<0&&!confirm('Replace your saved route "'+customRoutes[at].name+'"?'))return;
    if(at>=0)customRoutes[at]=entry;else{customRoutes.push(entry);at=customRoutes.length-1}
    RE.edit=at;rebuildCustomRoutes();savePresets();
    if(typeof jbTrack==='function')jbTrack('route_saved',{options:(entry.br||[]).length});
    if(RE.player){
      var card=cards[activeIdx],pSrc=RE.side==='def'?getCurDefPlayers(card):getCurOffPlayers(card),pp=pSrc[RE.player];
      if(pp){pushUndo();jbApplySavedRoute(card,RE.player,pp,entry,false)}
      reClose();render();return;
    }
    reRender();
  });
}
// ===== BLOCKING SCHEME BUILDER =====
// Build the whole offensive line's blocks at once on a yard grid, save the scheme, and put it on any
// card with one tap. Paths are stored per lineman as yard offsets from his own spot (x = toward the
// offense's right, y = upfield), drawn as if the offense is going up the screen; applying a scheme
// turns them into each lineman's hand-drawn route (block bar at the end by default).
var customSchemes=[],customConcepts=[],customCoverages=[];
var SB_OL=['LT','LG','C','RG','RT'];
var SB={open:false,paths:{},st:{},br:{},abr:-1,sel:['C'],pt:null,side:'R',name:'',edit:-1,hist:[],slots:{},defs:[],showDef:true,card:false};
var SB_S=40,SB_X0=-9,SB_X1=9,SB_Y0=-4,SB_Y1=8;
function sbX(x){return (x-SB_X0)*SB_S}
function sbY(y){return (SB_Y1-y)*SB_S}
function sbSnap(v){return Math.round(v*2)/2}
// Quick blocks for one lineman, drawn for a play going right (s = -1 mirrors them for a play going left).
function sbQuick(kind,s){
  var Q={
    drive:[[0,1.5]],
    reach:[[0.9*s,0.4],[1.6*s,1.4]],
    zone:[[0.7*s,0.5],[1.1*s,1.8]],
    down:[[-0.9*s,0.5],[-1.5*s,1.1]],
    combo:[[0.6*s,0.8]], // the climb to the linebacker is a branch off this point
    pull:[[0,-1],[3.5*s,-1.3],[5*s,-0.4],[5.5*s,1.1]],
    kick:[[0,-0.9],[4*s,-1],[5.5*s,0.2]],
    hinge:[[-0.7*s,-0.8]],
    pass:[[0,-1.5]]
  };
  return (Q[kind]||[]).map(function(p){return p.slice()});
}
// Whole-line starters (play going right; mirrored for left).
function sbStarter(kind,s){
  var r={};
  var all=function(q){SB_OL.forEach(function(k){r[k]=sbQuick(q,s)})};
  var ps=s>0?['RT','RG','C']:['LT','LG','C'],bsG=s>0?'LG':'RG',bsT=s>0?'LT':'RT';
  if(kind==='iz')all('zone');
  else if(kind==='oz')all('reach');
  else if(kind==='drive')all('drive');
  else if(kind==='pass')all('pass');
  else if(kind==='power'){ps.forEach(function(k){r[k]=sbQuick('down',s)});r[bsG]=[[0,-1],[4.5*s,-1.3],[6*s,-0.4],[6.5*s,1.2]];r[bsT]=sbQuick('hinge',s)}
  else if(kind==='counter'){ps.forEach(function(k){r[k]=sbQuick('down',s)});r[bsG]=[[0,-0.9],[5*s,-1],[6.6*s,0.2]];r[bsT]=[[0,-1.3],[5*s,-1.6],[6.2*s,-0.3],[6.2*s,1.8]]}
  return r;
}
function sbReset(){SB.paths={};SB.st={};SB.br={};SB.abr=-1;SB.sel=['C'];SB.pt=null;SB.side='R';SB.name='';SB.edit=-1;SB.hist=[]}
function sbStOf(k){return SB.st[k]||{style:'solid',end:'block'}}
function sbPush(){SB.hist.push(JSON.stringify({p:SB.paths,s:SB.st,b:SB.br,a:SB.abr,side:SB.side}));if(SB.hist.length>80)SB.hist.shift()}
function sbPop(){if(!SB.hist.length)return;var h=JSON.parse(SB.hist.pop());SB.paths=h.p;SB.st=h.s;SB.br=h.b||{};SB.abr=h.a==null?-1:h.a;SB.side=h.side;SB.pt=null}
// Read the line (and the defense, for reference) off a card, in yards from the center.
function sbOffUp(card){
  var off=getCurOffPlayers(card),def=getCurDefPlayers(card),c=off.C;if(!c)return true;
  var ys=Object.keys(def||{}).map(function(k){return def[k].y});
  if(ys.length){var avg=ys.reduce(function(a,b){return a+b},0)/ys.length;return avg<c.y}
  return c.y>FH/2;
}
function sbFromCard(card){
  var off=getCurOffPlayers(card),c=off&&off.C,up=sbOffUp(card),sx=1,xp=jbXpy(); // left/right stay as on screen in both views, like formation names
  SB.slots={};SB.defs=[];
  SB_OL.forEach(function(k,i){SB.slots[k]=c&&off[k]?sbSnap((off[k].x-c.x)/xp*sx):(i-2)*1.5});
  if(!c)return;
  var def=getCurDefPlayers(card)||{};
  Object.keys(def).forEach(function(k){var d=def[k],dx=(d.x-c.x)/xp*sx,dy=(c.y-d.y)/YPX*(up?1:-1);
    if(dx>=SB_X0+0.5&&dx<=SB_X1-0.5&&dy>=0&&dy<=SB_Y1-0.5)SB.defs.push({l:(card.cl&&card.cl[k])||d.l||k,x:dx,y:dy})});
  // Blocks already drawn for the line come in so they can be edited.
  SB_OL.forEach(function(k){
    var rp=card.routePts&&card.routePts[k];if(!(card.asgn&&card.asgn[k]==='custom'&&rp&&rp.length>=2&&off[k]))return;
    SB.paths[k]=rp.slice(1).map(function(p){return [sbSnap((p.x-rp[0].x)/xp*sx),sbSnap((rp[0].y-p.y)/YPX*(up?1:-1))]});
    var rs=card.routeStyle&&card.routeStyle[k];SB.st[k]={style:(rs&&rs.style)||'solid',end:(rs&&rs.end)||'block'};
    // Branch blocks that come off this lineman's block.
    (card[getCurLinesKey()]||[]).forEach(function(ln){
      if(ln.crFor!=='o_'+k||!ln.branchOf||!ln.pts||ln.pts.length<2)return;
      var at=1,bd=1e9;for(var q=1;q<rp.length;q++){var d=Math.hypot(rp[q].x-ln.pts[0].x,rp[q].y-ln.pts[0].y);if(d<bd){bd=d;at=q}}
      if(!SB.br[k])SB.br[k]=[];
      SB.br[k].push({at:at,pts:ln.pts.slice(1).map(function(p){return [sbSnap((p.x-rp[0].x)/xp*sx),sbSnap((rp[0].y-p.y)/YPX*(up?1:-1))]}),style:ln.dashed?'dashed':'solid',end:ln.style==='arrow'?'arrow':ln.style==='block'?'block':'none'});
    });
  });
}
function sbOpen(o){
  o=o||{};SB.open=true;sbReset();SB.card=!!o.card;SB.slots={};SB.defs=[];
  SB_OL.forEach(function(k,i){SB.slots[k]=(i-2)*1.5});
  if(o.card){try{sbFromCard(cards[activeIdx])}catch(e){}}
  if(o.edit!=null&&customSchemes[o.edit])sbLoad(o.edit);
  var ov=document.getElementById('sbOv');
  if(!ov){ov=document.createElement('div');ov.id='sbOv';ov.className='re-ov';document.body.appendChild(ov)}
  ov.style.display='flex';sbRender();
  if(typeof jbTrack==='function')jbTrack('scheme_builder_opened',{card:SB.card});
}
function sbClose(){SB.open=false;var ov=document.getElementById('sbOv');if(ov)ov.style.display='none'}
function sbLoad(i){var e=customSchemes[i];if(!e)return;SB.edit=i;SB.name=e.name;SB.side=e.side||'R';SB.paths={};SB.st={};SB.br={};
  SB_OL.forEach(function(k){var o=e.ol&&e.ol[k];if(o&&o.pts&&o.pts.length){SB.paths[k]=o.pts.map(function(p){return p.slice()});SB.st[k]={style:o.style||'solid',end:o.end||'block'};if(o.br&&o.br.length)SB.br[k]=JSON.parse(JSON.stringify(o.br))}});SB.br=SB.br||{};SB.abr=-1;SB.pt=null;SB.hist=[]}
function sbEntry(name){var e={name:name,side:SB.side,ol:{}};SB_OL.forEach(function(k){var P=SB.paths[k];if(P&&P.length){var st=sbStOf(k);e.ol[k]={pts:P.map(function(p){return p.slice()}),style:st.style,end:st.end};
  var B=(SB.br[k]||[]).filter(function(b){return b.pts&&b.pts.length&&b.at>=1&&b.at<=P.length});if(B.length)e.ol[k].br=JSON.parse(JSON.stringify(B))}});return e}
// Mirror the whole scheme: paths flip left/right and swap between LT/RT and LG/RG.
function sbMirrorPaths(paths,st,br){
  var sw={LT:'RT',RT:'LT',LG:'RG',RG:'LG',C:'C'},np={},ns={},nb={};
  Object.keys(paths).forEach(function(k){np[sw[k]]=paths[k].map(function(p){return [-p[0],p[1]]})});
  Object.keys(st||{}).forEach(function(k){ns[sw[k]]=st[k]});
  Object.keys(br||{}).forEach(function(k){nb[sw[k]]=br[k].map(function(b){return {at:b.at,style:b.style,end:b.end,pts:b.pts.map(function(p){return [-p[0],p[1]]})}})});
  return {paths:np,st:ns,br:nb};
}
// Put a scheme on a card's offensive line (flip = mirror it for the other side).
function jbApplyScheme(card,e,flip){
  var off=getCurOffPlayers(card);if(!off||!off.C)return false;
  var ol=e.ol||{};
  if(flip){var m=sbMirrorPaths(Object.keys(ol).reduce(function(a,k){a[k]=ol[k].pts;return a},{}),Object.keys(ol).reduce(function(a,k){a[k]=ol[k];return a},{}),Object.keys(ol).reduce(function(a,k){if(ol[k].br)a[k]=ol[k].br;return a},{}));
    var nol={};Object.keys(m.paths).forEach(function(k){nol[k]={pts:m.paths[k],style:m.st[k].style,end:m.st[k].end};if(m.br[k])nol[k].br=m.br[k]});ol=nol}
  var up=sbOffUp(card),sx=1,sy=up?1:-1,xp=jbXpy();
  ['routePts','routeStyle','routeSegStyle','routeCurves','crSrc'].forEach(function(f){if(!card[f])card[f]={}});
  var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
  card[lk]=card[lk].filter(function(ln){return !(ln.crFor&&SB_OL.some(function(k){return ln.crFor==='o_'+k}))});
  SB_OL.forEach(function(k){
    var p=off[k];if(!p)return;
    delete card.routeSegStyle[k];delete card.routeCurves[k];delete card.crSrc[k];
    var o=ol[k];
    if(!o||!o.pts||!o.pts.length){if(card.asgn[k]&&(card.asgn[k]==='custom'||(ROUTES[card.asgn[k]]&&ROUTES[card.asgn[k]].t==='block'))){delete card.asgn[k];delete card.routePts[k];delete card.routeStyle[k]}return}
    var pts=[{x:p.x,y:p.y}];o.pts.forEach(function(q){pts.push({x:p.x+q[0]*xp*sx,y:p.y-q[1]*YPX*sy})});
    card.routePts[k]=pts;card.asgn[k]='custom';card.routeStyle[k]={style:o.style||'solid',end:o.end||'block'};
    // Branches: their own lines, attached to this lineman's block at the point they come off of.
    if(o.br&&o.br.length){
      var tot=polylineLength(pts),cum=[0];for(var q=1;q<pts.length;q++)cum.push(cum[q-1]+Math.hypot(pts[q].x-pts[q-1].x,pts[q].y-pts[q-1].y));
      o.br.forEach(function(b){
        if(!b.pts||!b.pts.length||b.at<1||b.at>=pts.length)return;
        var lp=[{x:pts[b.at].x,y:pts[b.at].y}];b.pts.forEach(function(q2){lp.push({x:p.x+q2[0]*xp*sx,y:p.y-q2[1]*YPX*sy})});
        var en=b.end||'block';
        card[lk].push({pts:lp,color:'#000000',width:2.5,style:en==='arrow'?'arrow':en==='block'?'block':'line',dashed:b.style==='dashed',crFor:'o_'+k,branchOf:'A:o_'+k,bf:tot?cum[b.at]/tot:0});
      });
    }
  });
  card.schemeSrc=e.name||'';
  if(typeof jbTrack==='function')jbTrack('scheme_applied',{flip:!!flip});
  return true;
}
function sbClearCard(card){
  var off=getCurOffPlayers(card)||{};
  SB_OL.forEach(function(k){if(!off[k])return;var a=card.asgn[k];if(a&&(a==='custom'||(ROUTES[a]&&ROUTES[a].t==='block'))){delete card.asgn[k];if(card.routePts)delete card.routePts[k];if(card.routeStyle)delete card.routeStyle[k];if(card.routeSegStyle)delete card.routeSegStyle[k];if(card.routeCurves)delete card.routeCurves[k]}});
  var lk=getCurLinesKey();if(card[lk])card[lk]=card[lk].filter(function(ln){return !(ln.crFor&&SB_OL.some(function(k){return ln.crFor==='o_'+k}))});
  delete card.schemeSrc;
}
function sbBrPts(k,b){var P=sbPathPts(k),x0=SB.slots[k]||0,A=P[b.at]||P[P.length-1],out=[A];b.pts.forEach(function(p){out.push([x0+p[0],p[1]])});return out}
function sbEndBar(a,b,cls){var ang=Math.atan2(-(b[1]-a[1]),b[0]-a[0]),nx=-Math.sin(ang)*12,ny=Math.cos(ang)*12;return '<line x1="'+(sbX(b[0])+nx)+'" y1="'+(sbY(b[1])+ny)+'" x2="'+(sbX(b[0])-nx)+'" y2="'+(sbY(b[1])-ny)+'" class="'+cls+'" style="stroke-width:4"/>'}
function sbPolyEl(P,st,on,act){var d='';P.forEach(function(p,i){d+=(i?' L ':'M ')+sbX(p[0])+' '+sbY(p[1])});var cls='re-route'+(on?' sb-on':'')+(act?' sb-act':'');
  var s='<path d="'+d+'" fill="none" class="'+cls+'" style="stroke-width:4"'+(st.style==='dashed'?' stroke-dasharray="10,7"':'')+(st.end==='arrow'?' marker-end="url(#'+(on?'sbArrS':'sbArr')+')"':'')+'/>';
  if(st.end==='block'&&P.length>1)s+=sbEndBar(P[P.length-2],P[P.length-1],cls);return s}
// The branch a grid tap adds to for lineman k (the one coming off point SB.abr), or null.
function sbActBr(k){if(SB.abr<0)return null;var L=SB.br[k]||[];for(var i=L.length-1;i>=0;i--)if(L[i].at===SB.abr)return L[i];return null}
function sbPathPts(k){var x0=SB.slots[k]||0,out=[[x0,0]];(SB.paths[k]||[]).forEach(function(p){out.push([x0+p[0],p[1]])});return out}
function sbSvg(){
  var W=(SB_X1-SB_X0)*SB_S,H=(SB_Y1-SB_Y0)*SB_S,s='<svg id="sbSvg" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="xMidYMid meet" aria-label="Blocking scheme grid">';
  s+='<defs><marker id="sbArr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path class="re-arrhd" d="M0,0 L10,5 L0,10 z" fill="#f2f1ed"/></marker>';
  s+='<marker id="sbArrS" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8b5cf6"/></marker></defs>';
  s+='<rect class="re-bgr" width="'+W+'" height="'+H+'" fill="#1f1f1d"/>';
  for(var x=SB_X0;x<=SB_X1;x++)s+='<line x1="'+sbX(x)+'" y1="0" x2="'+sbX(x)+'" y2="'+H+'" class="re-g1"/>';
  for(var y=SB_Y0;y<=SB_Y1;y++){s+='<line x1="0" y1="'+sbY(y)+'" x2="'+W+'" y2="'+sbY(y)+'" class="'+(y===0?'re-los':(y%5===0?'re-g5':'re-g1'))+'"/>';if(y!==0)s+='<text x="6" y="'+(sbY(y)-4)+'" class="re-ylab">'+(y>0?y:y)+'</text>'}
  s+='<text x="'+(W-8)+'" y="'+(sbY(SB_Y1)+16)+'" text-anchor="end" class="re-side">PLAY SIDE: '+(SB.side==='R'?'RIGHT &rarr;':'&larr; LEFT')+'</text>';
  if(SB.showDef)SB.defs.forEach(function(d){s+='<text x="'+sbX(d.x)+'" y="'+(sbY(d.y)+6)+'" text-anchor="middle" class="sb-def">'+esc(String(d.l)).slice(0,3)+'</text>'});
  // block paths
  SB_OL.forEach(function(k){
    var P=sbPathPts(k),on=SB.sel.indexOf(k)>=0;
    if(P.length>=2)s+=sbPolyEl(P,sbStOf(k),on,false);
    (SB.br[k]||[]).forEach(function(b){if(b.pts&&b.pts.length)s+=sbPolyEl(sbBrPts(k,b),{style:b.style||'solid',end:b.end||'block'},on,on&&b.at===SB.abr)});
  });
  // linemen
  SB_OL.forEach(function(k){
    var cx=sbX(SB.slots[k]||0),cy=sbY(0)+4,on=SB.sel.indexOf(k)>=0;
    s+=k==='C'?'<rect x="'+(cx-15)+'" y="'+(cy-15)+'" width="30" height="30" rx="3" class="sb-ol'+(on?' on':'')+'" data-sbol="'+k+'"/>':'<ellipse cx="'+cx+'" cy="'+cy+'" rx="18" ry="14" class="sb-ol'+(on?' on':'')+'" data-sbol="'+k+'"/>';
    s+='<text x="'+cx+'" y="'+(cy+4)+'" text-anchor="middle" class="sb-oll">'+k+'</text>';
  });
  // point handles for the selected linemen
  SB.sel.forEach(function(k){var P=sbPathPts(k);
    (SB.br[k]||[]).forEach(function(b,bi){var BP=sbBrPts(k,b);for(var j=1;j<BP.length;j++){var sel=SB.pt&&SB.pt.k===k&&SB.pt.b===bi&&SB.pt.j===j-1;
      s+='<circle cx="'+sbX(BP[j][0])+'" cy="'+sbY(BP[j][1])+'" r="'+(sel?9:7)+'" class="re-pt re-opt'+(sel?' sel':'')+'" data-sbbp="'+k+'_'+bi+'_'+(j-1)+'"/>'}});
    for(var i=1;i<P.length;i++){var sel=SB.pt&&SB.pt.k===k&&SB.pt.b==null&&SB.pt.i===i-1,isA=SB.abr===i;
    if(isA)s+='<circle cx="'+sbX(P[i][0])+'" cy="'+sbY(P[i][1])+'" r="14" fill="none" stroke="#22c55e" stroke-width="3"/>';
    s+='<circle cx="'+sbX(P[i][0])+'" cy="'+sbY(P[i][1])+'" r="'+(sel?10:8)+'" class="re-pt'+(sel?' sel':'')+'" data-sbpt="'+k+'_'+(i-1)+'"/>'}});
  return s+'</svg>';
}
function sbThumb(e){
  var paths=[];SB_OL.forEach(function(k,i){var o=e.ol&&e.ol[k],x0=(i-2)*1.5,P=[[x0,0]];if(o&&o.pts)o.pts.forEach(function(p){P.push([x0+p[0],p[1]])});paths.push(P)});
  var out='<svg class="re-th" viewBox="0 0 30 30" aria-hidden="true">';
  SB_OL.forEach(function(k,i){var o=e.ol&&e.ol[k];if(!o||!o.br)return;var x0=(i-2)*1.5,P=paths[i];o.br.forEach(function(b){if(!b.pts||!P[b.at])return;var Q=[P[b.at]];b.pts.forEach(function(p){Q.push([x0+p[0],p[1]])});paths.push(Q)})});
  paths.forEach(function(P,pi){var d='';P.forEach(function(p,i){d+=(i?'L':'M')+(15+p[0]*1.6).toFixed(1)+' '+(19-p[1]*1.6).toFixed(1)});if(pi<5)out+='<circle cx="'+(15+P[0][0]*1.6).toFixed(1)+'" cy="19" r="1.3" fill="#a9a8a2"/>';if(P.length>1)out+='<path d="'+d+'" fill="none" stroke="'+(pi<5?'#f2f1ed':'#c9b6ff')+'" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'});
  return out+'</svg>';
}
function sbRender(){
  var ov=document.getElementById('sbOv');if(!ov)return;
  var h='<div class="re-box" role="dialog" aria-label="Blocking scheme builder"><div class="re-top"><div class="re-ttl">Blocking schemes</div>';
  h+='<input id="sbName" class="re-in" maxlength="30" placeholder="Scheme name (e.g. Power Rt)" value="'+esc(SB.name)+'"/>';
  h+='<button class="re-b" id="sbSave">'+(SB.edit>=0?'Save changes':'Save scheme')+'</button>';
  if(SB.card)h+='<button class="re-save" id="sbUse">Put on this card</button>';
  h+='<button class="re-x" id="sbClose" aria-label="Close">&#x2715;</button></div>';
  h+='<div class="re-body"><div class="re-side-panel">';
  h+='<div class="re-h">Play side</div><div class="re-row"><button class="re-b'+(SB.side==='L'?' on':'')+'" data-sbside="L">&larr; Left</button><button class="re-b'+(SB.side==='R'?' on':'')+'" data-sbside="R">Right &rarr;</button></div>';
  h+='<p class="re-p">Switching sides mirrors the whole scheme.</p>';
  h+='<div class="re-h">Linemen</div><div class="re-row">';
  SB_OL.forEach(function(k){h+='<button class="re-b sb-k'+(SB.sel.indexOf(k)>=0?' on':'')+'" data-sbsel="'+k+'">'+k+'</button>'});
  h+='<button class="re-b'+(SB.sel.length===5?' on':'')+'" data-sbsel="all">All</button></div>';
  h+='<p class="re-p">Tap linemen to pick who you&rsquo;re editing (tap more than one to edit them together). Tap the grid to add the next step for '+(SB.sel.length===1?'<b>'+SB.sel[0]+'</b>':'<b>all '+SB.sel.length+' picked</b>, the same move for each')+'. Drag a point to move it. Points snap to half yards.</p>';
  h+='<div class="re-row">'+reIB('','id="sbUndo"'+(SB.hist.length?'':' disabled'),'undo','Undo')+'<button class="re-b" id="sbClrSel"'+(SB.sel.length?'':' disabled')+'>Clear '+(SB.sel.length===5?'all':SB.sel.join(', '))+'</button></div>';
  if(SB.abr>=0){
    h+='<div class="re-h">Drawing a branch</div><p class="re-p">Taps add to the branch coming off point '+SB.abr+' of '+(SB.sel.length===1?'<b>'+SB.sel[0]+'</b>&rsquo;s block':'each picked lineman&rsquo;s block')+'.</p>';
    h+='<div class="re-row"><button class="re-b on" id="sbMain">Done with branch</button><button class="re-b re-danger" id="sbDelBr">Delete branch</button></div>';
  }
  if(SB.pt){
    h+='<div class="re-row">';
    if(SB.pt.b==null&&SB.abr<0)h+='<button class="re-b on" id="sbBranch">+ Branch from here</button>';
    h+='<button class="re-b re-danger" id="sbDelPt">Delete point</button></div>';
    if(SB.pt.b==null&&SB.abr<0)h+='<p class="re-p">A branch is a second block off this point, like a double team that climbs to a linebacker.</p>';
  }
  h+='<div class="re-h">Quick blocks'+(SB.sel.length?' ('+(SB.sel.length===5?'all':SB.sel.join(', '))+')':'')+'</div><div class="re-row">';
  [['drive','Drive'],['reach','Reach'],['zone','Zone'],['down','Down'],['combo','Combo'],['pull','Pull'],['kick','Kick out'],['hinge','Hinge'],['pass','Pass set']].forEach(function(o){h+='<button class="re-b" data-sbq="'+o[0]+'"'+(SB.sel.length?'':' disabled')+'>'+o[1]+'</button>'});
  h+='</div><p class="re-p">Quick blocks go toward the play side. Then drag the points to fit your rules.</p>';
  h+='<div class="re-h">Starter schemes (whole line)</div><div class="re-row">';
  [['iz','Inside zone'],['oz','Outside zone'],['power','Power'],['counter','Counter'],['pass','Pass pro'],['drive','Drive']].forEach(function(o){h+='<button class="re-b" data-sbstart="'+o[0]+'">'+o[1]+'</button>'});
  h+='</div>';
  var st0=SB.sel.length?sbStOf(SB.sel[0]):{style:'solid',end:'block'};
  if(SB.abr>=0){var ab0=null;SB.sel.some(function(k){ab0=sbActBr(k);return !!ab0});if(ab0)st0={style:ab0.style||'solid',end:ab0.end||'block'}}
  h+='<div class="re-h">Line'+(SB.abr>=0?' (branch)':SB.sel.length?' ('+(SB.sel.length===5?'all':SB.sel.join(', '))+')':'')+'</div><div class="re-row">';
  [['solid','Solid'],['dashed','Dashed']].forEach(function(o){h+=reIB(st0.style===o[0]?' on':'','data-sbst="'+o[0]+'"'+(SB.sel.length?'':' disabled'),o[0],o[1])});
  h+='</div><div class="re-row">';
  [['block','Bar'],['arrow','Arrow'],['none','No end']].forEach(function(o){h+=reIB(st0.end===o[0]?' on':'','data-sbend="'+o[0]+'"'+(SB.sel.length?'':' disabled'),o[0],o[1])});
  h+='</div>';
  if(SB.defs.length)h+='<div class="re-h">Defense</div><div class="re-row"><button class="re-b'+(SB.showDef?' on':'')+'" id="sbDef" aria-pressed="'+(SB.showDef?'true':'false')+'">Show the card&rsquo;s defense</button></div>';
  h+='<div class="re-h">My schemes</div>';
  if(!customSchemes.length)h+='<p class="re-p">Nothing saved yet.</p>';
  customSchemes.forEach(function(e,i){
    h+='<div class="re-item'+(SB.edit===i?' on':'')+'"><button class="re-load" data-sbload="'+i+'">'+sbThumb(e)+'<span class="re-nm">'+esc(e.name)+'</span></button>';
    h+='<button class="re-mv" data-sbmv="'+i+'_-1"'+(i?'':' disabled')+' aria-label="Move '+esc(e.name)+' up">&#x2191;</button><button class="re-mv" data-sbmv="'+i+'_1"'+(i<customSchemes.length-1?'':' disabled')+' aria-label="Move '+esc(e.name)+' down">&#x2193;</button>';
    h+='<button class="re-del" data-sbdel="'+i+'" aria-label="Delete '+esc(e.name)+'">&#x2715;</button></div>';
  });
  h+='<button class="re-b re-new" id="sbNew">+ New scheme</button>';
  h+='</div><div class="re-canvas" id="sbCanvas">'+sbSvg()+'</div></div></div>';
  ov.innerHTML=h;sbBind();
}
function sbRedraw(){var svg=document.getElementById('sbSvg');if(!svg)return;svg.innerHTML=sbSvg().replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'')}
function sbSvgPt(svg,e){var p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;var q=p.matrixTransform(svg.getScreenCTM().inverse());
  return [Math.max(SB_X0,Math.min(SB_X1,sbSnap(q.x/SB_S+SB_X0))),Math.max(SB_Y0,Math.min(SB_Y1,sbSnap(SB_Y1-q.y/SB_S)))]}
function sbBind(){
  var ov=document.getElementById('sbOv'),$=function(id){return document.getElementById(id)},on=function(id,f){var el=$(id);if(el)el.onclick=f};
  var nm=$('sbName');nm.oninput=function(){SB.name=nm.value;nm.classList.remove('re-need')};
  on('sbClose',sbClose);
  on('sbUndo',function(){sbPop();sbRender()});
  on('sbClrSel',function(){sbPush();SB.sel.forEach(function(k){delete SB.paths[k];delete SB.br[k]});SB.pt=null;SB.abr=-1;sbRender()});
  on('sbDelPt',function(){if(!SB.pt)return;sbPush();var k=SB.pt.k;
    if(SB.pt.b!=null){var B=SB.br[k]&&SB.br[k][SB.pt.b];if(B){B.pts.splice(SB.pt.j,1);if(!B.pts.length)SB.br[k].splice(SB.pt.b,1);if(SB.br[k]&&!SB.br[k].length)delete SB.br[k]}}
    else{var P=SB.paths[k],at=SB.pt.i+1;if(P){P.splice(SB.pt.i,1);if(!P.length)delete SB.paths[k]}
      if(SB.br[k]){SB.br[k]=SB.br[k].filter(function(b){return b.at!==at}).map(function(b){if(b.at>at)b.at--;return b});if(!SB.br[k].length)delete SB.br[k]}
      if(SB.abr===at)SB.abr=-1}
    SB.pt=null;sbRender()});
  on('sbDef',function(){SB.showDef=!SB.showDef;sbRender()});
  on('sbNew',function(){var keep={slots:SB.slots,defs:SB.defs,card:SB.card};sbReset();SB.abr=-1;SB.slots=keep.slots;SB.defs=keep.defs;SB.card=keep.card;sbRender()});
  ov.querySelectorAll('[data-sbside]').forEach(function(b){b.onclick=function(){var v=b.getAttribute('data-sbside');if(v===SB.side)return;sbPush();
    var m=sbMirrorPaths(SB.paths,SB.st,SB.br);SB.paths=m.paths;SB.st=m.st;SB.br=m.br;SB.side=v;
    var sw={LT:'RT',RT:'LT',LG:'RG',RG:'LG',C:'C'};SB.sel=SB.sel.map(function(k){return sw[k]});SB.pt=null;sbRender()}});
  ov.querySelectorAll('[data-sbsel]').forEach(function(b){b.onclick=function(){var k=b.getAttribute('data-sbsel');
    if(k==='all')SB.sel=SB.sel.length===5?['C']:SB_OL.slice();
    else{var i=SB.sel.indexOf(k);if(i>=0){if(SB.sel.length>1)SB.sel.splice(i,1)}else SB.sel.push(k);SB.sel=SB_OL.filter(function(x){return SB.sel.indexOf(x)>=0})}
    SB.pt=null;SB.abr=-1;sbRender()}});
  var s=SB.side==='R'?1:-1;
  ov.querySelectorAll('[data-sbq]').forEach(function(b){b.onclick=function(){if(!SB.sel.length)return;sbPush();var q=b.getAttribute('data-sbq');
    SB.sel.forEach(function(k){SB.paths[k]=sbQuick(q,s);delete SB.br[k];
      // Combo: double-team the down lineman, then a branch that climbs to the linebacker.
      if(q==='combo')SB.br[k]=[{at:1,pts:[[1.2*s,3.4]],style:'solid',end:'block'}]});
    SB.pt=null;SB.abr=-1;sbRender()}});
  ov.querySelectorAll('[data-sbstart]').forEach(function(b){b.onclick=function(){sbPush();SB.paths=sbStarter(b.getAttribute('data-sbstart'),s);SB.st={};SB.br={};SB.abr=-1;SB.sel=SB_OL.slice();SB.pt=null;
    if(!SB.name.trim()){var lab=b.textContent;SB.name=lab+' '+(SB.side==='R'?'Rt':'Lt')}sbRender()}});
  ov.querySelectorAll('[data-sbst]').forEach(function(b){b.onclick=function(){sbPush();var v=b.getAttribute('data-sbst');SB.sel.forEach(function(k){if(SB.abr>=0){var ab=sbActBr(k);if(ab)ab.style=v;return}var st=sbStOf(k);SB.st[k]={style:v,end:st.end}});sbRender()}});
  ov.querySelectorAll('[data-sbend]').forEach(function(b){b.onclick=function(){sbPush();var v=b.getAttribute('data-sbend');SB.sel.forEach(function(k){if(SB.abr>=0){var ab=sbActBr(k);if(ab)ab.end=v;return}var st=sbStOf(k);SB.st[k]={style:st.style,end:v}});sbRender()}});
  on('sbBranch',function(){if(!SB.pt||SB.pt.b!=null)return;SB.abr=SB.pt.i+1;SB.pt=null;sbRender()});
  on('sbMain',function(){SB.abr=-1;SB.pt=null;sbRender()});
  on('sbDelBr',function(){sbPush();var at=SB.abr;SB.sel.forEach(function(k){if(SB.br[k]){SB.br[k]=SB.br[k].filter(function(b){return b.at!==at});if(!SB.br[k].length)delete SB.br[k]}});SB.abr=-1;SB.pt=null;sbRender()});
  ov.querySelectorAll('[data-sbload]').forEach(function(b){b.onclick=function(){sbLoad(+b.getAttribute('data-sbload'));SB.sel=SB_OL.slice();sbRender()}});
  ov.querySelectorAll('[data-sbmv]').forEach(function(b){b.onclick=function(){var a=b.getAttribute('data-sbmv').split('_'),i=+a[0],j=i+(+a[1]);if(j<0||j>=customSchemes.length)return;
    var t=customSchemes[i];customSchemes[i]=customSchemes[j];customSchemes[j]=t;if(SB.edit===i)SB.edit=j;else if(SB.edit===j)SB.edit=i;savePresets();sbRender()}});
  ov.querySelectorAll('[data-sbdel]').forEach(function(b){b.onclick=function(){var i=+b.getAttribute('data-sbdel'),e=customSchemes[i];if(!e)return;
    if(!confirm('Delete the saved scheme "'+e.name+'"? Cards that already use it keep their blocks.'))return;
    customSchemes.splice(i,1);if(SB.edit===i)SB.edit=-1;else if(SB.edit>i)SB.edit--;savePresets();sbRender()}});
  var save=function(){
    var name=(SB.name||'').trim();
    if(!name){nm.focus();nm.classList.add('re-need');return null}
    if(!Object.keys(SB.paths).length){alert('Draw at least one block first.');return null}
    var e=sbEntry(name.slice(0,40)),at=SB.edit;
    for(var j=0;j<customSchemes.length;j++){if(j!==at&&customSchemes[j].name.toLowerCase()===name.toLowerCase()){if(at>=0){alert('You already have a scheme named "'+customSchemes[j].name+'". Pick another name.');nm.focus();return null}if(!confirm('Replace your saved scheme "'+customSchemes[j].name+'"?'))return null;at=j;break}}
    if(at>=0)customSchemes[at]=e;else{customSchemes.push(e);at=customSchemes.length-1}
    SB.edit=at;savePresets();if(typeof jbTrack==='function')jbTrack('scheme_saved',{});return e;
  };
  on('sbSave',function(){if(save()){showToast('Scheme saved');sbRender()}});
  on('sbUse',function(){
    if(!Object.keys(SB.paths).length){alert('Draw at least one block first.');return}
    var e=(SB.name||'').trim()?save():sbEntry('');if(!e)return;
    var card=cards[activeIdx];pushUndo();jbApplyScheme(card,e,false);sbClose();render();
  });
  // canvas: tap to add a step, drag points, tap a lineman to pick him
  var svg=$('sbSvg'),drag=null,moved=false;
  svg.addEventListener('pointerdown',function(e){
    var t=e.target,pk=t.getAttribute&&t.getAttribute('data-sbpt'),bp=t.getAttribute&&t.getAttribute('data-sbbp'),ol=t.getAttribute&&t.getAttribute('data-sbol');
    if(bp){var c=bp.split('_');SB.pt={k:c[0],b:+c[1],j:+c[2]};sbPush();drag={k:c[0],b:+c[1],j:+c[2]};moved=false;svg.setPointerCapture(e.pointerId);sbRedraw();e.preventDefault();return}
    if(pk){var a=pk.split('_');SB.pt={k:a[0],i:+a[1]};sbPush();drag={k:a[0],i:+a[1]};moved=false;svg.setPointerCapture(e.pointerId);sbRedraw();e.preventDefault();return}
    if(ol){if(e.shiftKey||e.metaKey||e.ctrlKey){var ix=SB.sel.indexOf(ol);if(ix>=0){if(SB.sel.length>1)SB.sel.splice(ix,1)}else SB.sel.push(ol)}else SB.sel=[ol];
      SB.sel=SB_OL.filter(function(x){return SB.sel.indexOf(x)>=0});SB.pt=null;sbRender();return}
    if(!SB.sel.length)return;
    var p=sbSvgPt(svg,e);
    if(SB.abr>=0){
      // Drawing a branch: each picked lineman with a point there gets the same step on his branch.
      var lastOf=function(k){var P=sbPathPts(k);if(!P[SB.abr])return null;var B=sbActBr(k);if(!B)return P[SB.abr];var BP=sbBrPts(k,B);return BP[BP.length-1]};
      var ref=null;for(var r0=0;r0<SB.sel.length&&!ref;r0++)ref=lastOf(SB.sel[r0]);if(!ref)return;
      var bdx=p[0]-ref[0],bdy=p[1]-ref[1];if(!bdx&&!bdy)return;
      sbPush();
      SB.sel.forEach(function(k){var L=lastOf(k);if(!L)return;var x0=SB.slots[k]||0,B=sbActBr(k);
        if(!B){B={at:SB.abr,pts:[],style:'solid',end:'block'};if(!SB.br[k])SB.br[k]=[];SB.br[k].push(B)}
        B.pts.push([sbSnap(L[0]+bdx-x0),sbSnap(L[1]+bdy)])});
      SB.pt=null;sbRender();return;
    }
    var k0=SB.sel[0],P0=sbPathPts(k0),last=P0[P0.length-1],dx=p[0]-last[0],dy=p[1]-last[1];
    if(!dx&&!dy)return;
    sbPush();
    SB.sel.forEach(function(k){var P=sbPathPts(k),L=P[P.length-1],x0=SB.slots[k]||0;if(!SB.paths[k])SB.paths[k]=[];SB.paths[k].push([sbSnap(L[0]+dx-x0),sbSnap(L[1]+dy)])});
    SB.pt=null;sbRender();
  });
  svg.addEventListener('pointermove',function(e){if(!drag)return;var p=sbSvgPt(svg,e),x0=SB.slots[drag.k]||0;
    if(drag.b!=null){var B=SB.br[drag.k]&&SB.br[drag.k][drag.b];if(!B||!B.pts[drag.j])return;var bx=sbSnap(p[0]-x0);if(B.pts[drag.j][0]!==bx||B.pts[drag.j][1]!==p[1]){B.pts[drag.j]=[bx,p[1]];moved=true;sbRedraw()}return}
    var P=SB.paths[drag.k];if(!P||!P[drag.i])return;
    var nx=sbSnap(p[0]-x0),ny=p[1];if(P[drag.i][0]!==nx||P[drag.i][1]!==ny){P[drag.i]=[nx,ny];moved=true;sbRedraw()}});
  var end=function(){if(!drag)return;if(!moved)SB.hist.pop();drag=null;sbRender()};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
}
// Put a saved route on a player as an editable hand-drawn route (mirrored to the player's side).
function jbApplySavedRoute(card,key,pp,cr,dirDown){
  var mir=(pp.x>CX)!==cr.wasRight?-1:1,yd=dirDown?-1:1;
  var pts=[{x:pp.x,y:pp.y}],cx=pp.x,cy=pp.y;
  if(cr.yd&&!dirDown){
    // Routes from the editor: depths are measured from the line of scrimmage, so "12 Yds" lands 12 yards
    // past the LOS no matter how deep the receiver is aligned.
    var los=((appMode==='playdesign'&&viewPerspective==='def')||(appMode!=='playdesign'&&viewPerspective==='off'))?PD_LOS_Y:LOS_Y;
    for(var r=1;r<cr.yd.length;r++)pts.push({x:pp.x+(cr.yd[r][0]-cr.yd[0][0])*jbXpy()*mir,y:los-cr.yd[r][1]*YPX});
  } else
  for(var i=0;i<cr.offsets.length;i++){cx+=cr.offsets[i][0]*mir;cy+=cr.offsets[i][1]*yd;pts.push({x:cx,y:cy})}
  if(!card.routePts)card.routePts={};card.routePts[key]=pts;
  card.asgn[key]='custom';
  var cp=function(o){return JSON.parse(JSON.stringify(o))};
  if(!card.routeStyle)card.routeStyle={};if(cr.style)card.routeStyle[key]=cp(cr.style);else delete card.routeStyle[key];
  var segSrc=cr.seg||cr.ydSeg;
  if(!card.routeSegStyle)card.routeSegStyle={};if(segSrc)card.routeSegStyle[key]=cp(segSrc);else delete card.routeSegStyle[key];
  // Options (choice / option routes): each becomes a line branching off this player's route at its
  // break point, so it stays attached when the route or player moves. Re-applying replaces them.
  var pfx=(selSide==='def')?'d_':'o_',lk=getCurLinesKey();
  if(!card[lk])card[lk]=[];
  card[lk]=card[lk].filter(function(ln){return ln.crFor!==pfx+key});
  if(cr.br&&cr.yd&&!dirDown){
    var tot=polylineLength(pts),cum=[0];for(var q=1;q<pts.length;q++)cum.push(cum[q-1]+Math.hypot(pts[q].x-pts[q-1].x,pts[q].y-pts[q-1].y));
    var endSt=(cr.style&&cr.style.end)||'arrow',lst=endSt==='arrow'?'arrow':endSt==='block'?'block':endSt==='dot'?'dot':'line';
    cr.br.forEach(function(b){
      if(!b.pts||!b.pts.length||b.at>=pts.length)return;
      var lp=[{x:pts[b.at].x,y:pts[b.at].y}];
      b.pts.forEach(function(p){lp.push({x:pp.x+(p[0]-cr.yd[0][0])*jbXpy()*mir,y:los-p[1]*YPX})});
      var bst=b.st||(b.dashed?'dashed':'solid'),bw=cr.style&&cr.style.width;
      var ln={pts:lp,color:'#000000',width:bw==='thin'?1.5:bw==='thick'?4:2.5,style:lst,dashed:bst==='dashed',crFor:pfx+key};
      if(bst==='zig'){ln.motion='zig';ln.mfrac=1}
      if(b.at===0)ln.anchor=pfx+key;else{ln.branchOf='A:'+pfx+key;ln.bf=tot?cum[b.at]/tot:0}
      card[lk].push(ln);
    });
  }
  if(!card.routeCurves)card.routeCurves={};
  if(cr.curves){var cv=cp(cr.curves),flip=mir*yd;Object.keys(cv).forEach(function(k){if(cv[k])cv[k].b*=flip});card.routeCurves[key]=cv}else delete card.routeCurves[key];
  if(cr.head&&cr.head.st&&!dirDown)jbSplitRouteHead(card,key,cr.head);
  if(!card.crSrc)card.crSrc={};card.crSrc[key]=cr.name;
  if(typeof jbTrack==='function')jbTrack('route_applied',{});
}
// Turn a 'start of route' setting into per-leg styles on the field: find the point that is `frac` of
// the way along the route, add a break there (splitting a curved leg exactly), and style every leg
// before it squiggle or dashed. The route keeps the same shape.
function jbSplitRouteHead(card,key,head){
  var pts=card.routePts[key];if(!pts||pts.length<2)return;
  var curves=(card.routeCurves&&card.routeCurves[key])||{},seg=(card.routeSegStyle&&card.routeSegStyle[key])||{};
  var st=head.st==='zig'?'zig':'dashed',frac=Math.max(0,Math.min(1,head.frac||1));
  var ctrl=function(j){var c=curves[j];if(!c)return null;var M=routeSegMid(pts[j],pts[j+1],c);return {x:2*M.x-(pts[j].x+pts[j+1].x)/2,y:2*M.y-(pts[j].y+pts[j+1].y)/2}};
  var q=function(p0,C,p1,t){var u=1-t;return {x:u*u*p0.x+2*u*t*C.x+t*t*p1.x,y:u*u*p0.y+2*u*t*C.y+t*t*p1.y}};
  var legLen=function(j){var C=ctrl(j);if(!C)return Math.hypot(pts[j+1].x-pts[j].x,pts[j+1].y-pts[j].y);var d=0,pv=pts[j];for(var k=1;k<=32;k++){var P=q(pts[j],C,pts[j+1],k/32);d+=Math.hypot(P.x-pv.x,P.y-pv.y);pv=P}return d};
  var lens=[],tot=0;for(var j=0;j<pts.length-1;j++){lens.push(legLen(j));tot+=lens[j]}
  var need=tot*frac,acc=0,k=0;while(k<lens.length-1&&acc+lens[k]<need-0.5){acc+=lens[k];k++}
  var rem=need-acc,ns={},nc={};
  if(frac<1&&rem>1&&rem<lens[k]-1){
    // find the split parameter t on leg k by arc length
    var C=ctrl(k),t=rem/lens[k];
    if(C){var d=0,pv=pts[k];for(var s2=1;s2<=200;s2++){var tt=s2/200,P2=q(pts[k],C,pts[k+1],tt);d+=Math.hypot(P2.x-pv.x,P2.y-pv.y);pv=P2;if(d>=rem){t=tt;break}}}
    var S=C?q(pts[k],C,pts[k+1],t):{x:pts[k].x+(pts[k+1].x-pts[k].x)*t,y:pts[k].y+(pts[k+1].y-pts[k].y)*t};
    // re-key styles and curves after the inserted point
    Object.keys(seg).forEach(function(j){j=+j;if(j<k)ns[j]=seg[j];else if(j===k){ns[k]=seg[k];ns[k+1]=seg[k]}else ns[j+1]=seg[j]});
    Object.keys(curves).forEach(function(j){j=+j;if(j<k)nc[j]=curves[j];else if(j>k)nc[j+1]=curves[j]});
    if(C){ // de Casteljau: two exact quadratic halves, stored the same {a,b} way
      var C1={x:pts[k].x+(C.x-pts[k].x)*t,y:pts[k].y+(C.y-pts[k].y)*t},C2={x:C.x+(pts[k+1].x-C.x)*t,y:C.y+(pts[k+1].y-C.y)*t};
      var m1={x:0.25*pts[k].x+0.5*C1.x+0.25*S.x,y:0.25*pts[k].y+0.5*C1.y+0.25*S.y},m2={x:0.25*S.x+0.5*C2.x+0.25*pts[k+1].x,y:0.25*S.y+0.5*C2.y+0.25*pts[k+1].y};
      nc[k]=routeSegDecompose(pts[k],S,m1.x,m1.y);nc[k+1]=routeSegDecompose(S,pts[k+1],m2.x,m2.y);
    }
    pts.splice(k+1,0,{x:S.x,y:S.y});
    for(var j2=0;j2<=k;j2++)ns[j2]=st;
  } else {
    ns=JSON.parse(JSON.stringify(seg));nc=curves;
    var upto=frac>=1?pts.length-2:(rem>=lens[k]-1?k:k-1);
    for(var j3=0;j3<=upto;j3++)ns[j3]=st;
  }
  if(!card.routeSegStyle)card.routeSegStyle={};card.routeSegStyle[key]=ns;
  if(!card.routeCurves)card.routeCurves={};if(Object.keys(nc).length)card.routeCurves[key]=nc;else delete card.routeCurves[key];
}
function rebuildCustomRoutes(){
  // Remove old custom entries
  var crKeys=Object.keys(ROUTES).filter(function(k){return k.indexOf('cr_')===0});
  for(var i=0;i<crKeys.length;i++) delete ROUTES[crKeys[i]];
  delete RGROUPS['Custom'];
  if(!customRoutes.length)return;
  var crGroup=[];
  for(var ci=0;ci<customRoutes.length;ci++){
    var cr=customRoutes[ci];
    var crk='cr_'+ci;
    ROUTES[crk]={n:cr.name,t:cr.type||'pass',c:cr.type==='run'?COL_RUN:cr.type==='block'?COL_BLOCK:COL_ROUTE};
    crGroup.push(crk);
  }
  RGROUPS['Custom']=crGroup;
}
loadPresets();

function applyPresetCl(card,presetCl){
  if(!presetCl)return;
  var ks=Object.keys(presetCl);
  for(var i=0;i<ks.length;i++){
    var k=ks[i];
    if(k==='_pc'){if(!card.cl._pc)card.cl._pc={};var pks=Object.keys(presetCl._pc);for(var j=0;j<pks.length;j++){card.cl._pc[pks[j]]=presetCl._pc[pks[j]]}}
    else if(k==='_dc'){if(!card.cl._dc)card.cl._dc={};var dks=Object.keys(presetCl._dc);for(var j=0;j<dks.length;j++){card.cl._dc[dks[j]]=presetCl._dc[dks[j]]}}
    else{card.cl[k]=presetCl[k]}
  }
}

// Convert scout-space positions to PD-space for preset loading
function scoutToPdPos(pos,isOff){
  var out={};var ks=Object.keys(pos);
  for(var i=0;i<ks.length;i++){
    var k=ks[i],p=pos[k];
    // Offense in PD def-view: flipped above PD_LOS_Y
    // Defense in PD def-view: flipped below PD_LOS_Y
    var ny=isOff?(PD_LOS_Y-(p.y-LOS_Y)):(PD_LOS_Y+(LOS_Y-p.y));
    out[k]={x:p.x,y:ny};
    if(p.l!==undefined)out[k].l=p.l;
    if(p.side!==undefined)out[k].side=p.side;
  }
  return out;
}

function getHashOffset(card){
  var pos=getHashPositions(card);
  var offsets={M:0, L:pos.HL-CX, R:pos.HR-CX, LM:pos.MID_L-CX, RM:pos.MID_R-CX};
  return offsets[card.hash] || 0;
}

// ===== ADD / REMOVE PLAYERS =====
// card.xOff / card.xDef: players added to the card, {key:{x,y,l,side}} in normal (offense-at-bottom)
// field coordinates. card.hideP: {'o_X':1,'d_N':1} built-in players taken off the card. Both are
// applied inside the player getters, so every view, export and print agrees.
function jbXAdd(p,x){if(!x)return;Object.keys(x).forEach(function(k){if(!p[k]){var e=x[k];p[k]={x:e.x,y:e.y,l:e.l,side:e.side}}})}
function jbXHide(p,card,pfx){var h=card&&card.hideP;if(!h)return p;Object.keys(p).forEach(function(k){if(h[pfx+k])delete p[k]});return p}
// A saved formation or front brings its added and removed players with it.
function jbPresetPlayers(card,data,isDef){
  var store=isDef?'xDef':'xOff',pfx=isDef?'d_':'o_',x=data&&data[store];
  if(x)card[store]=JSON.parse(JSON.stringify(x));else delete card[store];
  if(card.hideP)Object.keys(card.hideP).forEach(function(k){if(k.indexOf(pfx)===0)delete card.hideP[k]});
  ((data&&data.hide)||[]).forEach(function(k){if(!card.hideP)card.hideP={};card.hideP[k]=1});
}
function getOffPlayers(card){
  var fm=FORMATIONS[card.fk];if(!fm)return{};
  var p=fm.p();jbXAdd(p,card.xOff);
  if(card.mir)p=mirrorPlayers(p);
  // Apply hash offset to base formation positions
  var ho=getHashOffset(card);
  if(ho!==0){
    var ks=Object.keys(p);
    for(var i=0;i<ks.length;i++){
      p[ks[i]].x+=ho;
      if(p[ks[i]].x<SL+15) p[ks[i]].x=SL+15;
      if(p[ks[i]].x>SR-15) p[ks[i]].x=SR-15;
    }
  }
  // Override with any custom-dragged positions (stored as absolute coords)
  if(card.opos){var ks2=Object.keys(card.opos);for(var i=0;i<ks2.length;i++){if(p[ks2[i]]){p[ks2[i]].x=card.opos[ks2[i]].x;p[ks2[i]].y=card.opos[ks2[i]].y}}}
  return jbXHide(p,card,'o_');
}
// Align defense to offensive formation (match-quarters rules)
// Receiver numbering: #1=outermost, #2=slot (middle in trips), #3=innermost in trips
// Receivers sorted innermost-first: idx 0=#3(trips)/#2(2-man), idx 1=#2(trips), idx 2=#1
function alignDefenseToOffense(defP, card){
  var off=getOffPlayers(card);
  if(!off||Object.keys(off).length===0)return;
  // Helper: get WR/TE on a side sorted innermost first (closest to center first)
  function getRecv(onRight){
    var recv=[];var oks=Object.keys(off);
    for(var i=0;i<oks.length;i++){
      var pl=off[oks[i]];
      if((pl.side==='wr'||pl.side==='te')&&pl.y<=OL_Y+40){
        if((onRight&&pl.x>=CX)||(!onRight&&pl.x<CX)) recv.push(pl);
      }
    }
    recv.sort(function(a,b){return Math.abs(a.x-CX)-Math.abs(b.x-CX)});
    return recv;
  }
  // Helper: find defender keys by label
  function findByLabel(lbl){
    var res=[];var dks=Object.keys(defP);
    for(var i=0;i<dks.length;i++){if(defP[dks[i]].l===lbl)res.push(dks[i])}
    return res;
  }
  var sRecv=getRecv(true), wRecv=getRecv(false);
  // Slot index: in 2-man surface slot=#2=idx0, in trips slot=#2=idx1
  var sSlotIdx=sRecv.length>=3?1:0;
  var wSlotIdx=wRecv.length>=3?1:0;
  // --- Safeties: inside shade of slot (#2), or 10yd/1yd outside tackle ---
  if(defP.FS){
    if(sRecv.length>=2){defP.FS.x=sRecv[sSlotIdx].x+(sRecv[sSlotIdx].x>=CX?-10:10)}
    else if(off.RT){defP.FS.x=off.RT.x+Math.round(YPX);defP.FS.y=Math.round(LOS_Y-10*YPX-6)}
  }
  if(defP.BS){
    if(wRecv.length>=2){defP.BS.x=wRecv[wSlotIdx].x+(wRecv[wSlotIdx].x>=CX?-10:10)}
    else if(off.LT){defP.BS.x=off.LT.x-Math.round(YPX);defP.BS.y=Math.round(LOS_Y-10*YPX-6)}
  }
  // --- $ (Sam): midpoint slot (#2) and strong tackle ---
  var samKeys=findByLabel('$');
  for(var i=0;i<samKeys.length;i++){
    if(sRecv.length>=2&&off.RT) defP[samKeys[i]].x=Math.round((sRecv[sSlotIdx].x+off.RT.x)/2);
  }
  // --- W (Will): midpoint slot (#2) and weak tackle ---
  var willKeys=findByLabel('W');
  for(var i=0;i<willKeys.length;i++){
    if(wRecv.length>=2&&off.LT) defP[willKeys[i]].x=Math.round((wRecv[wSlotIdx].x+off.LT.x)/2);
  }
  // --- Mike in trips: midpoint #3 (innermost) and tackle ---
  var mikeKeys=findByLabel('M');
  if(mikeKeys.length>0){
    if(sRecv.length>=3&&off.RT){
      var mk=mikeKeys[0];
      for(var j=1;j<mikeKeys.length;j++){if(defP[mikeKeys[j]].x>defP[mk].x)mk=mikeKeys[j]}
      defP[mk].x=Math.round((sRecv[0].x+off.RT.x)/2);
    } else if(wRecv.length>=3&&off.LT){
      var mk=mikeKeys[0];
      for(var j=1;j<mikeKeys.length;j++){if(defP[mikeKeys[j]].x<defP[mk].x)mk=mikeKeys[j]}
      defP[mk].x=Math.round((wRecv[0].x+off.LT.x)/2);
    }
  }
}

function getDefPlayers(card){
  var df=DEF_FRONTS[card.dfk];if(!df)return{};
  var p=df.p();jbXAdd(p,card.xDef);
  // Apply hash offset to base
  var ho=getHashOffset(card);
  if(ho!==0){
    var ks=Object.keys(p);
    for(var i=0;i<ks.length;i++){
      p[ks[i]].x+=ho;
      if(p[ks[i]].x<SL+15) p[ks[i]].x=SL+15;
      if(p[ks[i]].x>SR-15) p[ks[i]].x=SR-15;
    }
  }
  // Align safeties to offensive formation
  alignDefenseToOffense(p, card);
  // Override with custom positions
  if(card.dpos){var ks2=Object.keys(card.dpos);for(var i=0;i<ks2.length;i++){if(p[ks2[i]]){p[ks2[i]].x=card.dpos[ks2[i]].x;p[ks2[i]].y=card.dpos[ks2[i]].y}}}
  return jbXHide(p,card,'d_');
}
// Left panel: player count, + Add player, and any removed players with a way to bring them back.
function jbPlayersRow(card,isDef){
  var n=Object.keys(isDef?getCurDefPlayers(card):getCurOffPlayers(card)).length,pfx=isDef?'d_':'o_';
  var gone=Object.keys(card.hideP||{}).filter(function(k){return k.indexOf(pfx)===0}).map(function(k){return k.slice(2)});
  var h='<div class="sp-row"><button class="sp-btn" data-addp="'+(isDef?'d':'o')+'" style="flex:1">+ Add player</button><span class="sp-count">'+n+' on the field</span></div>';
  if(gone.length){
    var base=isDef?(DEF_FRONTS[card.dfk]&&DEF_FRONTS[card.dfk].p()):(FORMATIONS[card.fk]&&FORMATIONS[card.fk].p());
    var names=gone.map(function(k){return (card.cl&&card.cl[k])||(base&&base[k]&&base[k].l)||k});
    h+='<div class="sp-row"><span class="sp-gone">Removed: '+esc(names.join(', '))+'</span><button class="sp-btn" data-restorep="'+(isDef?'d':'o')+'">Bring back</button></div>';
  }
  return h;
}
function jbAddPlayer(card,isDef){
  var store=isDef?'xDef':'xOff',pre=isDef?'D':'P';if(!card[store])card[store]={};
  var used=Object.assign({},isDef?getDefPlayers(card):getOffPlayers(card),card[store]),n=1;while(used[pre+n])n++;
  var key=pre+n,cnt=Object.keys(card[store]).length;
  var LETTERS=isDef?['D']:['A','B','J','K','U','V'];
  var off=(cnt%2?-1:1)*(3+Math.floor(cnt/2)*2)*YPX;
  card[store][key]=isDef?{x:Math.round(CX+off),y:Math.round(LOS_Y-8*YPX),l:LETTERS[cnt%LETTERS.length],side:'lb'}:{x:Math.round(CX+off),y:Math.round(LOS_Y+3*YPX),l:LETTERS[cnt%LETTERS.length],side:'wr'};
  return key;
}
function jbRemovePlayer(card,key,isDef){
  var pfx=isDef?'d_':'o_',store=isDef?'xDef':'xOff';
  if(card[store]&&card[store][key]){delete card[store][key];
    (isDef?['dpos','dposOff','pdDpos','pdDposOff']:['opos','oposOff','pdOpos','pdOposOff']).forEach(function(f){if(card[f])delete card[f][key]})}
  else{if(!card.hideP)card.hideP={};card.hideP[pfx+key]=1}
  ['asgn','routePts','routeStyle','routeSegStyle','routeCurves','crSrc','pn'].forEach(function(f){if(card[f])delete card[f][key]});
  if(card.readMk)delete card.readMk[pfx+key];
}

// Play Designer: LOS at 15 yards from top instead of 25
var PD_LOS_Y = MARGIN_TOP + 15 * YPX; // ~225

// Compute flipped positions for play designer (returns new objects, never mutates card data)
function getFlippedOffPlayers(card){
  var base=getOffPlayers(card);
  var out={};var ks=Object.keys(base);
  for(var i=0;i<ks.length;i++){
    var k=ks[i],b=base[k];
    out[k]={x:b.x,y:PD_LOS_Y-(b.y-LOS_Y),l:b.l,side:b.side};
  }
  return out;
}
function getFlippedDefPlayers(card){
  var base=getDefPlayers(card);
  var out={};var ks=Object.keys(base);
  for(var i=0;i<ks.length;i++){
    var k=ks[i],b=base[k];
    out[k]={x:b.x,y:PD_LOS_Y+(LOS_Y-b.y),l:b.l,side:b.side};
  }
  return out;
}

// Get play designer positions — uses pdOpos/pdDpos (screen-space) if available, otherwise computes from flip
function getPDOffPlayers(card){
  var flipped=getFlippedOffPlayers(card);
  if(card.pdOpos){
    var ks=Object.keys(card.pdOpos);
    for(var i=0;i<ks.length;i++){if(flipped[ks[i]]){flipped[ks[i]].x=card.pdOpos[ks[i]].x;flipped[ks[i]].y=card.pdOpos[ks[i]].y}}
  }
  return flipped;
}
function getPDDefPlayers(card){
  var flipped=getFlippedDefPlayers(card);
  if(card.pdDpos){
    var ks=Object.keys(card.pdDpos);
    for(var i=0;i<ks.length;i++){if(flipped[ks[i]]){flipped[ks[i]].x=card.pdDpos[ks[i]].x;flipped[ks[i]].y=card.pdDpos[ks[i]].y}}
  }
  return flipped;
}

// Offensive perspective: flip scout players around PD_LOS_Y (LOS at 15 yards from top)
function getScoutFlippedOff(card){
  var fm=FORMATIONS[card.fk];if(!fm)return{};
  var p=fm.p();jbXAdd(p,card.xOff);if(card.mir)p=mirrorPlayers(p);
  var ho=getHashOffset(card);
  if(ho!==0){var ks=Object.keys(p);for(var i=0;i<ks.length;i++){p[ks[i]].x+=ho;if(p[ks[i]].x<SL+15)p[ks[i]].x=SL+15;if(p[ks[i]].x>SR-15)p[ks[i]].x=SR-15}}
  var out={};var ks=Object.keys(p);
  for(var i=0;i<ks.length;i++){var k=ks[i],b=p[k];out[k]={x:b.x,y:PD_LOS_Y-(b.y-LOS_Y),l:b.l,side:b.side}}
  if(card.oposOff){var cks=Object.keys(card.oposOff);for(var j=0;j<cks.length;j++){if(out[cks[j]]){out[cks[j]].x=card.oposOff[cks[j]].x;out[cks[j]].y=card.oposOff[cks[j]].y}}}
  return jbXHide(out,card,'o_');
}
function getScoutFlippedDef(card){
  var df=DEF_FRONTS[card.dfk];if(!df)return{};
  var p=df.p();jbXAdd(p,card.xDef);
  var ho=getHashOffset(card);
  if(ho!==0){var ks=Object.keys(p);for(var i=0;i<ks.length;i++){p[ks[i]].x+=ho;if(p[ks[i]].x<SL+15)p[ks[i]].x=SL+15;if(p[ks[i]].x>SR-15)p[ks[i]].x=SR-15}}
  alignDefenseToOffense(p, card);
  var out={};var ks=Object.keys(p);
  for(var i=0;i<ks.length;i++){var k=ks[i],b=p[k];out[k]={x:b.x,y:PD_LOS_Y+(LOS_Y-b.y),l:b.l,side:b.side}}
  if(card.dposOff){var cks=Object.keys(card.dposOff);for(var j=0;j<cks.length;j++){if(out[cks[j]]){out[cks[j]].x=card.dposOff[cks[j]].x;out[cks[j]].y=card.dposOff[cks[j]].y}}}
  return jbXHide(out,card,'d_');
}
// PD offensive perspective: offense at bottom (normal positions), defense at top (normal)
function getPDOffPlayersOffView(card){
  var base=getOffPlayers(card);
  if(card.pdOposOff){var ks=Object.keys(card.pdOposOff);for(var i=0;i<ks.length;i++){if(base[ks[i]]){base[ks[i]].x=card.pdOposOff[ks[i]].x;base[ks[i]].y=card.pdOposOff[ks[i]].y}}}
  return base;
}
function getPDDefPlayersOffView(card){
  var base=getDefPlayers(card);
  if(card.pdDposOff){var ks=Object.keys(card.pdDposOff);for(var i=0;i<ks.length;i++){if(base[ks[i]]){base[ks[i]].x=card.pdDposOff[ks[i]].x;base[ks[i]].y=card.pdDposOff[ks[i]].y}}}
  return base;
}
// Unified helper: get the right players for current mode+perspective
function getCurOffPlayers(card){
  if(appMode==='playdesign') return viewPerspective==='off'?getPDOffPlayersOffView(card):getPDOffPlayers(card);
  return viewPerspective==='off'?getScoutFlippedOff(card):getOffPlayers(card);
}
function getCurDefPlayers(card){
  if(appMode==='playdesign') return viewPerspective==='off'?getPDDefPlayersOffView(card):getPDDefPlayers(card);
  return viewPerspective==='off'?getScoutFlippedDef(card):getDefPlayers(card);
}
// Unified helper: get the right position store key
function getCurPosStore(isDef){
  if(appMode==='playdesign') return isDef?(viewPerspective==='off'?'pdDposOff':'pdDpos'):(viewPerspective==='off'?'pdOposOff':'pdOpos');
  return isDef?(viewPerspective==='off'?'dposOff':'dpos'):(viewPerspective==='off'?'oposOff':'opos');
}

// ===== ROUTE COORDINATE SPACE =====
// Green-dot routes (card.routePts) and their per-segment bows (card.routeCurves) are stored in
// the CURRENT view's screen space, so every render/drag/build handler works unchanged. The two
// views are a pure VERTICAL reflection about ROUTE_FLIP_K = PD_LOS_Y + LOS_Y (x unchanged, same
// for offense & defense). When the view flips, syncRouteSpace() reflects the stored points once
// so they stay glued to their players. card.rpFlipped records which space they're currently in,
// so this survives reload (viewPerspective resets, the reconcile fixes it on first render).
// The flip CONDITION is inverted between modes: scout flips in the 'off' perspective, while the
// play-designer's DEFAULT view is already flipped (getPDOffPlayers -> getFlippedOffPlayers).
var ROUTE_FLIP_K = PD_LOS_Y + LOS_Y;
// The two per-view custom-position stores for each player pool are reflections of each other
// about ROUTE_FLIP_K. When a player is dragged in one view we also write its reflection here so
// both views stay in sync (keeps green-dot routes attached in both).
var POS_STORE_COUNTERPART = {opos:'oposOff',oposOff:'opos',dpos:'dposOff',dposOff:'dpos',
  pdOpos:'pdOposOff',pdOposOff:'pdOpos',pdDpos:'pdDposOff',pdDposOff:'pdDpos'};
function routeFlipActive(){
  return appMode==='playdesign' ? viewPerspective!=='off' : viewPerspective==='off';
}
// Reconcile a card's stored routePts/routeCurves to the current view. Reflects in place only when
// the view's flip-state differs from the space the points are currently stored in. Idempotent.
function syncRouteSpace(card){
  if(!card) return;
  var want=routeFlipActive();
  var have=!!card.rpFlipped;
  if(want===have) return;
  if(card.routePts){
    var pk=Object.keys(card.routePts);
    for(var i=0;i<pk.length;i++){
      var arr=card.routePts[pk[i]]; if(!arr) continue;
      for(var j=0;j<arr.length;j++){ arr[j].y = ROUTE_FLIP_K - arr[j].y; }
    }
  }
  if(card.routeCurves){
    var ck=Object.keys(card.routeCurves);
    for(var i=0;i<ck.length;i++){
      var segs=card.routeCurves[ck[i]]; if(!segs) continue;
      var sk=Object.keys(segs);
      for(var j=0;j<sk.length;j++){ if(segs[sk[j]]) segs[sk[j]].b = -segs[sk[j]].b; }
    }
  }
  card.rpFlipped=want;
}
function selectAdjacentPlayer(delta){
  if(!selPlayer)return false;
  var keys=playerKeysForSide(cards[activeIdx],selSide);
  if(!keys.length)return false;
  var idx=keys.indexOf(selPlayer);
  if(idx<0)idx=0;
  idx=(idx+delta+keys.length)%keys.length;
  selPlayer=keys[idx];
  popupCat=null;selLabel=null;selLine=null;selTextBox=null;
  return true;
}
function resetSelectedPlayerPosition(){
  if(!selPlayer)return false;
  var card=cards[activeIdx];
  var isDef=selSide==='def';
  var before=(isDef?getCurDefPlayers(card):getCurOffPlayers(card))[selPlayer];
  var posStore=getCurPosStore(isDef);
  if(!card[posStore]||!card[posStore][selPlayer])return false;
  delete card[posStore][selPlayer];
  var after=(isDef?getCurDefPlayers(card):getCurOffPlayers(card))[selPlayer];
  if(before&&after&&card.routePts&&card.routePts[selPlayer]){
    var dx=after.x-before.x,dy=after.y-before.y;
    for(var i=0;i<card.routePts[selPlayer].length;i++){
      card.routePts[selPlayer][i].x+=dx;
      card.routePts[selPlayer][i].y+=dy;
    }
  }
  return true;
}

// Unified helper: get the correct lines array key for current perspective
function getCurLinesKey(){
  if(appMode==='playdesign') return viewPerspective==='off'?'linesOffPd':'linesPd';
  return viewPerspective==='off'?'linesOff':'lines';
}
function getCurLines(card){var k=getCurLinesKey();var a=card[k]||(card[k]=[]);if(a.length)syncBranches(card,a);return a}
// ===== BRANCH LINES =====
// A line started on top of another drawn line or a player's route snaps onto it and stays attached:
// it remembers how far along the parent it starts (bf = 0..1 of the parent's length) and follows
// when the parent moves or is reshaped.
function jbLineId(ln){if(!ln.lid)ln.lid='l'+Math.random().toString(36).slice(2,9);return ln.lid}
function polyLen(p){var L=0;for(var i=1;i<p.length;i++)L+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);return L}
function pointAtFrac(p,f){
  var L=polyLen(p),want=Math.max(0,Math.min(1,f))*L,acc=0;
  for(var i=1;i<p.length;i++){var sl=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);
    if(acc+sl>=want&&sl>0){var t=(want-acc)/sl;return{x:p[i-1].x+(p[i].x-p[i-1].x)*t,y:p[i-1].y+(p[i].y-p[i-1].y)*t}}acc+=sl}
  return{x:p[p.length-1].x,y:p[p.length-1].y};
}
function projectOnPoly(p,x,y){
  var best=null,acc=0,L=polyLen(p)||1;
  for(var i=1;i<p.length;i++){var ax=p[i-1].x,ay=p[i-1].y,bx=p[i].x,by=p[i].y,vx=bx-ax,vy=by-ay,l2=vx*vx+vy*vy,sl=Math.sqrt(l2);
    var t=l2?Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/l2)):0,qx=ax+vx*t,qy=ay+vy*t,d=Math.hypot(x-qx,y-qy);
    if(!best||d<best.d)best={d:d,x:qx,y:qy,frac:(acc+sl*t)/L};acc+=sl}
  return best;
}
var routeGeom={}; // player routes as drawn in the last render: {'o_H':[pts]}
function branchParentPts(card,lines,ref){
  if(!ref)return null;
  if(ref.charAt(0)==='A'){var rg=routeGeom[ref.slice(2)];return rg&&rg.length>1?rg:null}
  for(var i=0;i<lines.length;i++){if(lines[i].lid===ref.slice(2)&&lines[i].pts&&lines[i].pts.length>1)return lines[i].pts}
  return null;
}
// Nearest line or route (within `tol` field units) to start a branch from.
function findBranchParent(card,lines,x,y,skip,tol){
  var best=null;tol=tol||12;
  for(var i=0;i<lines.length;i++){var ln=lines[i];if(ln===skip||ln.shape||!ln.pts||ln.pts.length<2)continue;
    var pr=projectOnPoly(ln.pts,x,y);if(pr&&pr.d<=tol&&(!best||pr.d<best.d))best={d:pr.d,x:pr.x,y:pr.y,frac:pr.frac,ln:ln}}
  for(var k in routeGeom){var rp=routeGeom[k];if(!rp||rp.length<2)continue;
    var pr2=projectOnPoly(rp,x,y);if(pr2&&pr2.d<=tol&&(!best||pr2.d<best.d))best={d:pr2.d,x:pr2.x,y:pr2.y,frac:pr2.frac,ref:'A:'+k}}
  if(best&&best.ln){best.ref='L:'+jbLineId(best.ln);delete best.ln}
  // Starting right on a parent's very first point is really starting at the player: leave it to the player anchor.
  return best;
}
function attachBranch(card,lines,ln,tol){
  if(!ln||ln.shape||!ln.pts||!ln.pts.length)return false;
  var bp=findBranchParent(card,lines,ln.pts[0].x,ln.pts[0].y,ln,tol);
  if(!bp){delete ln.branchOf;delete ln.bf;return false}
  var dx=bp.x-ln.pts[0].x,dy=bp.y-ln.pts[0].y;
  for(var i=0;i<ln.pts.length;i++){ln.pts[i].x+=dx;ln.pts[i].y+=dy}
  ln.branchOf=bp.ref;ln.bf=bp.frac;delete ln.anchor;return true;
}
function syncBranches(card,lines){
  for(var pass=0;pass<3;pass++){var moved=false;
    for(var i=0;i<lines.length;i++){var ln=lines[i];if(!ln.branchOf||!ln.pts||!ln.pts.length)continue;
      if(typeof dragInfo!=='undefined'&&dragInfo&&(dragInfo.isLineDrag||(dragInfo.isLinePt&&dragInfo.ptIdx===0))&&lines[dragInfo.lineIdx]===ln)continue;
      var pp=branchParentPts(card,lines,ln.branchOf);
      if(!pp){if(ln.branchOf.charAt(0)==='L'){delete ln.branchOf;delete ln.bf}continue} // a player route may just not be drawn yet this render
      var P=pointAtFrac(pp,ln.bf||0),dx=P.x-ln.pts[0].x,dy=P.y-ln.pts[0].y;
      if(Math.abs(dx)>0.01||Math.abs(dy)>0.01){for(var j=0;j<ln.pts.length;j++){ln.pts[j].x+=dx;ln.pts[j].y+=dy}moved=true}}
    if(!moved)break}
}
function getCurTBKey(){
  if(appMode==='playdesign') return viewPerspective==='off'?'pdTextBoxesOff':'pdTextBoxes';
  return viewPerspective==='off'?'textBoxesOff':'textBoxes';
}
function getCurTB(card){var k=getCurTBKey();if(!card[k])card[k]=[];return card[k]}
// Clone a text box (offset slightly) and select the copy. Used by the on-canvas duplicate handle
// and the inspector's Duplicate button — gives iPad a touch way to duplicate text.
function duplicateTextBox(idx){
  var tbs=getCurTB(cards[activeIdx]);
  if(!tbs||idx==null||!tbs[idx])return;
  pushUndo();
  var clone=JSON.parse(JSON.stringify(tbs[idx]));
  clone.x=(clone.x||0)+16;clone.y=(clone.y||0)+16;
  tbs.push(clone);
  selTextBox=tbs.length-1;selPlayer=null;selLine=null;selLabel=null;
  render();
}

// ===== SVG FIELD =====
// Hash positions (stored globally for use in formation offsets)
var SL=12, SR=FW-12;
var FIELD_W = SR - SL; // 640

// Field types: hash-mark distance from each sideline as a fraction of field width.
//   HS:   53'4" / 160' = 0.333  (widest hashes)
//   NCAA: 60'   / 160' = 0.375
//   NFL:  70'9" / 160' = 0.442  (narrowest hashes, basically in the middle)
//   BLANK: no field lines at all
var FIELD_TYPES = {
  hs:    { name:'High School', hashRatio:0.333 },
  ncaa:  { name:'College',     hashRatio:0.375 },
  nfl:   { name:'NFL',         hashRatio:0.442 },
  blank: { name:'Blank',       blank:true }
};
function fieldTypeOf(card){
  var ft=card&&card.fieldType;
  return (ft&&FIELD_TYPES[ft])?ft:'hs';
}
function getHashPositions(card){
  var cfg=FIELD_TYPES[fieldTypeOf(card)];
  var ratio=(cfg&&cfg.hashRatio)||0.333;
  var hl=SL+FIELD_W*ratio;
  var hr=SR-FIELD_W*ratio;
  return {HL:hl, HR:hr, MID_L:(SL+hl)/2+20, MID_R:(hr+SR)/2-20};
}
// Back-compat globals — default to HS so any code that reads HL/HR before a card
// is known still gets sensible values. buildField() and getHashOffset() use the
// card-aware getter above.
var HL = SL + FIELD_W * 0.333;
var HR = SR - FIELD_W * 0.333;
var MID_L = (SL + HL) / 2 + 20;
var MID_R = (HR + SR) / 2 - 20;
var HASH_OFFSETS = {
  'M': 0,
  'L': HL - CX,
  'R': HR - CX,
  'LM': MID_L - CX,
  'RM': MID_R - CX
};

var HDR_H=26; // header band height at top of card
function hdrH(card){return (card && card.showHeader===false) ? 0 : HDR_H}
function buildField(card){
  var s='';
  var hh=hdrH(card);

  // White field background
  s+='<rect class="jb-bg" x="0" y="0" width="'+FW+'" height="'+FH+'" fill="#ffffff"/>';

  // Clip field content below header
  s+='<defs><clipPath id="fieldClip"><rect x="0" y="'+hh+'" width="'+FW+'" height="'+(FH-hh)+'"/></clipPath></defs>';
  s+='<g clip-path="url(#fieldClip)">';

  // Blank field: skip all yard lines, hashes, numbers, sidelines, LOS — just an empty page
  var ft=fieldTypeOf(card);
  var isBlank=(ft==='blank');

  // Optional yard grid (like the route editor): a light line every yard, both ways, centered on the ball.
  if(card.fieldGrid){
    var gxp=FIELD_W/53.333;
    for(var gy=MARGIN_TOP;gy<=FH;gy+=YPX){if(gy<hh)continue;s+='<line class="jb-grid" x1="'+SL+'" y1="'+gy.toFixed(1)+'" x2="'+SR+'" y2="'+gy.toFixed(1)+'" stroke="#e6e6e2" stroke-width="0.6"/>'}
    for(var gx=CX%gxp;gx<=SR;gx+=gxp){if(gx<SL)continue;s+='<line class="jb-grid" x1="'+gx.toFixed(1)+'" y1="'+hh+'" x2="'+gx.toFixed(1)+'" y2="'+FH+'" stroke="#e6e6e2" stroke-width="0.6"/>'}
  }

  if(!isBlank){
    // Yard lines every 5 yards. The LOS is NOT drawn specially anymore — the regular
    // yard line at that spot marks it (the formation alignment shows the LOS anyway).
    for(var i=0;i<=TOTAL_YARDS/5;i++){
      var yy = MARGIN_TOP + i * Y5;
      if(yy < MARGIN_TOP - 1 || yy > FH - MARGIN_BOT + 1) continue;
      s+='<line x1="'+SL+'" y1="'+yy.toFixed(1)+'" x2="'+SR+'" y2="'+yy.toFixed(1)+'" stroke="#d0d0d0" stroke-width="0.7" opacity="0.7"/>';
    }

    // Hash marks EVERY 1 YARD at both hash positions + sideline ticks (field-type aware).
    // Skip the tick on 5-yard intervals — the horizontal yard line already marks that yard,
    // so a tick on top of it would double up visually.
    var hp=getHashPositions(card);
    var hashL=hp.HL, hashR=hp.HR;
    var Y1 = YPX; // 1 yard in pixels
    for(var yd=0;yd<=TOTAL_YARDS;yd++){
      var hy = MARGIN_TOP + yd * Y1;
      if(hy < hh || hy > FH - 2) continue;
      if(yd % 5 === 0) continue; // skip — yard line carries this one
      var tickW = 3;
      var sw = 0.7;
      var col = '#bbb';
      var op = ' opacity="0.7"';
      // Left hash ticks
      s+='<line x1="'+(hashL-tickW)+'" y1="'+hy.toFixed(1)+'" x2="'+(hashL+tickW)+'" y2="'+hy.toFixed(1)+'" stroke="'+col+'" stroke-width="'+sw+'"'+op+'/>';
      // Right hash ticks
      s+='<line x1="'+(hashR-tickW)+'" y1="'+hy.toFixed(1)+'" x2="'+(hashR+tickW)+'" y2="'+hy.toFixed(1)+'" stroke="'+col+'" stroke-width="'+sw+'"'+op+'/>';
      // Sideline ticks at EVERY yard (matches CHLK look — continuous dashes at the edge)
      s+='<line x1="'+SL+'" y1="'+hy.toFixed(1)+'" x2="'+(SL+6)+'" y2="'+hy.toFixed(1)+'" stroke="'+col+'" stroke-width="'+sw+'"'+op+'/>';
      s+='<line x1="'+(SR-6)+'" y1="'+hy.toFixed(1)+'" x2="'+SR+'" y2="'+hy.toFixed(1)+'" stroke="'+col+'" stroke-width="'+sw+'"'+op+'/>';
    }

    // Yard numbers — rotated 90° (real-football style). Top of each digit faces the SIDELINE
    // (away from the middle). Numbers sit at the midpoint between sideline and hash mark —
    // HS hash is used for both HS and College (numbers stay in the same spot), NFL hash is
    // used for NFL (its hashes are narrower, so the number slides closer to the middle).
    var usePdYardNums2=(appMode==='playdesign'&&viewPerspective==='def')||(appMode!=='playdesign'&&viewPerspective==='off');
    // Pick the hash-distance ratio for number placement: NFL uses its own; everything else uses HS.
    var ftForNums=fieldTypeOf(card);
    var numHashRatio=(ftForNums==='nfl')?FIELD_TYPES.nfl.hashRatio:FIELD_TYPES.hs.hashRatio;
    var numLnx=SL+(FIELD_W*numHashRatio)/2;     // midpoint between left sideline and left hash
    var numRnx=SR-(FIELD_W*numHashRatio)/2;     // midpoint between right sideline and right hash
    var numFsz=44;                              // bigger to match Bebas Neue's narrower glyphs
    var numLetterSp=3;                          // small gap between the two digits
    // Standard football-field number look: Bebas Neue (tall, condensed block sans).
    var numFont="'Bebas Neue', Impact, 'Arial Narrow', sans-serif";
    function ynum(lbl,lnx,rnx,yy){
      // Left side: rotate +90° → top of digit points LEFT (toward left sideline)
      // Right side: rotate -90° → top of digit points RIGHT (toward right sideline)
      // dominant-baseline:middle centers the digit ink (better than 'central' for tall fonts).
      var out='';
      out+='<text x="'+lnx+'" y="'+(yy).toFixed(1)+'" fill="#b0b0b0" font-size="'+numFsz+'" letter-spacing="'+numLetterSp+'" font-family="'+numFont+'" font-weight="400" text-anchor="middle" dominant-baseline="middle" opacity="0.55" transform="rotate(90,'+lnx+','+yy.toFixed(1)+')">'+lbl+'</text>';
      out+='<text x="'+rnx+'" y="'+(yy).toFixed(1)+'" fill="#b0b0b0" font-size="'+numFsz+'" letter-spacing="'+numLetterSp+'" font-family="'+numFont+'" font-weight="400" text-anchor="middle" dominant-baseline="middle" opacity="0.55" transform="rotate(-90,'+rnx+','+yy.toFixed(1)+')">'+lbl+'</text>';
      return out;
    }
    // Zone-aware: numbers at or beyond the goal line make no sense — suppress them there.
    var znGoalRef=usePdYardNums2?PD_LOS_Y:LOS_Y;
    var zn=card.fieldZone||'mid';
    var znGoalY=(zn==='rz')?znGoalRef-20*YPX:(zn==='gl')?znGoalRef-5*YPX:null;
    if(usePdYardNums2){
      // 40, 50, 40, 30 from top to bottom (every 10 yards)
      var pdNums=[{yd:5,lbl:'40'},{yd:15,lbl:'50'},{yd:25,lbl:'40'},{yd:35,lbl:'30'}];
      for(var ni=0;ni<pdNums.length;ni++){
        var yy=MARGIN_TOP+pdNums[ni].yd*YPX;
        if(yy<hh||yy>FH-MARGIN_BOT) continue;
        if(znGoalY!==null&&yy<=znGoalY+2) continue;
        s+=ynum(pdNums[ni].lbl, numLnx, numRnx, yy);
      }
    } else if(zn==='fifty'){
      // Midfield: LOS is the 50 — real-field numbers reading 40 / 50 / 40 / 30 bottom-to-top
      for(var i=0;i<=TOTAL_YARDS/5;i++){
        var yy = MARGIN_TOP + i * Y5;
        if(yy < hh || yy > FH - MARGIN_BOT) continue;
        var yardsFromLOS = (LOS_YARDS_FROM_TOP/5 - i) * 5;
        if(yardsFromLOS!==-10&&yardsFromLOS!==0&&yardsFromLOS!==10&&yardsFromLOS!==20) continue;
        s+=ynum(yardsFromLOS===0?'50':yardsFromLOS===20?'30':'40', numLnx, numRnx, yy);
      }
    } else {
      // Scout mode: only 10 and 20 above LOS (defensive side)
      for(var i=0;i<=TOTAL_YARDS/5;i++){
        var yy = MARGIN_TOP + i * Y5;
        if(yy < hh || yy > FH - MARGIN_BOT) continue;
        if(znGoalY!==null&&yy<=znGoalY+2) continue;
        var yardsFromLOS = (LOS_YARDS_FROM_TOP/5 - i) * 5;
        if(yardsFromLOS !== 10 && yardsFromLOS !== 20) continue;
        s+=ynum(yardsFromLOS.toString(), numLnx, numRnx, yy);
      }
    }

    // Sidelines (start from header line, not top)
    s+='<line x1="'+SL+'" y1="'+hh+'" x2="'+SL+'" y2="'+FH+'" stroke="#aaa" stroke-width="1.5"/>';
    s+='<line x1="'+SR+'" y1="'+hh+'" x2="'+SR+'" y2="'+FH+'" stroke="#aaa" stroke-width="1.5"/>';

    // LOS reference (no dashed line drawn — the regular yard line at this spot marks it;
    // zones and the line-to-gain marker below still measure from here)
    var usePdLayout=(appMode==='playdesign'&&viewPerspective==='def')||(appMode!=='playdesign'&&viewPerspective==='off');
    var losLineY=usePdLayout?PD_LOS_Y:LOS_Y;

    // Field-area context. Offense always attacks UP on the card, so the goal line the offense
    // is driving toward sits ABOVE the LOS (red zone = 20 out, goal line = 5 out), and the
    // offense's OWN goal line sits BELOW it when they're backed up (LOS on their 5).
    var zone=card.fieldZone||'mid';
    var EZ_D=10*YPX; // end zones are 10 yards deep
    if(zone==='rz'||zone==='gl'){
      var goalY=losLineY-(zone==='rz'?20:5)*YPX;
      if(goalY>hh+2){
        var ezTop=Math.max(hh,goalY-EZ_D);
        s+='<rect x="'+SL+'" y="'+ezTop.toFixed(1)+'" width="'+(SR-SL)+'" height="'+(goalY-ezTop).toFixed(1)+'" fill="#20201f" opacity="0.07"/>';
        s+='<line x1="'+SL+'" y1="'+goalY.toFixed(1)+'" x2="'+SR+'" y2="'+goalY.toFixed(1)+'" stroke="#333" stroke-width="2.5"/>';
      }
    } else if(zone==='bu'){
      var ownGoalY=losLineY+5*YPX;
      if(ownGoalY<FH-2){
        var ezBot=Math.min(FH,ownGoalY+EZ_D);
        s+='<rect x="'+SL+'" y="'+ownGoalY.toFixed(1)+'" width="'+(SR-SL)+'" height="'+(ezBot-ownGoalY).toFixed(1)+'" fill="#20201f" opacity="0.07"/>';
        s+='<line x1="'+SL+'" y1="'+ownGoalY.toFixed(1)+'" x2="'+SR+'" y2="'+ownGoalY.toFixed(1)+'" stroke="#333" stroke-width="2.5"/>';
      }
    }
    // Line to gain — red marker N yards past the LOS. Distance comes from the card's
    // down & distance ("3rd & 7" → 7), defaults to 10, and caps at the goal line.
    if(card.redLine){
      var ltg=10;
      var ddm=(card.dd||'').match(/&\s*(\d+)/); if(ddm)ltg=parseInt(ddm[1],10)||10;
      var ltgY=losLineY-ltg*YPX;
      var goalCap=(zone==='rz')?losLineY-20*YPX:(zone==='gl')?losLineY-5*YPX:hh+2;
      if(ltgY<goalCap)ltgY=goalCap;
      if(ltgY>hh+2)s+='<line x1="'+SL+'" y1="'+ltgY.toFixed(1)+'" x2="'+SR+'" y2="'+ltgY.toFixed(1)+'" stroke="#d43a3a" stroke-width="1.8" opacity="0.85"/>';
    }
  }

  s+='</g>'; // end fieldClip

  // Header border line (thick black at top of field) — only when header is shown
  if(hh>0){
    s+='<line x1="0" y1="'+hh+'" x2="'+FW+'" y2="'+hh+'" stroke="#222" stroke-width="2.5"/>';
  }

  return s;
}

// Inline edit: overlay an input on top of SVG text
var _inlineEditActive=false;
function startInlineEdit(key,val,callback){
  var existing=document.querySelector('.inline-edit');
  if(existing)existing.remove();
  var existing2=document.querySelector('.inline-edit-multi');
  if(existing2)existing2.remove();
  var svg=document.getElementById('fSvg');
  if(!svg)return;
  var wrap=svg.closest('.field-wrap');
  if(!wrap)return;
  // Find the target rect or text element
  var tgt=svg.querySelector('[data-dp="t_'+key+'"]');
  if(!tgt&&key.indexOf('tb_')===0)tgt=svg.querySelector('[data-tb="'+key.substring(3)+'"]');
  if(!tgt)return;
  var tgtRect=tgt.getBoundingClientRect();
  var inp=document.createElement('input');
  inp.type='text';
  inp.className='inline-edit';
  inp.value=val||'';
  var wrapRect=wrap.getBoundingClientRect();
  inp.style.left=(tgtRect.left-wrapRect.left)+'px';
  inp.style.top=(tgtRect.top-wrapRect.top)+'px';
  inp.style.width=Math.max(120,tgtRect.width+20)+'px';
  inp.style.height=tgtRect.height+'px';
  inp.style.fontSize=(tgtRect.height*0.7)+'px';
  wrap.appendChild(inp);
  _inlineEditActive=true;
  inp.focus();
  inp.select();
  var done=false;
  function finish(){
    if(done)return;done=true;
    var nv=inp.value;
    if(inp.parentNode)inp.remove();
    _inlineEditActive=false;
    textMode=false;
    callback(nv);
  }
  inp.addEventListener('keydown',function(e2){
    if(e2.key==='Enter'){e2.preventDefault();finish()}
    if(e2.key==='Escape'){done=true;_inlineEditActive=false;textMode=false;if(inp.parentNode)inp.remove();render()}
  });
  inp.addEventListener('blur',finish);
  inp.addEventListener('mousedown',function(e2){e2.stopPropagation()});
}

function startInlineEditMulti(key,val,callback){
  var existing=document.querySelector('.inline-edit-multi');
  if(existing)existing.remove();
  var existing2=document.querySelector('.inline-edit');
  if(existing2)existing2.remove();
  var svg=document.getElementById('fSvg');
  if(!svg)return;
  var wrap=svg.closest('.field-wrap');
  if(!wrap)return;
  var tgt=svg.querySelector('[data-tb="'+key+'"]');
  if(!tgt)return;
  var tgtRect=tgt.getBoundingClientRect();
  var ta=document.createElement('textarea');
  ta.className='inline-edit-multi';
  ta.value=(val||'').replace(/\\n/g,'\n');
  var wrapRect=wrap.getBoundingClientRect();
  ta.style.left=(tgtRect.left-wrapRect.left)+'px';
  ta.style.top=(tgtRect.top-wrapRect.top)+'px';
  var lines=(val||'').split('\n');
  var maxLen=0;for(var li=0;li<lines.length;li++){if(lines[li].length>maxLen)maxLen=lines[li].length}
  ta.style.width=Math.max(140,maxLen*8+30)+'px';
  ta.style.height=Math.max(40,lines.length*20+16)+'px';
  ta.style.fontSize=(tgtRect.height>20?14:Math.max(11,tgtRect.height*0.6))+'px';
  wrap.appendChild(ta);
  _inlineEditActive=true;
  ta.focus();
  ta.select();
  var done=false;
  function finish(){
    if(done)return;done=true;
    var nv=ta.value;
    if(ta.parentNode)ta.remove();
    _inlineEditActive=false;
    // Deactivate text mode on submit so click-away doesn't create new text box
    textMode=false;
    callback(nv);
  }
  ta.addEventListener('keydown',function(e2){
    if(e2.key==='Enter'&&(e2.metaKey||e2.ctrlKey)){e2.preventDefault();finish()}
    if(e2.key==='Escape'){done=true;_inlineEditActive=false;textMode=false;if(ta.parentNode)ta.remove();render()}
  });
  ta.addEventListener('blur',finish);
  ta.addEventListener('mousedown',function(e2){e2.stopPropagation()});
}

// Build draggable text labels for play name, D&D, notes on the field
var LABEL_DEF_SZ={fmhash:14,play:14,dd:14,notes:11};
function labelSz(card,key){if(!card.lsz)card.lsz={};return card.lsz[key]||(LABEL_DEF_SZ[key]||9)}
function buildLabelBox(key,x,y,w,h,isSel){
  var s='';
  if(isSel){
    s+='<rect x="'+(x-2)+'" y="'+(y-2)+'" width="'+(w+4)+'" height="'+(h+4)+'" fill="none" stroke="#8b5cf6" stroke-width="1" stroke-dasharray="3,2" rx="2" pointer-events="none"/>';
    var hx=x+w+2,hy=y+h+2;
    s+='<rect x="'+(hx-4)+'" y="'+(hy-4)+'" width="8" height="8" fill="#8b5cf6" rx="1" data-dp="rsz_'+key+'" style="cursor:nwse-resize"/>';
  }
  return s;
}
var HASH_LABELS={M:'Middle',L:'Lt Hash',R:'Rt Hash',LM:'Lt Mid',RM:'Rt Mid'};
function buildTextLabels(card){
  var s='';
  var hdrY=HDR_H-7; // text baseline inside header band
  if(!card.lpos)card.lpos={};
  if(!card.lsz)card.lsz={};

  var hdrOn=(card.showHeader!==false);

  // === HEADER BAND (fixed in top band, above field) ===
  if(hdrOn){
  if(appMode==='playdesign'){
    // Play Designer: only show play name
    var playText=card.play||'';
    var fsz=labelSz(card,'fmhash');
    if(playText){
      var hlw=Math.max(200,playText.length*(fsz*0.58));
      var hlh=fsz+6;
      s+='<rect x="4" y="'+(hdrY-fsz)+'" width="'+hlw+'" height="'+hlh+'" fill="transparent" data-dp="t_play" style="cursor:pointer"/>';
      s+='<text x="6" y="'+hdrY+'" text-anchor="start" fill="#222" font-size="'+fsz+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+esc(playText)+'</text>';
    }
  } else {
    // Scout mode: Formation/Front + Hash + Play name (editable header override)
    var headerName;
    if(viewPerspective==='off'){
      // Offensive perspective: show defensive front name
      headerName=(card._defPreset!=null&&defPresets[card._defPreset])?defPresets[card._defPreset].name:((DEF_FRONTS[card.dfk]||{}).name||card.dfk);
    } else {
      headerName=(card._offPreset!=null&&offPresets[card._offPreset])?offPresets[card._offPreset].name:((FORMATIONS[card.fk]||{}).name||card.fk);
    }
    var hashName=HASH_LABELS[card.hash]||card.hash;
    var autoHeader=headerName+' · '+hashName;
    var fmhashText=card.headerText||autoHeader;
    var fsz=labelSz(card,'fmhash');
    var playText=card.play||'';
    var hdrLeft=playText ? fmhashText+' | '+playText : fmhashText;
    var hlw=Math.max(200,hdrLeft.length*(fsz*0.58));
    var hlh=fsz+6;
    s+='<rect x="4" y="'+(hdrY-fsz)+'" width="'+hlw+'" height="'+hlh+'" fill="transparent" data-dp="t_header" style="cursor:pointer"/>';
    s+='<text x="6" y="'+hdrY+'" text-anchor="start" fill="#222" font-size="'+fsz+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">';
    s+=esc(fmhashText);
    if(playText){s+='<tspan fill="#666"> | </tspan><tspan fill="#222">'+esc(playText)+'</tspan>';}
    s+='</text>';
  }

  // D&D / Tag on right side of header (scout mode only)
  if(appMode!=='playdesign'){
    var ddText=card.dd||'';
    var tagText=(card.tags&&card.tags.length)?card.tags[0]:'';
    var rightText=ddText&&tagText?ddText+' · '+tagText:(ddText||tagText);
    if(rightText){
      var rsz=labelSz(card,'dd');
      var rw=Math.max(40,rightText.length*(rsz*0.65));
      var rh=rsz+6;
      s+='<rect x="'+(FW-rw-6)+'" y="'+(hdrY-rsz)+'" width="'+rw+'" height="'+rh+'" fill="transparent" data-dp="t_dd" style="cursor:pointer"/>';
      s+='<text x="'+(FW-6)+'" y="'+hdrY+'" text-anchor="end" fill="#222" font-size="'+rsz+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+esc(rightText)+'</text>';
    }
  }
  } // end if(hdrOn)

  // === FIELD LABELS (draggable, below header) ===
  var defaults={notes:{x:CX,y:HDR_H+30}};
  var notesPos=card.lpos.notes||defaults.notes;

  // Notes
  if(card.notes){
    var nsz=labelSz(card,'notes');
    var nw=Math.max(100,card.notes.length*(nsz*0.55));
    var nh=nsz+6;
    s+='<rect x="'+(notesPos.x-nw/2)+'" y="'+(notesPos.y-nsz+4)+'" width="'+nw+'" height="'+nh+'" fill="transparent" data-dp="t_notes" style="cursor:move"/>';
    s+='<text x="'+notesPos.x+'" y="'+(notesPos.y+3)+'" text-anchor="middle" fill="#666" font-size="'+nsz+'" font-family="Arial,sans-serif" font-style="italic" pointer-events="none">'+esc(card.notes)+'</text>';
    s+=buildLabelBox('notes',notesPos.x-nw/2,notesPos.y-nsz+4,nw,nh,selLabel==='notes');
  }

  // Player-specific notes (clean up stale empty entries first)
  if(card.pn){
    var pnClean=Object.keys(card.pn);
    for(var pci=0;pci<pnClean.length;pci++){if(!card.pn[pnClean[pci]])delete card.pn[pnClean[pci]]}
    var pnKeys=Object.keys(card.pn);
    // In play designer, skip defensive player notes (auto-rendered below player)
    var pdDefKeys=null;
    if(appMode==='playdesign'){var dpl=getPDDefPlayers(card);pdDefKeys=Object.keys(dpl)}
    var pnIdx=0;
    for(var pi=0;pi<pnKeys.length;pi++){
      var pnk=pnKeys[pi], pnText=card.pn[pnk];
      if(!pnText)continue;
      if(pdDefKeys&&pdDefKeys.indexOf(pnk)>=0)continue;
      var pnKey='pn_'+pnk;
      var pnsz=labelSz(card,pnKey);
      var pnPos=card.lpos[pnKey]||{x:100+pnIdx*140, y:LOS_Y*0.5+20};
      var pnw=Math.max(80,(pnk.length+pnText.length+2)*(pnsz*0.6));
      var pnh=pnsz+4;
      s+='<rect x="'+(pnPos.x-pnw/2)+'" y="'+(pnPos.y-pnsz+4)+'" width="'+pnw+'" height="'+pnh+'" fill="transparent" data-dp="t_'+pnKey+'" style="cursor:move"/>';
      s+='<text x="'+pnPos.x+'" y="'+(pnPos.y+3)+'" text-anchor="middle" fill="#555" font-size="'+pnsz+'" font-family="Arial,sans-serif" pointer-events="none">'+pnk+': '+esc(pnText)+'</text>';
      s+=buildLabelBox(pnKey,pnPos.x-pnw/2,pnPos.y-pnsz+4,pnw,pnh,selLabel===pnKey);
      pnIdx++;
    }
  }

  return s;
}

// ===== MOTION LINES (zig / partial-dash head treatment) =====
// Walk a polyline by cumulative arc length. Returns {pt,idx} at a given distance.
function polylinePointAt(pts,dist){
  var walked=0;
  for(var i=1;i<pts.length;i++){
    var dx=pts[i].x-pts[i-1].x,dy=pts[i].y-pts[i-1].y;
    var len=Math.sqrt(dx*dx+dy*dy);
    if(walked+len>=dist){
      var t=len?(dist-walked)/len:0;
      return {pt:{x:pts[i-1].x+dx*t,y:pts[i-1].y+dy*t},idx:i};
    }
    walked+=len;
  }
  return {pt:pts[pts.length-1],idx:pts.length};
}
function polylineLength(pts){
  var total=0;
  for(var i=1;i<pts.length;i++){var dx=pts[i].x-pts[i-1].x,dy=pts[i].y-pts[i-1].y;total+=Math.sqrt(dx*dx+dy*dy);}
  return total;
}
// Split at an arc-length fraction: head ends exactly at the split point, tail starts there.
function splitPtsAtFrac(pts,frac){
  if(frac>=1)return {head:pts,tail:[]};
  var total=polylineLength(pts);
  var at=polylinePointAt(pts,total*frac);
  var head=pts.slice(0,at.idx);head.push(at.pt);
  var tail=[at.pt].concat(pts.slice(at.idx));
  return {head:head,tail:tail};
}
function polyD(pts){
  var d='M '+pts[0].x.toFixed(1)+' '+pts[0].y.toFixed(1);
  for(var i=1;i<pts.length;i++)d+=' L '+pts[i].x.toFixed(1)+' '+pts[i].y.toFixed(1);
  return d;
}
// Sample one route segment (straight, or its quadratic bow) into a short polyline —
// used so squiggle/dash treatments can ride a curved segment.
function routeSegSample(p0,p1,c){
  if(!c)return [p0,p1];
  var m=routeSegMid(p0,p1,c);
  var ctrl={x:2*m.x-(p0.x+p1.x)/2, y:2*m.y-(p0.y+p1.y)/2};
  var out=[];
  for(var i=0;i<=10;i++){
    var t=i/10,it=1-t;
    out.push({x:it*it*p0.x+2*it*t*ctrl.x+t*t*p1.x, y:it*it*p0.y+2*it*t*ctrl.y+t*t*p1.y});
  }
  return out;
}
// Trim a distance off the END of a polyline (pulls the stroke back under an arrow/cap).
function trimPolyEnd(pts,trim){
  var total=polylineLength(pts);
  if(trim<=0||total<=trim+0.5)return pts;
  var at=polylinePointAt(pts,total-trim);
  var out=pts.slice(0,at.idx);out.push(at.pt);
  return out;
}
// Classic jet-motion squiggle: resample the polyline at a fixed step and offset alternate
// samples perpendicular to travel, so waypoint density never changes the wave shape.
function zigzagD(pts){
  if(pts.length<2)return polyD(pts);
  var step=7,amp=3.5;
  var total=polylineLength(pts);
  var d='M '+pts[0].x.toFixed(1)+' '+pts[0].y.toFixed(1);
  var flip=1;
  for(var dist=step;dist<total-step*0.5;dist+=step){
    var here=polylinePointAt(pts,dist).pt;
    var ahead=polylinePointAt(pts,Math.min(total,dist+step)).pt;
    var dx=ahead.x-here.x,dy=ahead.y-here.y;
    var len=Math.sqrt(dx*dx+dy*dy)||1;
    d+=' L '+(here.x+(-dy/len)*amp*flip).toFixed(1)+' '+(here.y+(dx/len)*amp*flip).toFixed(1);
    flip=-flip;
  }
  var ep=pts[pts.length-1];
  d+=' L '+ep.x.toFixed(1)+' '+ep.y.toFixed(1);
  return d;
}

function buildDrawnLines(lines){
  var s='';
  for(var li=0;li<lines.length;li++){
    var ln=lines[li];
    if(ln.zone)continue; // coverage zones are drawn under the players by buildZones()
    // Shape entries (circle/rect)
    if(ln.shape){
      var isSel=(selLine===li)||(typeof multiSel!=='undefined'&&multiSel.indexOf('L_'+li)>=0);
      var sw=ln.width||2;
      if(ln.shape==='circle'){
        var cx3=(ln.x1+ln.x2)/2,cy3=(ln.y1+ln.y2)/2;
        var rx3=Math.abs(ln.x2-ln.x1)/2,ry3=Math.abs(ln.y2-ln.y1)/2;
        s+='<ellipse cx="'+cx3+'" cy="'+cy3+'" rx="'+(rx3+5)+'" ry="'+(ry3+5)+'" fill="transparent" stroke="transparent" stroke-width="10" data-linesel="'+li+'" style="cursor:pointer"/>';
        s+='<ellipse cx="'+cx3+'" cy="'+cy3+'" rx="'+rx3+'" ry="'+ry3+'" fill="none" stroke="'+ln.color+'" stroke-width="'+sw+'" data-line="'+li+'"'+(isSel?' filter="url(#selGlow)"':'')+'/>';
      }else{
        var sx3=Math.min(ln.x1,ln.x2),sy3=Math.min(ln.y1,ln.y2);
        var sw3=Math.abs(ln.x2-ln.x1),sh3=Math.abs(ln.y2-ln.y1);
        s+='<rect x="'+(sx3-5)+'" y="'+(sy3-5)+'" width="'+(sw3+10)+'" height="'+(sh3+10)+'" fill="transparent" stroke="transparent" data-linesel="'+li+'" style="cursor:pointer"/>';
        s+='<rect x="'+sx3+'" y="'+sy3+'" width="'+sw3+'" height="'+sh3+'" rx="2" fill="none" stroke="'+ln.color+'" stroke-width="'+sw+'" data-line="'+li+'"'+(isSel?' filter="url(#selGlow)"':'')+'/>';
      }
      continue;
    }
    if(!ln.pts||ln.pts.length<2)continue;
    var isCurved=(ln.style==='curved'||ln.style==='curvedarrow'||ln.style==='curvedblock'||ln.style==='curveddot');
    var dLine='M '+ln.pts[0].x.toFixed(1)+' '+ln.pts[0].y.toFixed(1);
    for(var pi=1;pi<ln.pts.length;pi++){
      dLine+=' L '+ln.pts[pi].x.toFixed(1)+' '+ln.pts[pi].y.toFixed(1);
    }
    var isArrow=(ln.style==='arrow'||ln.style==='curvedarrow');
    // For arrow styles, shorten the path so it ends at the arrowhead base
    var drawPts=ln.pts;
    var arrowSz=0;
    if(isArrow&&ln.pts.length>=2){
      arrowSz=Math.max(10,ln.width*4);
      var ep0=ln.pts[ln.pts.length-1];
      var lp0=ln.pts[Math.max(0,ln.pts.length-2)];
      var ang0=Math.atan2(ep0.y-lp0.y,ep0.x-lp0.x);
      // Create shortened points array — pull last point back by arrow size
      drawPts=[];
      for(var ci=0;ci<ln.pts.length;ci++)drawPts.push({x:ln.pts[ci].x,y:ln.pts[ci].y});
      drawPts[drawPts.length-1]={x:ep0.x-arrowSz*0.7*Math.cos(ang0),y:ep0.y-arrowSz*0.7*Math.sin(ang0)};
    }
    var dLineShort='M '+drawPts[0].x.toFixed(1)+' '+drawPts[0].y.toFixed(1);
    for(var pi2=1;pi2<drawPts.length;pi2++){dLineShort+=' L '+drawPts[pi2].x.toFixed(1)+' '+drawPts[pi2].y.toFixed(1)}
    var d=isArrow?(isCurved?smoothPath(drawPts):dLineShort):(isCurved?smoothPath(ln.pts):dLine);
    var isSel=(selLine===li)||(typeof multiSel!=='undefined'&&multiSel.indexOf('L_'+li)>=0);
    var dash=(ln.dashed||ln.style==='dashed')?' stroke-dasharray="8,5"':'';
    // Wider invisible hit area for clicking to select (always straight for hit testing)
    s+='<path d="'+dLine+'" fill="none" stroke="transparent" stroke-width="'+(Math.max(10,ln.width+8))+'" data-linesel="'+li+'" style="cursor:pointer"/>';
    if(ln.motion&&ln.pts.length>=2){
      // Motion head treatment: first `mfrac` of the line is a squiggle (zig) or dashed,
      // the rest renders as a solid straight tail. Endpoint art (arrow etc.) is unaffected.
      var mBase=isArrow?drawPts:ln.pts;
      var mSplit=splitPtsAtFrac(mBase,(ln.mfrac==null)?1:ln.mfrac);
      var mHeadD=(ln.motion==='dash')?polyD(mSplit.head):zigzagD(mSplit.head);
      var mHeadDash=(ln.motion==='dash')?' stroke-dasharray="8,5"':'';
      var mSelGlow=(isSel?' filter="url(#selGlow)"':'');
      s+='<path d="'+mHeadD+'" fill="none" stroke="'+ln.color+'" stroke-width="'+ln.width+'" stroke-linecap="round" stroke-linejoin="round"'+mHeadDash+' data-line="'+li+'"'+mSelGlow+'/>';
      if(mSplit.tail.length>=2)s+='<path d="'+polyD(mSplit.tail)+'" fill="none" stroke="'+ln.color+'" stroke-width="'+ln.width+'" stroke-linecap="round" stroke-linejoin="round" data-line="'+li+'"'+mSelGlow+'/>';
    } else {
      s+='<path d="'+d+'" fill="none" stroke="'+ln.color+'" stroke-width="'+ln.width+'" stroke-linecap="round" stroke-linejoin="round"'+dash+' data-line="'+li+'"'+(isSel?' filter="url(#selGlow)"':'')+'/>';
    }
    // Arrow endpoint
    if(isArrow&&ln.pts.length>=2){
      var ep=ln.pts[ln.pts.length-1];
      var lp=ln.pts[Math.max(0,ln.pts.length-2)];
      var ang=Math.atan2(ep.y-lp.y,ep.x-lp.x);
      var sz=arrowSz;
      var spread=0.45;
      var ax1=ep.x-sz*Math.cos(ang-spread),ay1=ep.y-sz*Math.sin(ang-spread);
      var ax2=ep.x-sz*Math.cos(ang+spread),ay2=ep.y-sz*Math.sin(ang+spread);
      s+='<polygon points="'+ep.x.toFixed(1)+','+ep.y.toFixed(1)+' '+ax1.toFixed(1)+','+ay1.toFixed(1)+' '+ax2.toFixed(1)+','+ay2.toFixed(1)+'" fill="'+ln.color+'" data-line="'+li+'"/>';
    }
    // Block endpoint: flat perpendicular cap
    if((ln.style==='block'||ln.style==='curvedblock')&&ln.pts.length>=2){
      var bep=ln.pts[ln.pts.length-1];
      var blp=ln.pts[Math.max(0,ln.pts.length-3)];
      var bang=Math.atan2(bep.y-blp.y,bep.x-blp.x);
      var bsz=Math.max(7,ln.width*3);
      var bx1=bep.x+bsz*Math.cos(bang+1.57),by1=bep.y+bsz*Math.sin(bang+1.57);
      var bx2=bep.x+bsz*Math.cos(bang-1.57),by2=bep.y+bsz*Math.sin(bang-1.57);
      s+='<line x1="'+bx1.toFixed(1)+'" y1="'+by1.toFixed(1)+'" x2="'+bx2.toFixed(1)+'" y2="'+by2.toFixed(1)+'" stroke="'+ln.color+'" stroke-width="2.5" stroke-linecap="round" data-line="'+li+'"/>';
    }
    // Dot endpoint: filled circle
    if((ln.style==='dot'||ln.style==='curveddot')&&ln.pts.length>=2){
      var dep=ln.pts[ln.pts.length-1];
      var dr=Math.max(4,ln.width*2);
      s+='<circle cx="'+dep.x.toFixed(1)+'" cy="'+dep.y.toFixed(1)+'" r="'+dr+'" fill="'+ln.color+'" data-line="'+li+'"/>';
    }
    // Waypoint handles when selected (all points are draggable)
    if(isSel){
      for(var hi=0;hi<ln.pts.length;hi++){
        var hp=ln.pts[hi];
        s+='<circle cx="'+hp.x.toFixed(1)+'" cy="'+hp.y.toFixed(1)+'" r="5" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" data-lnpt="'+li+'_'+hi+'" style="cursor:grab" opacity="0.9"/>';
      }
      // Midpoint circles for adding waypoints between existing points
      for(var mj=0;mj<ln.pts.length-1;mj++){
        var mp1=ln.pts[mj],mp2=ln.pts[mj+1];
        var mmx=(mp1.x+mp2.x)/2,mmy=(mp1.y+mp2.y)/2;
        s+='<circle cx="'+mmx.toFixed(1)+'" cy="'+mmy.toFixed(1)+'" r="4" fill="rgba(139,92,246,0.3)" stroke="#8b5cf6" stroke-width="1" data-lnmid="'+li+'_'+mj+'" style="cursor:copy" opacity="0.6"/>';
      }
    }
  }
  return s;
}

function playerColor(side){
  // New color scheme
  if(side==='wr') return '#cc0000';   // Red - WR
  if(side==='rb') return '#22862a';   // Green - RB/FB
  if(side==='te') return '#d4a017';   // Yellow/Gold - TE
  if(side==='qb') return '#222222';   // Black outline - QB
  if(side==='ol') return '#222222';   // Black outline - OL
  if(side==='c')  return '#222222';   // Black outline - Center
  if(side==='dl') return '#0055cc';
  if(side==='lb') return '#0055cc';
  if(side==='db') return '#0055cc';
  return '#666';
}

// Default route end-cap by player role: linemen (OL/Center) block, so their hand-drawn lines default
// to the block bar; everyone else defaults to an arrow. The per-route end picker can still override.
function defaultRouteEnd(side){return (side==='ol'||side==='c')?'block':'arrow';}

function buildPlayers(players,asgn,sel,prefix,isDef,customLabels,routePtsMap,renderRoutes,dirDown,playerNotes){
  var s='';var routeSvg='';var keys=Object.keys(players);
  var cl=customLabels||{};
  var rpm=routePtsMap||{};
  var showRoutes=(renderRoutes!==undefined)?renderRoutes:!isDef;

  // Routes (collected separately, appended after players)
  if(showRoutes){
    for(var ri=0;ri<keys.length;ri++){
      var rk2=keys[ri],rp=players[rk2],ra=asgn[rk2];
      if(!ra||!ROUTES[ra])continue;
      var rt=ROUTES[ra];
      var isRight=rp.x>CX;
      var pts=(rpm[rk2]&&rpm[rk2].length>=2)?rpm[rk2]:routePath(ra,rp.x,rp.y,isRight,dirDown);
      if(pts.length<2)continue;
      routeGeom[prefix+rk2]=pts.map(function(q){return{x:q.x,y:q.y}});
      var isMot=rt.t==='motion',isBlk=rt.t==='block';
      // Offset the start point off the player so the line doesn't begin inside the marker —
      // r=11 clears the offensive circle; r=13 clears the defender's letter (defense is text-only).
      var drawPts=pts;
      if(pts.length>=2){
        var r0=isDef?13:11;
        var ang0=Math.atan2(pts[1].y-pts[0].y,pts[1].x-pts[0].x);
        drawPts=[{x:pts[0].x+r0*Math.cos(ang0),y:pts[0].y+r0*Math.sin(ang0)}];
        for(var dp0=1;dp0<pts.length;dp0++)drawPts.push(pts[dp0]);
      }
      var d;
      // Hand-drawn (custom) routes draw STRAIGHT segments between waypoints — each midpoint drag
      // creates its own bend without smoothing across other segments.
      // ALSO: when the player is currently selected (route being edited), render straight segments
      // so the user sees exactly where each waypoint is — smoothing while editing makes it look
      // like one continuous curve, hiding the segment structure.
      var isThisSelTmp=(sel===rk2&&((isDef&&selSide==='def')||(!isDef&&selSide==='off')));
      // Per-segment curve bows for this player, if any (dragged via the midpoint handle).
      var _curCard=bpCard();
      var rcurves=(_curCard&&_curCard.routeCurves)?_curCard.routeCurves[rk2]:null;
      var hasCurve=!!(rcurves&&Object.keys(rcurves).length>0);
      var noSmooth=(ra==='post'||ra==='corner'||ra==='dig'||ra==='out'||ra==='hitch'||ra==='comeback'||ra==='slant'||ra==='custom'||isThisSelTmp||hasCurve);
      var usedSmooth=(!isBlk&&!isMot&&!noSmooth&&drawPts.length>=3);
      if(usedSmooth){d=smoothPath(drawPts)}
      else{d=routeSegD(drawPts,hasCurve?rcurves:null)}
      // For 'custom' (hand-drawn) routes, apply per-player style options: line style (solid/dashed/dotted),
      // width (thin/med/thick), and end-cap (arrow/block/dot/none). Other route types keep their built-in look.
      // buildPlayers has no `card` parameter — reach for the active card via the global `cards` array.
      var _bpCard=bpCard();
      var customStyle=(ra==='custom'&&_bpCard&&_bpCard.routeStyle&&_bpCard.routeStyle[rk2])?_bpCard.routeStyle[rk2]:null;
      // Per-player route color override (Line tab). Works for ANY route type, not just custom;
      // falls back to the route category's built-in color when no override is set.
      var _rsForColor=(_bpCard&&_bpCard.routeStyle&&_bpCard.routeStyle[rk2])?_bpCard.routeStyle[rk2]:null;
      var rtColor=(_rsForColor&&_rsForColor.color)?_rsForColor.color:rt.c;
      var dashStr=isMot?' stroke-dasharray="6,4"':'';
      if(customStyle){
        if(customStyle.style==='dashed')dashStr=' stroke-dasharray="8,5"';
        else if(customStyle.style==='dotted')dashStr=' stroke-dasharray="2,5"';
        else dashStr='';
      }
      // Bump stroke when this player is being edited so the line stays clearly visible under
      // the waypoint handles on iPad (where the handles + finger occlusion can hide a thin line).
      var isThisSel=(sel===rk2&&((isDef&&selSide==='def')||(!isDef&&selSide==='off')));
      var baseSw=isBlk?2.5:2;
      if(customStyle){
        baseSw=customStyle.width==='thin'?1.5:customStyle.width==='thick'?4:2.5;
      } else if(ra==='custom'){
        baseSw=2.5; // hand-drawn (green-anchor) routes default to medium thickness, matching the Line popup default
      }
      var sw=baseSw+(isThisSel?1.5:0);
      // (route + hit paths are rendered below, after the end-trim is computed so the visible stroke
      //  can be pulled back under the arrow/bar cap)
      var ep=pts[pts.length-1];
      // Reference point the line ARRIVES from at the endpoint. For a bowed last segment this is the
      // quadratic's control point, so the arrow/cap follows the curve's tangent rather than the
      // straight chord between the last two waypoints.
      var endRef=pts.length>=2?pts[pts.length-2]:ep;
      if(pts.length>=2&&rcurves){
        var _ls=pts.length-2,_lc=rcurves[_ls];
        if(_lc){
          var _lm=routeSegMid(pts[_ls],pts[_ls+1],_lc);
          endRef={x:2*_lm.x-(pts[_ls].x+pts[_ls+1].x)/2, y:2*_lm.y-(pts[_ls].y+pts[_ls+1].y)/2};
        }
      }
      // Custom-route endpoint cap — overrides default arrow/block. Falls back to arrow for normal routes.
      var customEnd=customStyle?customStyle.end:null;
      // Effective end-cap for a hand-drawn route: an explicit style wins; otherwise default by role —
      // linemen (OL/C) get the block bar, everyone else gets an arrow.
      var effEnd=customEnd;
      if(ra==='custom'&&!effEnd)effEnd=defaultRouteEnd(rp.side);
      // End-trim: pull the VISIBLE stroke back from the true endpoint so its round cap tucks under the
      // arrow head / end bar instead of poking past it. The cap art still anchors at the real ep, and
      // the (full-length) hit path is unaffected so the tip stays clickable.
      var endTrim=0;
      var blkCap=isBlk?(rt.cap||'bar'):null; // typed block assignments carry their own endpoint symbol
      if(blkCap==='arrow'){endTrim=Math.max(8,sw*4)*0.8;}                              // movement block: arrow head
      else if(blkCap==='x'){endTrim=4;}                                                // cut: X sits on the tip
      else if(blkCap||(ra==='custom'&&effEnd==='block')){endTrim=Math.max(1.5,sw*0.7);} // end bar / cup / twin bar
      else if(ra==='custom'&&(effEnd==='none'||effEnd==='dot')){endTrim=0;}            // no cap / dot
      else{endTrim=Math.max(8,sw*4)*0.8;}                                              // arrow head
      var dDraw=d;
      if(endTrim>0&&!usedSmooth&&pts.length>=2){
        var _tdx=ep.x-endRef.x,_tdy=ep.y-endRef.y,_tdl=Math.sqrt(_tdx*_tdx+_tdy*_tdy)||1;
        if(_tdl>endTrim+0.5){
          var epDraw={x:ep.x-endTrim*_tdx/_tdl, y:ep.y-endTrim*_tdy/_tdl};
          dDraw=routeSegD(drawPts,hasCurve?rcurves:null,epDraw);
        }
      }
      // Per-segment styling (or a whole-route squiggle): each leg renders its own stroke.
      // Squiggle legs resample any curve bow first so the wave rides the curve. The normal
      // single-path rendering below is untouched when neither applies.
      var segStyles=(_bpCard&&_bpCard.routeSegStyle)?_bpCard.routeSegStyle[rk2]:null;
      if(segStyles&&Object.keys(segStyles).length===0)segStyles=null;
      var wholeZigRt=(customStyle&&customStyle.style==='zig');
      if((segStyles||wholeZigRt)&&drawPts.length>=2){
        var rtBaseStyle=wholeZigRt?'zig':(customStyle&&customStyle.style==='dashed'?'dashed':'solid');
        for(var sgi2=0;sgi2<drawPts.length-1;sgi2++){
          var sgSt=(segStyles&&segStyles[sgi2])||rtBaseStyle;
          var sgSample=routeSegSample(drawPts[sgi2],drawPts[sgi2+1],(hasCurve&&rcurves)?rcurves[sgi2]:null);
          if(sgi2===drawPts.length-2&&endTrim>0)sgSample=trimPolyEnd(sgSample,endTrim);
          var sgD=(sgSt==='zig')?zigzagD(sgSample):polyD(sgSample);
          var sgDash=(sgSt==='dashed')?' stroke-dasharray="8,5"':'';
          routeSvg+='<path d="'+sgD+'" fill="none" stroke="'+rtColor+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"'+sgDash+' data-route="'+rk2+'"/>';
        }
      } else {
        routeSvg+='<path d="'+dDraw+'" fill="none" stroke="'+rtColor+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"'+dashStr+' data-route="'+rk2+'"/>';
      }
      // Invisible hit-area uses the full-length path so clicking near the tip still selects the route.
      routeSvg+='<path d="'+d+'" fill="none" stroke="transparent" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" data-routehit="'+prefix+rk2+'" style="cursor:pointer"/>';
      if(ra==='custom'&&effEnd==='none'){
        // no endpoint marker
      } else if(ra==='custom'&&effEnd==='dot'){
        routeSvg+='<circle cx="'+ep.x.toFixed(1)+'" cy="'+ep.y.toFixed(1)+'" r="5" fill="'+rtColor+'"/>';
      } else if(ra==='custom'&&effEnd==='block'){
        if(pts.length>=2){
          var lpB=endRef;
          var angB=Math.atan2(ep.y-lpB.y,ep.x-lpB.x);
          var bpx1=ep.x+7*Math.cos(angB+1.57),bpy1=ep.y+7*Math.sin(angB+1.57);
          var bpx2=ep.x+7*Math.cos(angB-1.57),bpy2=ep.y+7*Math.sin(angB-1.57);
          routeSvg+='<line x1="'+bpx1+'" y1="'+bpy1+'" x2="'+bpx2+'" y2="'+bpy2+'" stroke="'+rtColor+'" stroke-width="2.5" stroke-linecap="round"/>';
        }
      } else if(!isBlk){
        // Default: arrow tip — match the freehand pen's arrow (max(10, sw*4), spread 0.45)
        if(pts.length>=2){
          var lp=endRef;
          var ang=Math.atan2(ep.y-lp.y,ep.x-lp.x);
          var arrSz=Math.max(10,sw*4);
          var arrSpread=0.45;
          var ax1=ep.x-arrSz*Math.cos(ang-arrSpread),ay1=ep.y-arrSz*Math.sin(ang-arrSpread);
          var ax2=ep.x-arrSz*Math.cos(ang+arrSpread),ay2=ep.y-arrSz*Math.sin(ang+arrSpread);
          routeSvg+='<polygon points="'+ep.x+','+ep.y+' '+ax1+','+ay1+' '+ax2+','+ay2+'" fill="'+rtColor+'"/>';
        }
      } else {
        // Typed block assignment — endpoint symbol chosen by the route's cap type.
        if(pts.length>=2){
          var lp2=endRef;
          var ang2=Math.atan2(ep.y-lp2.y,ep.x-lp2.x);
          if(blkCap==='cup'){
            // Pass set: cup bulges along the direction of travel, opening back toward the LOS.
            var cupR=9;
            var cu1x=ep.x+cupR*Math.cos(ang2+1.57),cu1y=ep.y+cupR*Math.sin(ang2+1.57);
            var cu2x=ep.x+cupR*Math.cos(ang2-1.57),cu2y=ep.y+cupR*Math.sin(ang2-1.57);
            var cufx=ep.x+cupR*1.4*Math.cos(ang2),cufy=ep.y+cupR*1.4*Math.sin(ang2);
            routeSvg+='<path d="M '+cu1x.toFixed(1)+' '+cu1y.toFixed(1)+' Q '+cufx.toFixed(1)+' '+cufy.toFixed(1)+' '+cu2x.toFixed(1)+' '+cu2y.toFixed(1)+'" fill="none" stroke="'+rtColor+'" stroke-width="3" stroke-linecap="round"/>';
          } else if(blkCap==='arrow'){
            var arrSzB=Math.max(10,sw*4);
            var abx1=ep.x-arrSzB*Math.cos(ang2-0.45),aby1=ep.y-arrSzB*Math.sin(ang2-0.45);
            var abx2=ep.x-arrSzB*Math.cos(ang2+0.45),aby2=ep.y-arrSzB*Math.sin(ang2+0.45);
            routeSvg+='<polygon points="'+ep.x+','+ep.y+' '+abx1+','+aby1+' '+abx2+','+aby2+'" fill="'+rtColor+'"/>';
          } else if(blkCap==='x'){
            var xr=5.5;
            routeSvg+='<line x1="'+(ep.x-xr)+'" y1="'+(ep.y-xr)+'" x2="'+(ep.x+xr)+'" y2="'+(ep.y+xr)+'" stroke="'+rtColor+'" stroke-width="2.5" stroke-linecap="round"/>';
            routeSvg+='<line x1="'+(ep.x-xr)+'" y1="'+(ep.y+xr)+'" x2="'+(ep.x+xr)+'" y2="'+(ep.y-xr)+'" stroke="'+rtColor+'" stroke-width="2.5" stroke-linecap="round"/>';
          } else if(blkCap==='bar2'){
            // Combo/double-team: twin parallel bars stacked along the line.
            for(var b2i=0;b2i<2;b2i++){
              var b2off=b2i*4.5;
              var b2x=ep.x-b2off*Math.cos(ang2),b2y=ep.y-b2off*Math.sin(ang2);
              var q1x=b2x+7*Math.cos(ang2+1.57),q1y=b2y+7*Math.sin(ang2+1.57);
              var q2x=b2x+7*Math.cos(ang2-1.57),q2y=b2y+7*Math.sin(ang2-1.57);
              routeSvg+='<line x1="'+q1x+'" y1="'+q1y+'" x2="'+q2x+'" y2="'+q2y+'" stroke="'+rtColor+'" stroke-width="2.5" stroke-linecap="round"/>';
            }
          } else {
            var px1=ep.x+7*Math.cos(ang2+1.57),py1=ep.y+7*Math.sin(ang2+1.57);
            var px2=ep.x+7*Math.cos(ang2-1.57),py2=ep.y+7*Math.sin(ang2-1.57);
            routeSvg+='<line x1="'+px1+'" y1="'+py1+'" x2="'+px2+'" y2="'+py2+'" stroke="'+rtColor+'" stroke-width="2.5" stroke-linecap="round"/>';
          }
        }
      }
    }
  }

  // Player shapes
  for(var pi=0;pi<keys.length;pi++){
    var pk=keys[pi],pp=players[pk];
    var isSel=(sel===pk&&((isDef&&selSide==='def')||(!isDef&&selSide==='off')));
    var inMultiSel=multiSel.indexOf((isDef?'d_':'o_')+pk)>=0;
    var showSelBox=isSel||inMultiSel; // dashed box appears for single OR multi selection
    var col=playerColor(pp.side);
    var dp=prefix+pk;
    var R=11; // circle radius
    var lbl=cl[pk]||pp.l; // custom label or default
    var fs=lbl.length>2?8:lbl.length>1?9:10; // auto font size
    // Option read keys: a triangle, square or circle drawn around the player.
    var rmk=bpCard()&&bpCard().readMk&&bpCard().readMk[(isDef?'d_':'o_')+pk];
    if(rmk){var rcx=pp.x,rcy=pp.y,rst='fill="none" stroke="#cc0000" stroke-width="2" stroke-linejoin="round" pointer-events="none"';
      if(rmk==='tri')s+='<polygon points="'+rcx+','+(rcy-20)+' '+(rcx-18)+','+(rcy+12)+' '+(rcx+18)+','+(rcy+12)+'" '+rst+'/>';
      else if(rmk==='sq')s+='<rect x="'+(rcx-15)+'" y="'+(rcy-14)+'" width="30" height="28" '+rst+'/>';
      else if(rmk==='circ')s+='<circle cx="'+rcx+'" cy="'+rcy+'" r="16" '+rst+'/>'}

    if(isDef){
      // Defense: text only - just the letter, no shapes
      var customDefCol=customLabels&&customLabels._dc&&customLabels._dc[pk];
      var defCol=isSel?'#8b5cf6':(customDefCol||'#222222');
      var dfs=lbl.length>2?14:18;
      s+='<rect x="'+(pp.x-14)+'" y="'+(pp.y-10)+'" width="28" height="20" fill="transparent" data-dp="'+dp+'" style="cursor:pointer"/>';
      s+='<text x="'+pp.x+'" y="'+(pp.y+5)+'" text-anchor="middle" fill="'+defCol+'" font-size="'+dfs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';
      if(showSelBox){s+='<rect x="'+(pp.x-16)+'" y="'+(pp.y-13)+'" width="32" height="26" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
      // Auto-positioned assignment label below defender
      var pnMap=playerNotes||{};
      if(pnMap[pk]){
        var noteCol=isSel?'#8b5cf6':'#cc0000';
        s+='<text x="'+pp.x+'" y="'+(pp.y+20)+'" text-anchor="middle" fill="'+noteCol+'" font-size="9" font-family="Arial,sans-serif" font-weight="bold" font-style="italic" pointer-events="none">'+esc(pnMap[pk])+'</text>';
      }
    } else if(pp.side==='c'){
      // CENTER: black-outline square, white fill
      var sz=9;
      s+='<rect x="'+(pp.x-sz)+'" y="'+(pp.y-sz)+'" width="'+(sz*2)+'" height="'+(sz*2)+'" rx="1" fill="'+(isSel?'#8b5cf6':'#fff')+'" stroke="'+(isSel?'#8b5cf6':'#222')+'" stroke-width="2" data-dp="'+dp+'" style="cursor:pointer"/>';
      // Defensive shade overlay on Center (left/right/full)
      var cShade=(bpCard()&&bpCard().olShade&&bpCard().olShade[pk])||null;
      if(cShade==='left'){s+='<rect x="'+(pp.x-sz+2)+'" y="'+(pp.y-sz+2)+'" width="'+(sz-2)+'" height="'+(sz*2-4)+'" rx="1" fill="#222" pointer-events="none"/>';}
      else if(cShade==='right'){s+='<rect x="'+(pp.x)+'" y="'+(pp.y-sz+2)+'" width="'+(sz-2)+'" height="'+(sz*2-4)+'" rx="1" fill="#222" pointer-events="none"/>';}
      else if(cShade==='full'){s+='<rect x="'+(pp.x-sz+2)+'" y="'+(pp.y-sz+2)+'" width="'+(sz*2-4)+'" height="'+(sz*2-4)+'" rx="1" fill="#222" pointer-events="none"/>';}
      if(cl[pk]){s+='<text x="'+pp.x+'" y="'+(pp.y+3)+'" text-anchor="middle" fill="'+(isSel?'#fff':(cShade==='full'?'#fff':'#222'))+'" font-size="'+fs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';}
      if(showSelBox){s+='<rect x="'+(pp.x-sz-3)+'" y="'+(pp.y-sz-3)+'" width="'+(sz*2+6)+'" height="'+(sz*2+6)+'" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
    } else if(pp.side==='ol'){
      // OL: small black-outline oval — horizontal (wider than tall)
      var orx=11,ory=8;if(bpCard()&&bpCard().oShape==='circle'){orx=10;ory=10}
      s+='<ellipse cx="'+pp.x+'" cy="'+pp.y+'" rx="'+orx+'" ry="'+ory+'" fill="'+(isSel?'#8b5cf6':'#fff')+'" stroke="'+(isSel?'#8b5cf6':'#222')+'" stroke-width="2" data-dp="'+dp+'" style="cursor:pointer"/>';
      // Defensive shade overlay — left/right half or full
      var oShade=(bpCard()&&bpCard().olShade&&bpCard().olShade[pk])||null;
      if(oShade==='left'){s+='<path d="M '+pp.x+' '+(pp.y-ory+1)+' A '+(orx-1)+' '+(ory-1)+' 0 0 0 '+pp.x+' '+(pp.y+ory-1)+' Z" fill="#222" pointer-events="none"/>';}
      else if(oShade==='right'){s+='<path d="M '+pp.x+' '+(pp.y-ory+1)+' A '+(orx-1)+' '+(ory-1)+' 0 0 1 '+pp.x+' '+(pp.y+ory-1)+' Z" fill="#222" pointer-events="none"/>';}
      else if(oShade==='full'){s+='<ellipse cx="'+pp.x+'" cy="'+pp.y+'" rx="'+(orx-1)+'" ry="'+(ory-1)+'" fill="#222" pointer-events="none"/>';}
      if(cl[pk]){s+='<text x="'+pp.x+'" y="'+(pp.y+3)+'" text-anchor="middle" fill="'+(isSel?'#fff':(oShade==='full'?'#fff':'#222'))+'" font-size="'+fs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';}
      if(showSelBox){s+='<rect x="'+(pp.x-orx-3)+'" y="'+(pp.y-ory-3)+'" width="'+(orx*2+6)+'" height="'+(ory*2+6)+'" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
    } else if((pp.side==='qb'||pp.side==='wr'||pp.side==='rb'||pp.side==='te')&&bpCard()&&bpCard().pShape&&bpCard().pShape[pk]==='letter'){
      // Per-player standalone letter — mirrors the defense look (no oval, just the label)
      var customOc=cl._pc&&cl._pc[pk];
      var ocol=isSel?'#8b5cf6':(customOc||'#222222');
      var ofs=lbl.length>2?12:16;
      s+='<rect x="'+(pp.x-14)+'" y="'+(pp.y-10)+'" width="28" height="20" fill="transparent" data-dp="'+dp+'" style="cursor:pointer"/>';
      s+='<text x="'+pp.x+'" y="'+(pp.y+5)+'" text-anchor="middle" fill="'+ocol+'" font-size="'+ofs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';
      if(showSelBox){s+='<rect x="'+(pp.x-16)+'" y="'+(pp.y-12)+'" width="32" height="24" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
    } else if(pp.side==='qb'){
      // QB: same oval size + black border as the OL
      var qlbl=cl[pk]||'Q';
      var qfs=qlbl.length>2?8:qlbl.length>1?9:10;
      var qrx=11,qry=8;if(bpCard()&&bpCard().oShape==='circle'){qrx=10;qry=10}
      s+='<ellipse cx="'+pp.x+'" cy="'+pp.y+'" rx="'+qrx+'" ry="'+qry+'" fill="'+(isSel?'#8b5cf6':'#fff')+'" stroke="'+(isSel?'#8b5cf6':'#222')+'" stroke-width="2" data-dp="'+dp+'" style="cursor:pointer"/>';
      s+='<text x="'+pp.x+'" y="'+(pp.y+3)+'" text-anchor="middle" fill="'+(isSel?'#fff':'#222')+'" font-size="'+qfs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+qlbl+'</text>';
      if(showSelBox){s+='<rect x="'+(pp.x-qrx-3)+'" y="'+(pp.y-qry-3)+'" width="'+(qrx*2+6)+'" height="'+(qry*2+6)+'" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
    } else if(pp.side==='wr'||pp.side==='rb'||pp.side==='te'){
      // Skill players: same oval size as the OL, colored fill, uniform black border.
      // In the card's "white" style the fill goes white and the label flips to black
      // (a custom per-player color still wins; white fills always get black text).
      var defFills={'wr':['#cc0000','#990000'],'rb':['#22862a','#1a6b21'],'te':['#d4a017','#b8860b']};
      var customPc=cl._pc&&cl._pc[pk];
      var oSty=(bpCard()&&bpCard().oStyle)||'color';
      var effFill=customPc||(oSty==='white'?'#ffffff':defFills[pp.side][0]);
      var whiteFill=(effFill.toLowerCase()==='#ffffff'||effFill.toLowerCase()==='#fff');
      var pFill=isSel?'#8b5cf6':effFill;
      var pStroke=isSel?'#8b5cf6':'#222';
      var pTxt=isSel?'#fff':(whiteFill?'#222':'#fff');
      var srx=11,sry=8;if(bpCard()&&bpCard().oShape==='circle'){srx=10;sry=10}
      s+='<ellipse cx="'+pp.x+'" cy="'+pp.y+'" rx="'+srx+'" ry="'+sry+'" fill="'+pFill+'" stroke="'+pStroke+'" stroke-width="2" data-dp="'+dp+'" style="cursor:pointer"/>';
      s+='<text x="'+pp.x+'" y="'+(pp.y+3)+'" text-anchor="middle" fill="'+pTxt+'" font-size="'+fs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';
      if(showSelBox){s+='<rect x="'+(pp.x-srx-3)+'" y="'+(pp.y-sry-3)+'" width="'+(srx*2+6)+'" height="'+(sry*2+6)+'" fill="none" stroke="#4A90D9" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>'}
    } else {
      var customPc2=cl._pc&&cl._pc[pk];
      var oFill=isSel?'#8b5cf6':(customPc2||'#888');
      var oStroke=isSel?'#8b5cf6':(customPc2||'#666');
      s+='<circle cx="'+pp.x+'" cy="'+pp.y+'" r="'+R+'" fill="'+oFill+'" stroke="'+oStroke+'" stroke-width="1.5" data-dp="'+dp+'" style="cursor:pointer"/>';
      s+='<text x="'+pp.x+'" y="'+(pp.y+4)+'" text-anchor="middle" fill="#fff" font-size="'+fs+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+lbl+'</text>';
    }
  }
  // Append routes on top of all player shapes
  s+=routeSvg;
  return s;
}

// ===== WAYPOINT HANDLES =====
// Corner handles to resize the selected shape or zone.
function buildShapeHandles(card){
  if(selLine===null||selLine===undefined)return'';
  var ln=getCurLines(card)[selLine];if(!ln||!ln.shape)return'';
  var x1=Math.min(ln.x1,ln.x2),x2=Math.max(ln.x1,ln.x2),y1=Math.min(ln.y1,ln.y2),y2=Math.max(ln.y1,ln.y2);
  var C=[[x1,y1],[x2,y1],[x2,y2],[x1,y2]],s='<rect x="'+x1+'" y="'+y1+'" width="'+(x2-x1)+'" height="'+(y2-y1)+'" fill="none" stroke="#8b5cf6" stroke-width="1" stroke-dasharray="4,3" pointer-events="none"/>';
  for(var i=0;i<4;i++){
    s+='<circle cx="'+C[i][0]+'" cy="'+C[i][1]+'" r="14" fill="transparent" data-shph="'+selLine+'_'+i+'" style="cursor:'+(i%2?'nesw':'nwse')+'-resize"/>';
    s+='<rect x="'+(C[i][0]-5)+'" y="'+(C[i][1]-5)+'" width="10" height="10" rx="2" fill="#fff" stroke="#8b5cf6" stroke-width="2" pointer-events="none"/>';
  }
  return s;
}
// ===== CLEAN ROUTE BREAKS: yard snapping + live measurements while dragging route/line points =====
var JB_XPY=FIELD_W/53.333; // px per yard across the field (12)
// Off by default: snapping on the field is opt-in (Tools, or the Snap chip on a player's Routes tab). The route editor always snaps.
function jbSnapOn(){try{return localStorage.getItem('jbSnap')==='1'}catch(e){return false}}
function jbLosY(){var pd=(appMode==='playdesign'&&viewPerspective==='def')||(appMode!=='playdesign'&&viewPerspective==='off');return pd?PD_LOS_Y:LOS_Y}
// Snap a dragged point relative to the previous point of its route: depth to whole yards from the LOS,
// and the break to a clean 0/45/90 degree angle when it's close (within 8 degrees).
function jbSnapPt(prev,x,y){
  if(!prev)return {x:x,y:y};
  var los=jbLosY();
  var dx=x-prev.x,dy=y-prev.y,len=Math.sqrt(dx*dx+dy*dy);
  if(len<4)return {x:x,y:y};
  var a=Math.atan2(dy,dx)*180/Math.PI,q=Math.round(a/45)*45,kind=null;
  if(Math.abs(a-q)<=8){kind=((q%180)+180)%180===0?'h':(((q%180)+180)%180===90?'v':'d')}
  var sy=los-Math.round((los-y)/YPX)*YPX;
  if(kind==='h')return {x:Math.round(x),y:prev.y};
  if(kind==='v')return {x:prev.x,y:sy};
  if(kind==='d'){var ddy=sy-prev.y;var sgn=(Math.cos(q*Math.PI/180)>=0)?1:-1;return {x:prev.x+sgn*Math.abs(ddy),y:sy}}
  return {x:x,y:sy};
}
function jbYdLen(a,b){var dx=(b.x-a.x)/JB_XPY,dy=(b.y-a.y)/YPX;return Math.sqrt(dx*dx+dy*dy)}
function jbBreakDeg(a,b,c){
  var v1x=(a.x-b.x)/JB_XPY,v1y=(a.y-b.y)/YPX,v2x=(c.x-b.x)/JB_XPY,v2y=(c.y-b.y)/YPX;
  var d=Math.sqrt(v1x*v1x+v1y*v1y)*Math.sqrt(v2x*v2x+v2y*v2y);if(!d)return null;
  return Math.round(Math.acos(Math.max(-1,Math.min(1,(v1x*v2x+v1y*v2y)/d)))*180/Math.PI);
}
function jbMeasureTag(x,y,txt,anchor){
  var w=txt.length*6.2+10,ax=anchor==='end'?x-w:anchor==='middle'?x-w/2:x;
  return '<rect x="'+ax.toFixed(1)+'" y="'+(y-9).toFixed(1)+'" width="'+w.toFixed(1)+'" height="14" rx="3" fill="#161614" opacity="0.88"/>'+
    '<text x="'+(ax+w/2).toFixed(1)+'" y="'+(y+1.5).toFixed(1)+'" text-anchor="middle" font-size="9.5" font-weight="700" font-family="Arial,sans-serif" fill="#ffffff">'+txt+'</text>';
}
// Draw depth at every break, the length of the segments touching the dragged point, and its break angle.
function jbShowMeasure(svg,pts,idx){
  if(!svg||!pts||pts.length<2)return;
  var g=svg.querySelector('#jbMeasure');
  if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='jbMeasure';g.setAttribute('pointer-events','none');svg.appendChild(g)}
  var los=jbLosY(),h='';
  for(var i=1;i<pts.length;i++){
    var dep=Math.round((los-pts[i].y)/YPX);
    // Put the depth tag on the side away from the route's legs so it never sits on a line.
    var leftLeg=(pts[i-1].x<pts[i].x-5)||(i<pts.length-1&&pts[i+1].x<pts[i].x-5);
    h+=leftLeg?jbMeasureTag(pts[i].x+9,pts[i].y-10,dep+' Yds','start'):jbMeasureTag(pts[i].x-9,pts[i].y-10,dep+' Yds','end');
  }
  var segs=[];if(idx>0)segs.push(idx-1);if(idx<pts.length-1)segs.push(idx);
  for(var k=0;k<segs.length;k++){
    var a=pts[segs[k]],b=pts[segs[k]+1],L=jbYdLen(a,b);
    var flat=Math.abs(b.x-a.x)>Math.abs(b.y-a.y);
    if(L>=1)h+=flat?jbMeasureTag((a.x+b.x)/2,(a.y+b.y)/2+15,(Math.round(L*2)/2)+' yd','middle'):jbMeasureTag((a.x+b.x)/2+8,(a.y+b.y)/2+4,(Math.round(L*2)/2)+' yd','start');
  }
  if(idx>0&&idx<pts.length-1){var dg=jbBreakDeg(pts[idx-1],pts[idx],pts[idx+1]);if(dg!==null)h+=jbMeasureTag(pts[idx].x+10,pts[idx].y+16,dg+'°','start')}
  g.innerHTML=h;
}
function buildWaypointHandles(card,players){
  if(!selPlayer)return '';
  // Allow anchor + waypoints for offense always, and for defense in both scout mode (to draw
  // defender assignments/blitz paths) and play-design defense view.
  if(selSide!=='off'&&selSide!=='def')return '';
  if(!players[selPlayer])return '';
  var pp=players[selPlayer];
  var pts=card.routePts&&card.routePts[selPlayer];
  var hasRoute=pts&&pts.length>=2;
  var s='';
  // Existing waypoint drag handles (skip index 0 = player position) — only when a route exists
  if(hasRoute){
    var rcv=card.routeCurves&&card.routeCurves[selPlayer];
    // Solid waypoint handles — drag to move that point. The LAST one (route end) is drawn a touch
    // larger as the primary "move the top of the route" anchor, now exposed because the green
    // draw-anchor is offset past it (below).
    for(var i=1;i<pts.length;i++){
      var isEnd=(i===pts.length-1);
      s+='<circle cx="'+pts[i].x.toFixed(1)+'" cy="'+pts[i].y.toFixed(1)+'" r="'+(isEnd?6:5)+'" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" data-wp="'+selPlayer+'_'+i+'" style="cursor:grab" opacity="0.95"/>';
    }
    // Translucent midpoint handles — DRAG to bow that segment into a curve (stored per-segment in
    // routeCurves). The handle sits on the curve's bulge so it tracks where the line actually bends.
    for(var j=0;j<pts.length-1;j++){
      var cseg=rcv&&rcv[j];
      var m=routeSegMid(pts[j],pts[j+1],cseg);
      s+='<circle cx="'+m.x.toFixed(1)+'" cy="'+m.y.toFixed(1)+'" r="4" fill="rgba(120,120,120,0.55)" stroke="#fff" stroke-width="1" data-wpcurve="'+selPlayer+'_'+j+'" style="cursor:grab" opacity="0.9"/>';
    }
  }
  // === CHLK-style "draw anchor" — bright green dot at the route's end (or at the player if no route).
  // Drag from this dot to add a new segment to the route. Each release moves the anchor to the new endpoint
  // so segments chain naturally. The visible-anchor target gets a transparent wider hit area for easy iPad touch.
  var endX = hasRoute ? pts[pts.length-1].x : pp.x;
  var endY = hasRoute ? pts[pts.length-1].y : pp.y;
  var anchorX, anchorY;
  if(!hasRoute){
    // No route yet — float the anchor just above the player so it doesn't overlap the tap target.
    anchorX=endX; anchorY=endY-14;
  } else {
    // Push the green draw-anchor ~20px PAST the route end (beyond the arrow tip) along the final
    // segment's direction. This frees up the endpoint so its solid handle can be grabbed to move
    // the top of the route; a faint dashed stub links the end to the draw-anchor.
    var pPrev=pts.length>=2?pts[pts.length-2]:{x:endX,y:endY-1};
    var eang=Math.atan2(endY-pPrev.y,endX-pPrev.x);
    anchorX=endX+20*Math.cos(eang);
    anchorY=endY+20*Math.sin(eang);
    s+='<line x1="'+endX.toFixed(1)+'" y1="'+endY.toFixed(1)+'" x2="'+anchorX.toFixed(1)+'" y2="'+anchorY.toFixed(1)+'" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="3,3" opacity="0.7" pointer-events="none"/>';
  }
  var prefix=(selSide==='def')?'d_':'o_';
  // Invisible hit area — narrowed to 13 so it no longer reaches back over the endpoint move-handle.
  s+='<circle cx="'+anchorX.toFixed(1)+'" cy="'+anchorY.toFixed(1)+'" r="13" fill="transparent" data-routebuild="'+prefix+selPlayer+'" style="cursor:crosshair"/>';
  // Visible anchor — bright green with a white ring
  s+='<circle cx="'+anchorX.toFixed(1)+'" cy="'+anchorY.toFixed(1)+'" r="7" fill="#22c55e" stroke="#fff" stroke-width="2" data-routebuild="'+prefix+selPlayer+'" style="cursor:crosshair;pointer-events:none"/>';
  return s;
}

// ===== TEXT BOXES =====
// Read-number circle radius: grows with the number's size (drag the corner handle to resize).
function jbBadgeR(sz,txt){return Math.max(5,sz*0.5+txt.length*sz*0.15+2.5)}
function buildTextBoxes(card){
  var s='';
  var tbs=getCurTB(card);
  if(!tbs||!tbs.length)return s;
  for(var i=0;i<tbs.length;i++){
    var tb=tbs[i];
    if(!tb.text)continue;
    var isSel=(selTextBox===i)||(typeof multiSel!=='undefined'&&multiSel.indexOf('B_'+i)>=0);
    if(tb.badge){
      // QB read number: a small circle with the number inside. Drags, edits and styles like a text box.
      var bcol=tb.color||'#cc0000',bsz=tb.size||9,br=jbBadgeR(bsz,String(tb.text)),bcy=tb.y;
      s+='<circle cx="'+tb.x+'" cy="'+bcy+'" r="'+br.toFixed(1)+'" fill="#fff" stroke="'+bcol+'" stroke-width="1.5" data-tb="'+i+'" data-badge="1" style="cursor:move"/>';
      s+='<text x="'+tb.x+'" y="'+(bcy+bsz*0.36).toFixed(1)+'" text-anchor="middle" fill="'+bcol+'" font-size="'+bsz+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">'+esc(String(tb.text))+'</text>';
      if(isSel){s+='<circle cx="'+tb.x+'" cy="'+bcy+'" r="'+(br+4).toFixed(1)+'" fill="none" stroke="#8b5cf6" stroke-width="1" stroke-dasharray="3,2" pointer-events="none"/>';
        var bhx=tb.x+br+6,bhy=bcy+br+6;
        s+='<rect x="'+(bhx-12)+'" y="'+(bhy-12)+'" width="24" height="24" fill="transparent" data-dp="rsz_tb_'+i+'" style="cursor:nwse-resize"/>';
        s+='<rect x="'+(bhx-6)+'" y="'+(bhy-6)+'" width="12" height="12" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" rx="2" data-dp="rsz_tb_'+i+'" style="cursor:nwse-resize;pointer-events:none"/>';
        var bdx=tb.x+br+6,bdy=bcy-br-6;
        s+='<rect x="'+(bdx-15)+'" y="'+(bdy-15)+'" width="30" height="30" fill="transparent" data-tbdup="'+i+'" style="cursor:copy"/>';
        s+='<circle cx="'+bdx+'" cy="'+bdy+'" r="9.5" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" data-tbdup="'+i+'" style="cursor:copy;pointer-events:none"/>';
        s+='<text x="'+bdx+'" y="'+(bdy+4)+'" text-anchor="middle" fill="#fff" font-size="12" font-weight="bold" pointer-events="none">+</text>'}
      continue;
    }
    var col=tb.color||'#222';
    var sz=tb.size||12;
    var lines=tb.text.split('\n');
    var lineH=sz*1.3;
    var maxLineLen=0;
    for(var li=0;li<lines.length;li++){if(lines[li].length>maxLineLen)maxLineLen=lines[li].length}
    var tw=Math.max(40,maxLineLen*(sz*0.6));
    var totalH=lines.length*lineH;
    var bx=tb.x-tw/2-4,by=tb.y-sz-2,bw=tw+8,bh=totalH+8;
    // Background rect for drag target
    s+='<rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" fill="'+(isSel?'rgba(139,92,246,0.08)':'transparent')+'" stroke="'+(isSel?'#8b5cf6':'none')+'" stroke-width="'+(isSel?'1':'0')+'" stroke-dasharray="'+(isSel?'3,2':'')+'" rx="3" data-tb="'+i+'" style="cursor:move"/>';
    s+='<text x="'+tb.x+'" y="'+tb.y+'" text-anchor="middle" fill="'+col+'" font-size="'+sz+'" font-family="Arial,sans-serif" font-weight="bold" pointer-events="none">';
    for(var li=0;li<lines.length;li++){
      s+='<tspan x="'+tb.x+'" dy="'+(li===0?'0':lineH)+'">'+esc(lines[li])+'</tspan>';
    }
    s+='</text>';
    if(isSel){
      var hx=bx+bw+6,hy=by+bh+6;
      // Resize handle (bottom-right) — larger invisible hit area for easier iPad touch
      s+='<rect x="'+(hx-12)+'" y="'+(hy-12)+'" width="24" height="24" fill="transparent" data-dp="rsz_tb_'+i+'" style="cursor:nwse-resize"/>';
      s+='<rect x="'+(hx-6)+'" y="'+(hy-6)+'" width="12" height="12" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" rx="2" data-dp="rsz_tb_'+i+'" style="cursor:nwse-resize;pointer-events:none"/>';
      // Duplicate handle (top-right) — tap to clone this text box. Big hit area for finger/Pencil.
      var dux=bx+bw+6,duy=by-6;
      s+='<rect x="'+(dux-15)+'" y="'+(duy-15)+'" width="30" height="30" fill="transparent" data-tbdup="'+i+'" style="cursor:copy"/>';
      s+='<circle cx="'+dux+'" cy="'+duy+'" r="9.5" fill="#8b5cf6" stroke="#fff" stroke-width="1.5" data-tbdup="'+i+'" style="cursor:copy;pointer-events:none"/>';
      s+='<rect x="'+(dux-1)+'" y="'+(duy-5)+'" width="6" height="7" rx="1.2" fill="none" stroke="#fff" stroke-width="1.2" pointer-events="none"/>';
      s+='<rect x="'+(dux-5)+'" y="'+(duy-1)+'" width="6" height="7" rx="1.2" fill="#8b5cf6" stroke="#fff" stroke-width="1.2" pointer-events="none"/>';
    }
  }
  return s;
}

// ===== RENDER =====
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}

// Brief bottom-center toast. Was referenced in ~12 places but never implemented, so every call
// silently threw — including the "select cards first" hint on Copy/Move. This renders the
// .app-toast element (styles already exist) and auto-hides it.
var _toastTimer=null;
function showToast(msg){
  try{
    var t=document.getElementById('appToast');
    if(!t){t=document.createElement('div');t.id='appToast';t.className='app-toast';document.body.appendChild(t);}
    t.textContent=msg;
    t.classList.remove('show');void t.offsetWidth; // restart the fade if a toast is already up
    t.classList.add('show');
    if(_toastTimer)clearTimeout(_toastTimer);
    _toastTimer=setTimeout(function(){t.classList.remove('show');},2400);
  }catch(_){}
}

function dockIcon(name){
  var paths={
    wand:'<path d="M15 4V2"/><path d="M15 16v-2"/><path d="M8 9h2"/><path d="M20 9h2"/><path d="M17.8 11.8L19 13"/><path d="M17.8 6.2L19 5"/><path d="M12.2 6.2L11 5"/><path d="M14 9l-9.5 9.5a1.77 1.77 0 0 0 2.5 2.5L16.5 11.5z"/>',
    present:'<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M12 16v4"/><path d="M8 20h8"/><path d="M8.5 12.5l2.5-2.5 2 2 3-4"/>',
    cursor:'<path d="M5 4l14 7-6 2-2 6L5 4z"/>',
    draw:'<path d="M17 3a2.83 2.83 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
    line:'<line x1="5" y1="19" x2="19" y2="5"/><polyline points="13,5 19,5 19,11"/>',
    palette:'<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1"/><circle cx="11.5" cy="7.5" r="1"/><circle cx="15.5" cy="10" r="1"/><path d="M13 16.5c0 1.1.9 1.8 2 1.3 1.7-.8 3-2.2 3-4.1"/>',
    width:'<path d="M5 8h14"/><path d="M5 13h14" stroke-width="2.7"/><path d="M5 18h14" stroke-width="4"/>',
    undo:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    redo:'<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10"/>',
    trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    x:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
    load:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    pdf:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M7 15h2.2a1.8 1.8 0 0 0 0-3.6H7v5.2"/><path d="M12.5 16.6v-5.2h1.4c1.5 0 2.6 1 2.6 2.6s-1.1 2.6-2.6 2.6h-1.4"/>',
    image:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 15l-4.5-4.5L7 20"/>',
    share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-4.4"/><path d="M8.6 13.3l6.8 4.4"/>',
    report:'<path d="M8 3h8l4 4v14H4V3h4z"/><path d="M16 3v5h4"/><path d="M8 12h8"/><path d="M8 16h8"/>',
    team:'<path d="M12 21s8-4.5 8-11V5l-8-3-8 3v5c0 6.5 8 11 8 11z"/><path d="M9 11l2 2 4-4"/>',
    book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/>',
    help:'<circle cx="12" cy="12" r="10"/><path d="M9.2 9a3 3 0 1 1 5.1 2.1c-.9.8-1.8 1.3-1.8 2.9"/><circle cx="12" cy="17" r=".8"/>',
    whistle:'<path d="M7 10a6 6 0 1 0 11.2 3H22v-3h-6"/><circle cx="10" cy="13" r="2"/><path d="M4 5l4 4"/><path d="M2 7l4 4"/>',
    grid:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    grid2:'<rect x="4" y="4" width="16" height="7" rx="1.2"/><rect x="4" y="13" width="16" height="7" rx="1.2"/>',
    grid4:'<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
    grid6:'<rect x="3.5" y="4" width="4.8" height="6" rx=".8"/><rect x="9.6" y="4" width="4.8" height="6" rx=".8"/><rect x="15.7" y="4" width="4.8" height="6" rx=".8"/><rect x="3.5" y="14" width="4.8" height="6" rx=".8"/><rect x="9.6" y="14" width="4.8" height="6" rx=".8"/><rect x="15.7" y="14" width="4.8" height="6" rx=".8"/>',
    flip:'<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    reset:'<path d="M3 12a9 9 0 1 0 3-6.7"/><polyline points="3 3 3 9 9 9"/>',
    prev:'<path d="M15 18l-6-6 6-6"/><path d="M21 18l-6-6 6-6"/>',
    next:'<path d="M9 18l6-6-6-6"/><path d="M3 18l6-6-6-6"/>',
    fit:'<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/><path d="M9 4L4 9"/><path d="M15 4l5 5"/><path d="M9 20l-5-5"/><path d="M15 20l5-5"/>',
    fill:'<path d="M9 4H4v5"/><path d="M15 4h5v5"/><path d="M9 20H4v-5"/><path d="M15 20h5v-5"/><path d="M4 4l6 6"/><path d="M20 4l-6 6"/><path d="M4 20l6-6"/><path d="M20 20l-6-6"/>'
  };
  return '<svg viewBox="0 0 24 24">'+(paths[name]||paths.help)+'</svg>';
}

function dockButton(o){
  o=o||{};
  var cls=o.cls||'tb-action';
  if(o.on)cls+=' on';
  if(o.coachOn)cls+=' coach-on';
  if(o.danger)cls+=' danger';
  var attrs='';
  if(o.id)attrs+=' id="'+esc(o.id)+'"';
  if(o.title)attrs+=' title="'+esc(o.title)+'" aria-label="'+esc(o.title)+'"';
  if(o.disabled)attrs+=' disabled aria-disabled="true"';
  if(o.data){var keys=Object.keys(o.data);for(var i=0;i<keys.length;i++){attrs+=' data-'+keys[i]+'="'+esc(o.data[keys[i]])+'"'}}
  var inner=o.icon?dockIcon(o.icon):'<span class="dock-text">'+esc(o.label||'')+'</span>';
  // labelText: icon + visible text label side by side (self-explanatory buttons like Share/Print)
  if(o.labelText){cls+=' tb-labeled';inner+='<span class="tb-lbl">'+esc(o.labelText)+'</span>';}
  if(o.badge)inner+='<span class="dock-badge">'+esc(o.badge)+'</span>';
  return '<button class="'+cls+'" type="button"'+attrs+'>'+inner+'</button>';
}

// Floating popups (player / route / line / text box) can be dragged by their grip or empty edges.
// The spot sticks while the same item stays selected; selecting something else resets it.
var ppDrag={key:null,dx:0,dy:0};
function ppApplyDrag(pPop,ctxEl,fwR){
  var key=pPop.getAttribute('data-pp-key')||'';
  if(ppDrag.key!==key){ppDrag={key:key,dx:0,dy:0}}
  var baseL=parseFloat(ctxEl.style.left)||0,baseT=parseFloat(ctxEl.style.top)||0;
  function place(){
    // keep the card on the field
    var px=parseFloat(pPop.style.left)||0,py=parseFloat(pPop.style.top)||0,cw=ctxEl.offsetWidth,ch=ctxEl.offsetHeight;
    var L=baseL+ppDrag.dx,T=baseT+ppDrag.dy;
    L=Math.max(4-px,Math.min(fwR.width-4-cw-px,L));T=Math.max(4-py,Math.min(fwR.height-4-ch-py,T));
    ppDrag.dx=L-baseL;ppDrag.dy=T-baseT;
    ctxEl.style.left=L+'px';ctxEl.style.top=T+'px';
    ctxEl.classList.toggle('ctx-moved',!!(ppDrag.dx||ppDrag.dy));
  }
  if(ppDrag.dx||ppDrag.dy)place();
  ctxEl.addEventListener('pointerdown',function(e){
    var t=e.target;
    if(t.closest('button,select,input,textarea,label,option,a,[data-pp-color],[data-rk]'))return;
    e.preventDefault();e.stopPropagation();
    var sx=e.clientX,sy=e.clientY,ox=ppDrag.dx,oy=ppDrag.dy;
    try{ctxEl.setPointerCapture(e.pointerId)}catch(_){}
    ctxEl.classList.add('ctx-dragging');
    function mv(ev){ev.preventDefault();ev.stopPropagation();ppDrag.dx=ox+(ev.clientX-sx);ppDrag.dy=oy+(ev.clientY-sy);place()}
    function up(ev){ev.stopPropagation();ctxEl.classList.remove('ctx-dragging');ctxEl.removeEventListener('pointermove',mv);ctxEl.removeEventListener('pointerup',up);ctxEl.removeEventListener('pointercancel',up)}
    ctxEl.addEventListener('pointermove',mv);ctxEl.addEventListener('pointerup',up);ctxEl.addEventListener('pointercancel',up);
  });
  // a tap on the card must not reach the field (which would deselect)
  ['click','mousedown','touchstart'].forEach(function(n){ctxEl.addEventListener(n,function(ev){if(!ev.target.closest('button,select,input,textarea,label,option,a'))ev.stopPropagation()})});
}
function playerAssignmentName(card,key){
  var rk=card.asgn&&card.asgn[key];
  if(!rk)return 'No assignment';
  if(rk==='custom')return 'Custom route';
  return ROUTES[rk]?ROUTES[rk].n:rk;
}
function playerKeysForSide(card,side){
  var players=side==='def'?getCurDefPlayers(card):getCurOffPlayers(card);
  return Object.keys(players||{});
}
function routeGroupsForPlayer(side,player){
  if(side==='def'){
    return (appMode==='playdesign'&&viewPerspective==='def')?['Vertical','Intermediate','Quick/Short']:[];
  }
  if(!player)return Object.keys(RGROUPS);
  if(player.side==='ol'||player.side==='c')return ['Block','Run'];
  if(player.side==='rb')return ['Quick/Short','Run','Block','Motion','Vertical','Intermediate'];
  if(player.side==='wr'||player.side==='te')return ['Vertical','Intermediate','Quick/Short','Block','Motion'];
  return ['Run','Block'];
}
function renderPlayerRouteGroups(card,key,groupNames){
  var h='';
  for(var gi=0;gi<groupNames.length;gi++){
    var g=groupNames[gi];
    var rks=RGROUPS[g];
    if(!rks)continue;
    h+='<div><div class="pi-route-group-title">'+esc(g)+'</div><div class="rp-wrap">';
    for(var rii=0;rii<rks.length;rii++){
      var rkk=rks[rii],rr=ROUTES[rkk],isA=card.asgn[key]===rkk;
      h+='<button class="rb" data-rk="'+rkk+'" style="background:'+(isA?rr.c:rr.c+'18')+';color:'+(isA?'#fff':rr.c)+';border-color:'+rr.c+'44;'+(isA?'font-weight:700':'')+'">'+rr.n+'</button>';
      if(rkk.indexOf('cr_')===0){h+='<button class="btn-del" data-delcr="'+rkk.substring(3)+'" style="font-size:10px;padding:0 3px;margin-left:-4px">&times;</button>'}
    }
    h+='</div></div>';
  }
  return h;
}
function selectedPlayerInspectorHtml(card,side,key){
  var isDef=side==='def';
  var players=isDef?getCurDefPlayers(card):getCurOffPlayers(card);
  var player=players[key]||{};
  var defaultLabel=player.l||key;
  var label=card.cl[key]||defaultLabel;
  var assignment=playerAssignmentName(card,key);
  var keys=playerKeysForSide(card,side);
  var idx=keys.indexOf(key);
  var sideLabel=isDef?'Defense':'Offense';
  var roleLabel=isDef?'Alignment':((player.side==='ol'||player.side==='c')?'Block / Shade':'Route / Motion');
  var hasRoute=!!(card.asgn[key]&&card.routePts&&card.routePts[key]);
  var h='<div class="player-inspector">';
  h+='<div class="pi-head">';
  h+='<div class="pi-avatar'+(isDef?' pi-defense':'')+'">'+esc(label.substring(0,3))+'</div>';
  h+='<div class="pi-meta"><div class="pi-title">'+esc(label)+' - '+sideLabel+'</div>';
  h+='<div class="pi-sub">'+esc(roleLabel)+' · '+esc(assignment)+(idx>=0?' · '+(idx+1)+'/'+keys.length:'')+'</div></div>';
  h+='<div class="pi-nav"><button class="pi-nav-btn" data-player-nav="-1" title="Previous Player" aria-label="Previous Player">&lsaquo;</button><button class="pi-nav-btn" data-player-nav="1" title="Next Player" aria-label="Next Player">&rsaquo;</button></div>';
  h+='</div>';
  h+='<div class="pi-actions">';
  h+='<button class="pi-action" id="bResetPlayerPos">Reset Pos</button>';
  if(hasRoute)h+='<button class="pi-action" id="bFlipRoute">Flip</button>';
  if(card.asgn[key])h+='<button class="pi-action warn" id="bClr">Clear</button>';
  h+='</div>';
  h+='<div class="pi-field"><div><label>Player Label</label><input type="text" id="clI" placeholder="'+(isDef?'e.g. 55, MLB':'e.g. 7, WR1')+'" value="'+esc(card.cl[key]||'')+'" maxlength="4"/></div>';
  h+='<div><label>'+esc(isDef?'Letter':'Circle')+'</label><div class="pi-color-row">';
  if(isDef){
    var dcColors=[['#222222','Blk'],['#cc0000','R'],['#0055cc','B'],['#22862a','G'],['#9333ea','P'],['#d4a017','Y']];
    var curDc=(card.cl._dc&&card.cl._dc[key])||'';
    for(var dci=0;dci<dcColors.length;dci++){var dcv=dcColors[dci][0],dcn=dcColors[dci][1];h+='<button class="color-dot'+(curDc===dcv?' color-dot-on':'')+'" data-dc="'+dcv+'" title="'+dcn+'" style="background:'+dcv+';border:2px solid '+dcv+'">'+dcn+'</button>'}
    if(curDc)h+='<button class="color-dot" data-dc="" title="Reset color" style="background:#eee;border:2px solid #ccc;font-size:9px">X</button>';
  }else{
    var pcColors=[['#ffffff','W'],['#22862a','G'],['#cc0000','R'],['#d4a017','Y'],['#0055cc','B'],['#9333ea','P']];
    var curPc=(card.cl._pc&&card.cl._pc[key])||'';
    for(var pci=0;pci<pcColors.length;pci++){var pcv=pcColors[pci][0],pcn=pcColors[pci][1];h+='<button class="color-dot'+(curPc===pcv?' color-dot-on':'')+'" data-pc="'+pcv+'" title="'+pcn+'" style="background:'+pcv+';'+(pcv==='#ffffff'?'border:2px solid #999':'border:2px solid '+pcv)+'">'+pcn+'</button>'}
    if(curPc)h+='<button class="color-dot" data-pc="" title="Reset color" style="background:#eee;border:2px solid #ccc;font-size:9px">X</button>';
  }
  h+='</div></div></div>';
  h+='<div class="pi-assignment"><div class="pi-assignment-main"><div class="pi-assignment-title">'+esc(assignment)+'</div><div class="pi-assignment-kicker">'+esc(isDef?'Current defensive assignment':'Current offensive assignment')+'</div></div></div>';
  if(!isDef&&(player.side==='ol'||player.side==='c')){
    var curShade=(card.olShade&&card.olShade[key])||'';
    h+='<div class="pi-block"><label>Defender Shade</label><div style="display:flex;gap:4px;margin-top:4px">';
    var shadeOpts=[['','None'],['left','Left'],['right','Right'],['full','Full']];
    for(var sni=0;sni<shadeOpts.length;sni++){var sv=shadeOpts[sni][0],sn=shadeOpts[sni][1];h+='<button class="shade-btn'+(curShade===sv?' shade-on':'')+'" data-shade="'+sv+'">'+sn+'</button>'}
    h+='</div></div>';
  }
  var groupNames=routeGroupsForPlayer(side,player);
  if(groupNames.length){
    h+='<div class="pi-block"><label>'+esc(isDef?'Coverage / Pressure Path':'Routes, Blocks, Motion')+'</label><div class="pi-routes">';
    h+=renderPlayerRouteGroups(card,key,groupNames);
    h+='</div></div>';
  }else if(isDef){
    h+='<div class="pi-help">Drag to reposition defender. Use Reset Pos to return to the front.</div>';
  }
  if(card.asgn[key]&&card.routePts&&card.routePts[key]&&card.routePts[key].length>=2){
    h+='<div class="preset-section"><label>&#x1F4BE; Save Route as Preset</label>';
    h+='<div class="save-preset-row"><input type="text" id="crName" placeholder="Route name..."/><button class="btn btn-pri" id="btnSaveCR">Save</button></div></div>';
  }
  h+='<div class="ns"><label>Note for '+esc(defaultLabel)+'</label>';
  h+='<input type="text" id="pnI" placeholder="'+(isDef?'e.g. man #2 strong':'e.g. #4 - burns corner')+'" value="'+esc(card.pn[key]||'')+'"/></div>';
  h+='</div>';
  return h;
}

function cardSetupHtml(card){
  var curFtSel=fieldTypeOf(card);
  var hdrOnNow=(card.showHeader!==false);
  var fks=Object.keys(FORMATIONS);
  var dks=Object.keys(DEF_FRONTS).filter(function(k){return k!=='tite'||card.dfk==='tite'}); // Tite is retired: only shown on cards that already use it
  var h='<div class="card-setup">';
  h+='<div class="card-setup-head"><div><div class="card-setup-kicker">Card Setup</div><div class="card-setup-title">Card #'+(activeIdx+1)+'</div></div>';
  h+='<div class="card-setup-meta">'+esc(HASH_LABELS[card.hash]||card.hash||'Middle')+'</div></div>';
  h+='<div class="card-setup-main">';
  h+='<div class="card-control card-control-wide"><label>Play Name</label><input class="pn" type="text" id="pI" placeholder="Play Name..." value="'+esc(card.play)+'"/></div>';
  h+='<div class="card-control"><label>D&amp;D</label><input class="dd" type="text" id="dI" placeholder="D&amp;D" value="'+esc(card.dd)+'"/></div>';
  h+='<div class="card-control"><label>Field</label><select id="ftSel" title="Field type"><option value="hs"'+(curFtSel==='hs'?' selected':'')+'>High School</option><option value="ncaa"'+(curFtSel==='ncaa'?' selected':'')+'>College</option><option value="nfl"'+(curFtSel==='nfl'?' selected':'')+'>NFL</option><option value="blank"'+(curFtSel==='blank'?' selected':'')+'>Blank</option></select></div>';
  h+='<div class="card-control"><label>Hash</label><select id="hSel"><option value="M"'+(card.hash==='M'?' selected':'')+'>Middle</option><option value="L"'+(card.hash==='L'?' selected':'')+'>Left Hash</option><option value="R"'+(card.hash==='R'?' selected':'')+'>Right Hash</option><option value="LM"'+(card.hash==='LM'?' selected':'')+'>Left Middle</option><option value="RM"'+(card.hash==='RM'?' selected':'')+'>Right Middle</option></select></div>';
  h+='<div class="card-control"><label>Header</label><button class="flip-btn'+(hdrOnNow?' on':'')+'" id="bToggleHdr" title="Show / hide the card header band">'+(hdrOnNow?'On':'Off')+'</button></div>';
  h+='<div class="card-control card-control-wide"><label>Formation</label><select id="fSel">';
  for(var fi=0;fi<fks.length;fi++){h+='<option value="'+fks[fi]+'"'+(card.fk===fks[fi]&&!card._offPreset?' selected':'')+'>'+FORMATIONS[fks[fi]].name+'</option>'}
  if(offPresets.length){h+='<option disabled>──────────</option>';for(var opi2=0;opi2<offPresets.length;opi2++){h+='<option value="offp_'+opi2+'"'+(card._offPreset===opi2?' selected':'')+'>'+esc(offPresets[opi2].name)+'</option>'}}
  h+='</select></div>';
  h+='<div class="card-control card-control-wide"><label>Defense</label><select id="dfSel2">';
  for(var di=0;di<dks.length;di++){h+='<option value="'+dks[di]+'"'+(card.dfk===dks[di]&&!card._defPreset?' selected':'')+'>'+DEF_FRONTS[dks[di]].name+'</option>'}
  if(defPresets.length){h+='<option disabled>──────────</option>';for(var dpi2=0;dpi2<defPresets.length;dpi2++){h+='<option value="defp_'+dpi2+'"'+(card._defPreset===dpi2?' selected':'')+'>'+esc(defPresets[dpi2].name)+'</option>'}}
  h+='</select></div>';
  h+='</div>';
  h+='<div class="card-setup-actions">';
  h+='<button class="flip-btn" id="bFlip" title="Mirror this play horizontally">Flip</button>';
  h+='<button class="flip-btn" id="bResetPos" title="Reset all player positions to formation defaults">Reset</button>';
  h+='</div>';
  h+='</div>';
  return h;
}

// ===== v2 CHROME BUILDERS (CHLK-inspired) =====
var spCollapsed=(function(){try{
  var v=localStorage.getItem('v2spCollapsed');
  if(v===null)return window.innerWidth<1100; // first run: start collapsed on narrow screens (iPad portrait)
  return v==='1';
}catch(_){return false}})();
var libSearch=''; // text in the Library search box (not saved)
var libCollapsed=(function(){try{return localStorage.getItem('v2libCollapsed')!=='0'}catch(_){return true}})();
var SP_FORMS=[['doubR','Doub R'],['doubL','Doub L'],['3x1R','Trips R'],['3x1L','Trips L'],['treyR','Trey R'],['treyL','Trey L'],['deuceR','Deuce R'],['deuceL','Deuce L'],['empty','Empty']];
var SP_DEFS=[['43over','4-3 Ov'],['43under','4-3 Un'],['odd','Odd'],['bear','Bear'],['nickel','Nickel'],['dime','Dime'],['none','None']];
var SP_FIELDS=[['hs','HS'],['ncaa','College'],['nfl','NFL'],['blank','Blank']];
var SP_ZONES=[['mid','Open'],['fifty','Midfield'],['rz','Red Zone'],['gl','Goal Line'],['bu','Backed Up']];
var SP_HASHES=[['L','L'],['M','M'],['R','R']];

function buildSetupPanelHtml(card){
  var h='<aside class="setup-panel'+(spCollapsed?' collapsed':'')+'" id="setupPanel">';
  var curFt=card.fieldType||'hs';
  h+='<div class="sp-sec"><div class="sp-label">Field</div><div class="sp-pills">';
  for(var fi=0;fi<SP_FIELDS.length;fi++){h+='<button class="sp-pill'+(curFt===SP_FIELDS[fi][0]?' on':'')+'" data-spft="'+SP_FIELDS[fi][0]+'">'+SP_FIELDS[fi][1]+'</button>';}
  h+='</div>';
  var curZone=card.fieldZone||'mid';
  h+='<div class="sp-pills" style="margin-top:6px">';
  for(var zi=0;zi<SP_ZONES.length;zi++){h+='<button class="sp-pill'+(curZone===SP_ZONES[zi][0]?' on':'')+'" data-spzone="'+SP_ZONES[zi][0]+'">'+SP_ZONES[zi][1]+'</button>';}
  h+='<button class="sp-pill'+(card.redLine?' on':'')+'" id="spRedLine">Line to Gain</button>';
  h+='<button class="sp-pill'+(card.fieldGrid?' on':'')+'" id="spFieldGrid" aria-pressed="'+(card.fieldGrid?'true':'false')+'">Grid</button>';
  h+='</div></div>';
  h+='<div class="sp-sec"><div class="sp-label">Hash</div><div class="sp-pills">';
  for(var hi=0;hi<SP_HASHES.length;hi++){h+='<button class="sp-pill'+(card.hash===SP_HASHES[hi][0]?' on':'')+'" data-sphash="'+SP_HASHES[hi][0]+'">'+SP_HASHES[hi][1]+'</button>';}
  h+='</div></div>';
  h+='<div class="sp-sec"><div class="sp-label">View</div><div class="sp-pills">';
  // Label matches what's on the BOTTOM of the card: the 'def' perspective puts the offense
  // on the bottom (so it's labeled Offense), 'off' puts the defense on the bottom (Defense).
  h+='<button class="sp-pill'+(viewPerspective!=='off'?' on':'')+'" id="btnViewDef">Offense</button>';
  h+='<button class="sp-pill'+(viewPerspective==='off'?' on':'')+'" id="btnViewOff">Defense</button>';
  h+='</div>';
  var curOsty=card.oStyle||'color';
  if(curOsty==='text')curOsty='color'; // retired card-wide mode — letter is per-player now
  var SP_OSTYLES=[['color','Color'],['white','White']];
  h+='<div class="sp-pills" style="margin-top:6px">';
  for(var osi=0;osi<SP_OSTYLES.length;osi++){h+='<button class="sp-pill'+(curOsty===SP_OSTYLES[osi][0]?' on':'')+'" data-spostyle="'+SP_OSTYLES[osi][0]+'" title="Offense marker style">'+SP_OSTYLES[osi][1]+'</button>';}
  h+='</div>';
  // Marker shape for the offense: ovals (default) or circles. The center stays a square.
  var curOshape=card.oShape==='circle'?'circle':'oval';
  h+='<div class="sp-pills" style="margin-top:6px">';
  [['oval','Oval'],['circle','Circle']].forEach(function(o){h+='<button class="sp-pill'+(curOshape===o[0]?' on':'')+'" data-sposhape="'+o[0]+'" title="Offense marker shape">'+o[1]+'</button>'});
  h+='</div><div class="sp-row">';
  h+='<button class="sp-btn" id="bFlip" style="flex:1">Flip</button>';
  h+='<button class="sp-btn" id="bResetPos" style="flex:1">Reset</button>';
  h+='<button class="sp-btn" id="bToggleHdr" style="flex:1">Header</button>';
  h+='</div></div>';
  h+='<div class="sp-sec"><div class="sp-label">Offense</div><div class="sp-pills">';
  for(var oi=0;oi<SP_FORMS.length;oi++){
    var fOn=card._offPreset==null&&card.fk===SP_FORMS[oi][0];
    h+='<button class="sp-pill'+(fOn?' on':'')+'" data-spfk="'+SP_FORMS[oi][0]+'" title="'+esc((FORMATIONS[SP_FORMS[oi][0]]||{}).name||SP_FORMS[oi][1])+'">'+SP_FORMS[oi][1]+'</button>';
  }
  h+='</div>';
  for(var opi=0;opi<offPresets.length;opi++){
    h+='<div class="sp-row"><button class="sp-pill sp-preset'+(card._offPreset===opi?' on':'')+'" data-loadoff="'+opi+'" style="flex:1;min-width:0">'+esc(offPresets[opi].name)+'</button>'+presetMoveBtns('off',opi,offPresets.length)+'<button class="sp-del" data-deloff="'+opi+'" title="Delete" aria-label="Delete">&#x2715;</button></div>';
  }
  h+='<div class="sp-row"><input class="sp-input" type="text" id="offPName" placeholder="Save formation as..."/><button class="sp-btn" id="btnSaveOff">Save</button></div>';
  h+=jbPlayersRow(card,false);
  h+='</div>';
  h+='<div class="sp-sec"><div class="sp-label">My concepts <span class="sp-hint">draw once, use on any formation</span></div>';
  if(!customConcepts.length&&!routePresets.length)h+='<p class="sp-empty">Draw a play&rsquo;s routes (and the line&rsquo;s blocks), then save it here. It lands on any formation by #1, #2, #3.</p>';
  customConcepts.forEach(function(c,i){h+='<div class="sp-row"><button class="sp-pill sp-preset" data-spcon="'+i+'" style="flex:1;min-width:0" title="Put '+esc(c.name)+' on this formation">'+esc(c.name)+'</button><button class="sp-del" data-delcon="'+i+'" aria-label="Delete '+esc(c.name)+'">&#x2715;</button></div>'});
  for(var rpi=0;rpi<routePresets.length;rpi++){
    h+='<div class="sp-row"><button class="sp-pill sp-preset" data-loadroute="'+rpi+'" style="flex:1" title="Older saved combo: loads on the same players">'+esc(routePresets[rpi].name)+'</button><button class="sp-del" data-delroute="'+rpi+'" aria-label="Delete '+esc(routePresets[rpi].name)+'">&#x2715;</button></div>';
  }
  h+='<div class="sp-row"><input class="sp-input" type="text" id="conName" placeholder="Save this play as..."/><button class="sp-btn" id="btnSaveCon">Save</button></div>';
  h+='</div>';
  h+='<div class="sp-sec"><div class="sp-label">Defense</div><div class="sp-pills">';
  for(var di=0;di<SP_DEFS.length;di++){
    var dOn=card._defPreset==null&&card.dfk===SP_DEFS[di][0];
    h+='<button class="sp-pill'+(dOn?' on':'')+'" data-spdfk="'+SP_DEFS[di][0]+'" title="'+esc((DEF_FRONTS[SP_DEFS[di][0]]||{}).name||SP_DEFS[di][1])+'">'+SP_DEFS[di][1]+'</button>';
  }
  h+='</div>';
  for(var dpi=0;dpi<defPresets.length;dpi++){
    h+='<div class="sp-row"><button class="sp-pill sp-preset'+(card._defPreset===dpi?' on':'')+'" data-loaddef="'+dpi+'" style="flex:1;min-width:0">'+esc(defPresets[dpi].name)+'</button>'+presetMoveBtns('def',dpi,defPresets.length)+'<button class="sp-del" data-deldef="'+dpi+'" title="Delete" aria-label="Delete">&#x2715;</button></div>';
  }
  h+='<div class="sp-row"><input class="sp-input" type="text" id="defPName" placeholder="Save front as..."/><button class="sp-btn" id="btnSaveDef">Save</button></div>';
  h+=jbPlayersRow(card,true);
  h+='</div>';
  var hasCov=getCurLines(card).some(function(l){return l.cov||l.zone});
  h+='<div class="sp-sec"><div class="sp-label">My coverages <span class="sp-hint">zones, drops and rules</span></div>';
  if(!customCoverages.length)h+='<p class="sp-empty">Draw zones and drop lines for the defense (and the rules on the play sheet), then save it here to put on any card.</p>';
  customCoverages.forEach(function(c,i){h+='<div class="sp-row"><button class="sp-pill sp-preset'+(card.covName===c.name&&hasCov?' on':'')+'" data-spcov="'+i+'" style="flex:1;min-width:0" title="Draw '+esc(c.name)+' on this card">'+esc(c.name)+'</button><button class="sp-del" data-delcov="'+i+'" aria-label="Delete '+esc(c.name)+'">&#x2715;</button></div>'});
  if(getCurLines(card).some(function(l){return l.cov}))h+='<div class="sp-row"><button class="sp-pill" data-spcov="clear" style="flex:1" title="Remove the coverage drawing">Clear coverage</button></div>';
  h+='<div class="sp-row"><input class="sp-input" type="text" id="covName" placeholder="Save this coverage as..."/><button class="sp-btn" id="btnSaveCov">Save</button></div>';
  h+=(card.covName&&card.covRules&&getCurLines(card).some(function(l){return l.cov})?'<div class="sp-covrules"><b>'+esc(card.covName)+'</b>'+Object.keys(card.covRules).map(function(k){return '<div><span>'+esc(k)+'</span>'+esc(card.covRules[k])+'</div>'}).join('')+'</div>':'')+'</div>';
  h+='<div class="sp-sec"><div class="sp-label">Details</div>';
  h+='<div class="sp-row" style="margin-top:0"><input class="sp-input" type="text" id="pI" placeholder="Play name..." value="'+esc(card.play)+'"/></div>';
  h+='<div class="sp-row"><input class="sp-input" type="text" id="dI" placeholder="Down &amp; distance..." value="'+esc(card.dd)+'" aria-describedby="dIWarn"/></div>';
  h+='<div class="sp-ddwarn" id="dIWarn" role="status"'+(pkDDState(card.dd)==='bad'?'':' hidden')+'>'+PK_DD_HELP+'</div>';
  h+='<div class="sp-pills" style="margin-top:6px">';
  for(var ti=0;ti<TAG_OPTIONS.length;ti++){
    var tOn=card.tags&&card.tags.indexOf(TAG_OPTIONS[ti])>=0;
    h+='<button class="sp-pill tag-btn'+(tOn?' on':'')+'" data-tag="'+TAG_OPTIONS[ti]+'" style="height:24px;font-size:8px;padding:0 8px">'+TAG_OPTIONS[ti]+'</button>';
  }
  h+='</div>';
  h+='<div class="sp-row"><textarea class="sp-input" id="nI" placeholder="Tendency notes...">'+esc(card.notes)+'</textarea></div>';
  h+='</div>';
  h+='</aside>';
  return h;
}

// ===== FOLDERS =====
// A folder groups files in the library (2026 Scout Cards > Skyridge Scout > plays). It is only a
// name stored on each file (game.folder), so it saves with the files and needs nothing new in the cloud.
// A folder exists while at least one file is in it.
var fileSelMode=false,fileSel=[];
var folderShut=(function(){try{return JSON.parse(localStorage.getItem('jbFolderShut')||'{}')||{}}catch(_){return{}}})();
function jbFolderShutSave(){try{localStorage.setItem('jbFolderShut',JSON.stringify(folderShut))}catch(_){}}
function jbFolderNames(){var seen={};for(var i=0;i<games.length;i++){if(games[i]&&games[i].folder)seen[games[i].folder]=1}
  return Object.keys(seen).sort(function(a,b){return a.toLowerCase()<b.toLowerCase()?-1:1})}
function libFileRow(fidx,fg,inFolder){
  var picked=fileSel.indexOf(fidx)>=0;
  var lead=fileSelMode?'<span class="lib-check'+(picked?' on':'')+'" aria-hidden="true">'+(picked?'&#10003;':'')+'</span>':'<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
  var row='<button class="lib-file'+(fidx===activeGameIdx?' on':'')+(inFolder?' in-folder':'')+'" '+(fileSelMode?'data-fsel="'+fidx+'" aria-pressed="'+picked+'"':'data-fopen2="'+fidx+'" title="Click to open. Double-click to see every play."')+'>'+lead+'<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(fg.name)+'</span><span class="lib-count">'+(fg.cards||[]).length+'</span></button>';
  // One click opens the file. The grid button (or a double-click) opens the pop-up with every play drawn.
  if(fileSelMode)return row;
  return '<div class="lib-file-row">'+row+'<button class="lib-file-prev" data-fbrowse="'+fidx+'" title="See every play in this file" aria-label="See every play in '+esc(fg.name)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg></button></div>';
}
function buildLibPanelHtml(){
  var h='<aside class="lib-panel'+(libCollapsed?' collapsed':'')+'" id="libPanel">';
  h+='<div class="lib-head"><span class="lib-title">Library <small>&middot; '+games.length+' file'+(games.length!==1?'s':'')+'</small></span>';
  h+='<span class="lib-tools"><button class="lib-ibtn" id="libSort" title="Sort files">'+(filesSort==='az'?'AZ':'&#8635;')+'</button><button class="lib-ibtn lib-ibtn-txt" id="libNewFile" title="New file" aria-label="New file">+ File</button></span></div>';
  var _lq=libSearch.trim();
  h+='<div class="lib-search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  h+='<input type="search" id="libSearchI" placeholder="Search all plays &amp; notes" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="'+esc(libSearch)+'"/>';
  h+='<button class="lib-search-x" id="libSearchX" title="Clear search"'+(libSearch?'':' hidden')+'>&#x2715;</button></div>';
  h+='<div class="lib-scroll">';
  h+='<div id="libResults"'+(_lq?'':' hidden')+'>'+(_lq?libSearchHtml(_lq):'')+'</div>';
  h+='<div id="libBrowse"'+(_lq?' hidden':'')+'>';
  h+='<div class="lib-sec lib-sec-row"><span>Files</span><button class="lib-mini" id="libFileSel" title="Select files to put in a folder">'+(fileSelMode?'Done':'Select')+'</button></div>';
  h+=jbLibPanelHTML();
  var rows=[];for(var gi=0;gi<games.length;gi++)rows.push({i:gi,g:games[gi]});
  if(filesSort==='az')rows.sort(function(a,b){return String(a.g.name).toLowerCase()<String(b.g.name).toLowerCase()?-1:1});
  else rows.sort(function(a,b){return (b.g.updatedAt||0)-(a.g.updatedAt||0)});
  if(fileSelMode){
    var inF=fileSel.some(function(i){return games[i]&&games[i].folder});
    h+='<div class="lib-actions"><span style="flex-basis:100%;font-family:\'JetBrains Mono\',monospace;font-size:8px;font-weight:700;letter-spacing:.08em;color:var(--c-accent-ink)">'+fileSel.length+' FILE'+(fileSel.length!==1?'S':'')+' SELECTED</span>';
    h+='<button class="lib-abtn primary" id="fsGroup"'+(fileSel.length?'':' disabled')+'>Move to folder&hellip;</button>';
    h+='<button class="lib-abtn" id="fsUngroup"'+(inF?'':' disabled')+'>Take out of folder</button></div>';
  }
  var fNames=jbFolderNames();
  for(var fi=0;fi<fNames.length;fi++){
    var fn=fNames[fi],inside=rows.filter(function(r){return r.g.folder===fn}),shut=!!folderShut[fn];
    h+='<div class="lib-folder"><button class="lib-folder-h" data-ftog="'+esc(fn)+'" aria-expanded="'+(shut?'false':'true')+'"><span class="lib-chev">'+(shut?'&#9656;':'&#9662;')+'</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(fn)+'</span><span class="lib-count">'+inside.length+'</span></button>';
    h+='<button class="lib-folder-ren" data-fren2="'+esc(fn)+'" title="Rename folder" aria-label="Rename folder '+esc(fn)+'">&#9998;</button></div>';
    if(!shut)for(var ii=0;ii<inside.length;ii++)h+=libFileRow(inside[ii].i,inside[ii].g,true);
  }
  for(var ri=0;ri<rows.length;ri++){if(!rows[ri].g.folder)h+=libFileRow(rows[ri].i,rows[ri].g,false)}
  h+='<div class="lib-sec">Plays &middot; '+esc(gameTitle)+'</div>';
  h+='<div class="sp-pills" style="margin-bottom:6px">';
  h+='<button class="lib-abtn" id="btnD" title="Duplicate card">&#x29C9; Dup</button>';
  h+='<button class="lib-abtn" id="btnDF" title="Duplicate &amp; flip">&#x29C9;&#x21C4; Flip</button>';
  h+='<button class="lib-abtn'+(cardSelectMode?' primary':'')+'" id="btnSelMode">Select</button>';
  h+='</div>';
  if(cardSelectMode){
    h+='<div class="lib-actions">';
    h+='<span style="flex-basis:100%;font-family:\'JetBrains Mono\',monospace;font-size:8px;font-weight:700;letter-spacing:.08em;color:var(--c-accent-ink)">'+cardSel.length+' SELECTED</span>';
    h+='<button class="lib-abtn" id="selPrint">Print</button>';
    h+='<button class="lib-abtn" id="selShareB">Share</button>';
    h+='<button class="lib-abtn" id="selCopy">Copy&hellip;</button>';
    h+='<button class="lib-abtn" id="selMove">Move&hellip;</button>';
    h+='<button class="lib-abtn primary" id="selDone">Done</button>';
    h+='</div>';
  }
  h+='<div class="sp-pills" style="margin-bottom:6px">';
  h+='<button class="sp-pill tf-btn'+(activeTagFilter===null?' on':'')+'" data-tf="all" style="height:24px;font-size:8px;padding:0 8px">All</button>';
  for(var tfi=0;tfi<TAG_OPTIONS.length;tfi++){
    h+='<button class="sp-pill tf-btn'+(activeTagFilter===TAG_OPTIONS[tfi]?' on':'')+'" data-tf="'+TAG_OPTIONS[tfi]+'" style="height:24px;font-size:8px;padding:0 8px">'+TAG_OPTIONS[tfi]+'</button>';
  }
  h+='</div>';
  for(var ci=0;ci<cards.length;ci++){
    var lc=cards[ci];
    if(activeTagFilter&&(!lc.tags||lc.tags.indexOf(activeTagFilter)<0))continue;
    var lcSel=cardSelectMode&&cardSel.indexOf(ci)>=0;
    h+='<button class="lib-play'+(ci===activeIdx&&!cardSelectMode?' on':'')+'" data-ci="'+ci+'"'+(cardSelectMode?'':' draggable="true"')+'>';
    if(cardSelectMode)h+='<span class="lp-check'+(lcSel?' on':'')+'">'+(lcSel?'&#10003;':'')+'</span>';
    h+='<span class="lp-name">#'+(ci+1)+' '+(esc(lc.play)||'Unnamed')+'</span>';
    if(!cardSelectMode)h+='<span data-cdel="'+ci+'" title="Delete card" style="color:var(--c-ink-faint);font-size:10px;padding:2px 4px;cursor:pointer">&#x2715;</span>';
    h+='</button>';
  }
  if(scriptMode){
    h+='<div class="lib-sec">Practice Script</div>';
    h+='<div class="sp-row" style="margin-top:0"><select class="sp-input" id="scriptPeriod">';
    for(var spi2=0;spi2<PERIODS.length;spi2++){h+='<option value="'+PERIODS[spi2]+'">'+PERIODS[spi2]+'</option>'}
    h+='</select><button class="sp-btn" id="btnAddScript">+ Add</button></div>';
    var curPeriod='';
    for(var si=0;si<practiceScript.length;si++){
      var item=practiceScript[si];
      var sc2=null;for(var sci=0;sci<cards.length;sci++){if(cards[sci].id===item.cardId){sc2=cards[sci];break}}
      if(!sc2)continue;
      if(item.period!==curPeriod){curPeriod=item.period;h+='<div class="lib-sec" style="margin:6px 0 3px">'+esc(curPeriod)+'</div>'}
      h+='<div class="script-item lib-play" data-si="'+si+'" draggable="true"><span>'+(si+1)+'.</span><span class="lp-name">'+esc(sc2.play||'Unnamed')+'</span><button class="btn-del" data-sdel="'+si+'" style="background:none;border:none;color:var(--c-ink-faint);cursor:pointer">&#x2715;</button></div>';
    }
    if(practiceScript.length>0){h+='<button class="lib-abtn primary" id="btnPrintScript" style="width:100%;margin-top:6px">Print Script</button>';}
  }
  h+='<div class="lib-props">';
  h+='<div class="lib-prop"><span>File</span><b>'+esc(gameTitle)+'</b></div>';
  h+='<div class="lib-prop"><span>Cards</span><b>'+cards.length+'</b></div>';
  if(games[activeGameIdx]&&games[activeGameIdx].updatedAt)h+='<div class="lib-prop"><span>Updated</span><b>'+new Date(games[activeGameIdx].updatedAt).toLocaleDateString()+'</b></div>';
  h+='<div class="sp-row" style="margin-top:6px"><button class="sp-btn" id="libRen" style="flex:1">Rename</button><button class="sp-btn" id="libDelFile" style="flex:1">Delete</button></div>';
  h+='<span class="lib-sync">'+(demoMode?'Local only':(currentUser?'Synced':'Local'))+'</span>';
  h+='</div>';
  h+='</div>'; // libBrowse
  h+='</aside>';
  return h;
}

// ===== LIBRARY SEARCH =====
// Searches every file at once (not just the open one): play name, down & distance, notes, tags,
// formation, front, text typed on the card, and front/coverage notes. Every word typed must appear
// somewhere on the card, in any order. File names are matched separately so a file can be opened.
function libCardsFor(gi){
  if(gi===activeGameIdx)return cards;
  var g=games[gi];
  return appMode==='playdesign'?(g.playDesigns||[]):(g.cards||[]);
}
function libCardFields(c){
  var tb=[];(c.textBoxes||[]).forEach(function(t){if(t&&t.text)tb.push(t.text)});
  // Routes and runs assigned on the card (blocking assignments left out — too common to be useful)
  var rt=[];var as=c.asgn||{};
  Object.keys(as).forEach(function(pos){var r=ROUTES[as[pos]];if(r&&r.t!=='block'&&r.n&&as[pos]!=='custom')rt.push(pos+' '+r.n)});
  return [
    ['Play',c.play],['D&D',c.dd],['Notes',c.notes],['Tags',(c.tags||[]).join(', ')],
    ['On card',tb.join(' / ')],['Routes',rt.join(', ')],['Front notes',c.frontNotes],['Coverage notes',c.coverageNotes],
    ['Formation',FORMATIONS[c.fk]&&FORMATIONS[c.fk].name],['Front',DEF_FRONTS[c.dfk]&&DEF_FRONTS[c.dfk].name]
  ].filter(function(f){return f[1]&&String(f[1]).trim()});
}
function libHasAll(hay,words){for(var i=0;i<words.length;i++){if(hay.indexOf(words[i])<0)return false}return true}
function libMark(text,words){
  var out=esc(text);
  var pats=words.map(function(w){return esc(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}).filter(Boolean);
  if(!pats.length)return out;
  return out.replace(new RegExp('('+pats.join('|')+')','gi'),'<mark>$1</mark>');
}
function libSnippet(text,words){
  text=String(text).replace(/\s+/g,' ').trim();
  var low=text.toLowerCase(),at=-1;
  for(var i=0;i<words.length&&at<0;i++)at=low.indexOf(words[i]);
  if(text.length<=70||at<0)return text.length>70?text.slice(0,68)+'\u2026':text;
  var st=Math.max(0,at-24),en=Math.min(text.length,st+70);
  return (st>0?'\u2026':'')+text.slice(st,en)+(en<text.length?'\u2026':'');
}
function libSearchHtml(q){
  var words=q.toLowerCase().split(/\s+/).filter(Boolean);
  var fileRows='',cardRows='',nFiles=0,nCards=0,MAX=200;
  for(var gi=0;gi<games.length;gi++){
    var gname=(gi===activeGameIdx?gameTitle:games[gi].name)||'Untitled';
    var list=libCardsFor(gi);
    if(libHasAll(gname.toLowerCase(),words)){
      nFiles++;
      fileRows+='<button class="lib-file" data-sr="'+gi+':-1"><svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+libMark(gname,words)+'</span><span class="lib-count">'+list.length+'</span></button>';
    }
    for(var ci=0;ci<list.length;ci++){
      var c=list[ci],fields=libCardFields(c);
      var hay=fields.map(function(f){return String(f[1])}).join(' \n ').toLowerCase();
      if(!libHasAll(hay,words))continue;
      nCards++;
      if(nCards>MAX)continue;
      // Show the field that matched (other than the play name) so the coach sees why it hit
      var snip='';
      for(var fi=0;fi<fields.length;fi++){
        if(fields[fi][0]==='Play')continue;
        var fl=String(fields[fi][1]).toLowerCase(),hit=false;
        for(var wi=0;wi<words.length;wi++){if(fl.indexOf(words[wi])>=0){hit=true;break}}
        if(hit){snip='<span class="lib-sr-snip"><b>'+fields[fi][0]+':</b> '+libMark(libSnippet(fields[fi][1],words),words)+'</span>';break}
      }
      var on=gi===activeGameIdx&&ci===activeIdx;
      cardRows+='<button class="lib-sr'+(on?' on':'')+'" data-sr="'+gi+':'+ci+'">';
      cardRows+='<span class="lib-sr-name">#'+(ci+1)+' '+(c.play?libMark(c.play,words):'Unnamed')+'</span>';
      cardRows+='<span class="lib-sr-file">'+esc(gname)+(c.dd?' &middot; '+esc(c.dd):'')+'</span>';
      cardRows+=snip+'</button>';
    }
  }
  var h='';
  if(!nFiles&&!nCards)return '<div class="lib-sr-empty">Nothing matches &ldquo;'+esc(q)+'&rdquo;.<br/>Search looks at play names, notes, D&amp;D, tags, formation, front and text on the card.</div>';
  if(nFiles)h+='<div class="lib-sec">Files &middot; '+nFiles+'</div>'+fileRows;
  if(nCards)h+='<div class="lib-sec">Plays &middot; '+nCards+'</div>'+cardRows;
  if(nCards>MAX)h+='<div class="lib-sr-empty">Showing the first '+MAX+'. Add another word to narrow it down.</div>';
  return h;
}
function updateLibSearch(){
  var r=document.getElementById('libResults'),b=document.getElementById('libBrowse'),x=document.getElementById('libSearchX');
  if(!r||!b)return;
  var q=libSearch.trim();
  r.hidden=!q;b.hidden=!!q;if(x)x.hidden=!libSearch;
  r.innerHTML=q?libSearchHtml(q):'';
  bindLibSearchResults();
}
function openLibResult(gi,ci){
  exitSelectMode();
  if(gi!==activeGameIdx){syncActiveFile();switchGame(gi)}
  if(ci>=0&&ci<cards.length){
    activeIdx=ci;selPlayer=null;selLabel=null;selLine=null;selTextBox=null;
    var c=cards[ci];
    if(activeTagFilter&&(!c.tags||c.tags.indexOf(activeTagFilter)<0))activeTagFilter=null;
  }
  render();
}
function bindLibSearchResults(){
  document.querySelectorAll('#libResults [data-sr]').forEach(function(el){
    el.addEventListener('click',function(){
      var p=this.getAttribute('data-sr').split(':');
      openLibResult(parseInt(p[0]),parseInt(p[1]));
    });
  });
}
function focusLibSearch(){
  if(libCollapsed){
    libCollapsed=false;
    try{localStorage.setItem('v2libCollapsed','0')}catch(_){}
    render();
  }
  var s=document.getElementById('libSearchI');
  if(s){s.focus();s.select()}
}

var SCROLL_KEEP=['#playTabs','#libPanel .lib-scroll','.setup-panel'];
function render(){try{setTimeout(jbObUpdateSoon,0);setTimeout(jbA11yField,0)}catch(_){}
  return render0.apply(this,arguments)}
var _jbObT=null;function jbObUpdateSoon(){if(_jbObT)return;_jbObT=setTimeout(function(){_jbObT=null;try{jbObUpdate()}catch(e){}},50)}
function render0(){
  // Commit any open inline editor BEFORE #app is replaced. Otherwise innerHTML replacement destroys
  // the focused <input>/<textarea> without firing blur, so finish() never runs and `textMode` stays
  // stuck true — after which every tap on the field tries to create text instead of selecting or
  // dragging a player. That is the iPad "frozen, needs reload" lockup. blur() runs finish()
  // synchronously (which removes the editor, resets textMode, and re-renders with the committed
  // value), so we abort this pass; if blur didn't commit, tear the editor down so the flag can't stick.
  try{
    var _oe=document.querySelector('.inline-edit-multi')||document.querySelector('.inline-edit');
    if(_oe){
      _oe.blur();
      if(!document.body.contains(_oe))return;
      _oe.remove();_inlineEditActive=false;textMode=false;
    }
  }catch(_){}
  // Release any pointer capture the field SVG holds BEFORE we replace #app (which detaches the SVG).
  // Otherwise the capture strands on the detached node and iOS keeps routing touches there, freezing
  // the field while the dock still works. This is the "field froze, rest of screen still registered"
  // lockup, typically after a marquee/route-delete gesture whose pointerup re-rendered.
  if(_svgCapPid!=null){
    try{var _csv=document.getElementById('fSvg');if(_csv&&_csv.releasePointerCapture&&(!_csv.hasPointerCapture||_csv.hasPointerCapture(_svgCapPid)))_csv.releasePointerCapture(_svgCapPid);}catch(_){}
    _svgCapPid=null;
  }
  try{
  var card=cards[activeIdx];
  syncRouteSpace(card); // keep green-dot routes glued to players across view flips
  var oPlayers=getOffPlayers(card);
  var dPlayers=getDefPlayers(card);
  var h='<div class="app-shell v2'+(coachView?' coach-view':'')+(coachView&&coachFit?' coach-fit':'')+'">';

  // Demo banner
  h+=jbBanner();
  if(demoMode){h+='<div class="demo-banner">You\'re in Demo Mode. Start your 7-day free trial to save your work. <button id="demoBannerSignUp">Start Free Trial</button></div>';}
  // Topbar
  h+='<div class="v2-top">';
  h+='<div class="v2-brand"><img src="jb-icon.svg" alt="Juice Box" width="28" height="28"/></div>';
  h+='<div class="v2-title-wrap"><button class="v2-title" id="v2Title" title="Rename play">'+(esc(card.play)||'Untitled')+'</button></div>';
  h+='<div class="v2-right">';
  if(demoMode){h+='<span class="v2-user" style="color:#b69cfb">Demo</span><button class="v2-iconbtn" id="btnExitDemo">Sign Up</button>';}
  else if(currentUser){if(jbRw)h+='<button class="v2-iconbtn v2-rw" id="btnRewards" title="Give a coach $'+jbMoney(jbRw.annual_cents/100)+', get $'+jbMoney(jbRw.annual_cents/100)+'">Earn rewards</button>';h+='<button class="v2-iconbtn v2-acct" id="btnAccount" title="Account &amp; billing"><span class="v2-user">'+esc(currentUser.email)+'</span>Account</button>';}
  // Three menus by job: finish the drawing (Build), turn it into something for practice or game day
  // (Create), get it out of the app (Export). Playbook is a split button: open it, or add this card.
  var tmI=function(id,name,sub,extra){return '<button class="v2-menu-item tm-item" role="menuitem" id="'+id+'"'+(extra||'')+'><span class="tm-n">'+name+'</span>'+(sub?'<span class="tm-s">'+sub+'</span>':'')+'</button>'};
  var tmMenu=function(key,label,icon,body,cls){return '<div class="v2-menu-wrap"><button class="v2-iconbtn'+(cls?' '+cls:'')+'" id="btn'+key+'Menu" data-menu="'+key+'" aria-haspopup="menu" aria-expanded="false">'+icon+label+'</button><div class="v2-menu tm-menu" id="menu'+key+'" role="menu" aria-label="'+label+'" style="display:none">'+body+'</div></div>'};
  h+='<div class="v2-menu-wrap v2-split"><button class="v2-iconbtn" id="btnPlaybookTab" title="Open your call playbook">Playbook</button><button class="v2-iconbtn v2-caret" id="btnPlaybookMenu" data-menu="Playbook" aria-haspopup="menu" aria-expanded="false" aria-label="More Playbook actions">&#9662;</button>'+
    '<div class="v2-menu tm-menu" id="menuPlaybook" role="menu" aria-label="Playbook" style="display:none">'+tmI('btnPlaybookOpen','Open Playbook','Find any call in three taps')+tmI('btnCardToPlaybook','Add this card to Playbook','Save this play with its picture')+'</div></div>';
  h+=tmMenu('Build','Build','<svg viewBox="0 0 24 24"><path d="M4 20 L10 8 L14 14 L20 4"/><path d="M15 4h5v5"/></svg>',
    tmI('btnRouteEditor','Route editor','Build routes on the yard grid')+tmI('btnSchemeBuilder','Blocking schemes','Draw all five linemen at once'));
  h+=tmMenu('Create','Create','<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="13" y2="16"/></svg>',
    tmI('btnCallSheet','Call sheet','Situational calls on one page')+tmI('btnPlaySheet','Play sheet','Diagrams with position assignments')+tmI('btnInstallSheet','Install sheet','2 to 12 plays a page')+
    tmI('btnPacket','Scout packet','Filter and group scout cards')+(jbTendencyOn()?tmI('btnTendency','Tendency report','Formation stats on each formation&rsquo;s drawing'):'')+tmI('btnTeachingCard','Teaching card','Diagram with optional film'),'v2-create');
  h+=tmMenu('Export','Export','<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/></svg>',
    tmI('btnExportPDF','Print / PDF','Every card in this file')+tmI('btnExportPNG','PNG','Picture of this card')+
    '<button class="v2-menu-item tm-item" role="menuitem" id="btnPptx" data-keepopen="1" aria-expanded="false"><span class="tm-n">Editable PowerPoint</span><span class="tm-s">Players and routes as real shapes</span></button>'+
    '<div class="tm-scope" id="pptxScope" style="display:none"><span class="tm-s">Which cards?</span><button class="v2-menu-chip" id="btnPptxOne">This card</button><button class="v2-menu-chip" id="btnPptxAll">All '+cards.length+' cards in this file</button></div>');
  h+='<button class="v2-iconbtn" id="btnDarkField" title="Dark field" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>Dark</button>';
  h+='<button class="v2-iconbtn" id="btnWhatsNew" title="What&rsquo;s new"><svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>What&rsquo;s new<span class="wn-dot" id="wnDot" hidden></span></button>';
  h+='<button class="v2-iconbtn" id="btnHelp" title="Help"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>Help</button>';
  h+='</div></div>';

  // Team Branding Modal
  h+='<div id="brandingModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:400px;max-width:90vw;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Team Branding</span><button id="brandingClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  h+='<div style="margin-bottom:14px"><label style="font-family:\'JetBrains Mono\',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:rgba(58,58,56,.45);display:block;margin-bottom:4px;font-weight:500">Team Name</label>';
  h+='<input id="brandTeamName" type="text" value="'+esc(teamBranding.teamName)+'" placeholder="e.g. Corner Canyon Chargers" style="width:100%;padding:8px 10px;border:1px solid rgba(58,58,56,.15);border-radius:2px;font-family:\'Space Grotesk\',sans-serif;font-size:13px"/></div>';
  h+='<div style="margin-bottom:14px"><label style="font-family:\'JetBrains Mono\',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:rgba(58,58,56,.45);display:block;margin-bottom:4px;font-weight:500">Logo URL</label>';
  h+='<input id="brandLogoUrl" type="url" value="'+esc(teamBranding.logoUrl)+'" placeholder="https://example.com/logo.png" style="width:100%;padding:8px 10px;border:1px solid rgba(58,58,56,.15);border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:11px"/>';
  h+='<div style="font-size:10px;color:rgba(58,58,56,.4);margin-top:3px;font-family:\'JetBrains Mono\',monospace">Paste a direct link to your team logo image</div></div>';
  h+='<div style="margin-bottom:14px"><label style="font-family:\'JetBrains Mono\',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:rgba(58,58,56,.45);display:block;margin-bottom:4px;font-weight:500">Or upload a logo file</label>';
  h+='<input id="brandLogoFile" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="width:100%;font-family:\'JetBrains Mono\',monospace;font-size:11px"/>';
  h+='<div style="font-size:10px;color:rgba(58,58,56,.4);margin-top:3px;font-family:\'JetBrains Mono\',monospace">An uploaded file prints on Play sheets. Most logo links cannot. A PNG with a clear background looks best.</div>';
  if(teamBranding.logoData)h+='<button id="brandLogoRemove" type="button" style="margin-top:6px;background:none;border:none;color:#b42318;font-family:\'JetBrains Mono\',monospace;font-size:10px;cursor:pointer;padding:0;text-decoration:underline">Remove uploaded logo</button>';
  h+='</div>';
  h+='<div style="margin-bottom:14px"><label style="font-family:\'JetBrains Mono\',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:rgba(58,58,56,.45);display:block;margin-bottom:4px;font-weight:500">Primary Color</label>';
  h+='<div style="display:flex;align-items:center;gap:10px"><input id="brandColor" type="color" value="'+esc(teamBranding.primaryColor)+'" style="width:44px;height:34px;border:1px solid rgba(58,58,56,.15);border-radius:2px;cursor:pointer;padding:2px"/>';
  h+='<span id="brandColorHex" style="font-family:\'JetBrains Mono\',monospace;font-size:12px;color:#3A3A38">'+esc(teamBranding.primaryColor)+'</span></div></div>';
  h+='<div style="margin-bottom:14px;text-align:center"><img id="brandLogoPrev" src="'+esc(teamBranding.logoData||teamBranding.logoUrl||'')+'" style="max-height:60px;max-width:200px;object-fit:contain;'+((teamBranding.logoData||teamBranding.logoUrl)?'':'display:none')+'" onerror="this.style.display=\'none\'"/></div>';
  h+='<button id="brandingSave" style="width:100%;padding:10px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:11px;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase">Save Branding</button>';
  h+='</div></div>';

  // Playbooks Modal
  h+='<div id="playbooksModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:520px;max-width:90vw;max-height:85vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">PDF Library</span><button id="playbooksClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-bottom:16px;letter-spacing:.05em">PDFs persist across weeks and are included when you share.</div>';
  // Upload area
  h+='<div style="margin-bottom:16px;padding:14px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:2px;text-align:center">';
  h+='<input type="file" id="pbUploadFile" accept=".pdf" multiple style="display:none"/>';
  h+='<button id="pbUploadBtn" style="padding:8px 20px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:10px;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase">+ Upload PDF</button>';
  h+='<div id="pbUploadStatus" style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-top:6px;min-height:16px"></div>';
  h+='</div>';
  // Playbook list
  h+='<div id="pbList">';
  if(userPlaybooks.length===0){
    h+='<div style="text-align:center;padding:20px;color:rgba(58,58,56,.35);font-family:\'JetBrains Mono\',monospace;font-size:11px">No playbooks uploaded yet</div>';
  }else{
    for(var pbi=0;pbi<userPlaybooks.length;pbi++){
      var pb=userPlaybooks[pbi];
      h+='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:#fff;border:1px solid rgba(58,58,56,.1);border-radius:2px;margin-bottom:6px">';
      if(pb.thumb){h+='<img src="'+pb.thumb+'" style="width:48px;height:62px;object-fit:cover;border-radius:2px;border:1px solid rgba(58,58,56,.1);flex-shrink:0"/>';}
      else{h+='<div style="width:48px;height:62px;background:rgba(58,58,56,.06);border-radius:2px;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:18px">&#x1F4C4;</div>';}
      h+='<div style="flex:1;min-width:0"><div style="font-family:\'Space Grotesk\',sans-serif;font-weight:600;font-size:13px;color:#3A3A38;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(pb.name)+'</div>';
      h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.35);margin-top:2px">PDF</div></div>';
      h+='<button class="pb-del-btn" data-pbidx="'+pbi+'" style="background:none;border:1px solid rgba(255,140,105,.3);color:#FF8C69;font-family:\'JetBrains Mono\',monospace;font-size:9px;padding:4px 10px;border-radius:2px;cursor:pointer;font-weight:500;letter-spacing:.05em;text-transform:uppercase;flex-shrink:0">Delete</button>';
      h+='</div>';
    }
  }
  h+='</div>';

  // Glossary section
  h+='<div style="margin-top:20px;padding-top:16px;border-top:1px solid rgba(58,58,56,.12)">';
  h+='<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:14px;color:#8b5cf6">Defensive Glossary</span></div>';
  h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-bottom:12px;letter-spacing:.05em">Upload a terminology PDF your players can reference anytime.</div>';
  if(glossaryPdf){
    h+='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:#fff;border:1px solid rgba(58,58,56,.1);border-radius:2px">';
    if(glossaryPdf.thumb){h+='<img src="'+glossaryPdf.thumb+'" style="width:48px;height:62px;object-fit:cover;border-radius:2px;border:1px solid rgba(58,58,56,.1);flex-shrink:0"/>';}
    else{h+='<div style="width:48px;height:62px;background:rgba(58,58,56,.06);border-radius:2px;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:18px">&#x1F4D6;</div>';}
    h+='<div style="flex:1;min-width:0"><div style="font-family:\'Space Grotesk\',sans-serif;font-weight:600;font-size:13px;color:#3A3A38;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(glossaryPdf.name)+'</div>';
    h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.35);margin-top:2px">Glossary PDF</div></div>';
    h+='<button id="glossaryDel" style="background:none;border:1px solid rgba(255,140,105,.3);color:#FF8C69;font-family:\'JetBrains Mono\',monospace;font-size:9px;padding:4px 10px;border-radius:2px;cursor:pointer;font-weight:500;letter-spacing:.05em;text-transform:uppercase;flex-shrink:0">Remove</button>';
    h+='</div>';
  }else{
    h+='<div style="padding:14px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:2px;text-align:center">';
    h+='<input type="file" id="glossaryFile" accept=".pdf" style="display:none"/>';
    h+='<button id="glossaryUploadBtn" style="padding:8px 20px;background:#B8A88A;color:#fff;border:none;border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:10px;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase">+ Upload Glossary PDF</button>';
    h+='<div id="glossaryStatus" style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-top:6px;min-height:16px"></div>';
    h+='</div>';
  }
  h+='</div>';

  h+='</div></div>';

  // Scouting Reports Modal
  var sr=getScoutReports();
  h+='<div id="reportsModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:520px;max-width:90vw;max-height:85vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Scouting Reports</span><button id="reportsClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-bottom:16px;letter-spacing:.05em">Upload scouting report PDFs for <strong>'+esc(gameTitle)+'</strong>. These change each week.</div>';
  // Upload area
  h+='<div style="margin-bottom:16px;padding:14px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:2px;text-align:center">';
  h+='<input type="file" id="srUploadFile" accept=".pdf" multiple style="display:none"/>';
  h+='<button id="srUploadBtn" style="padding:8px 20px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:10px;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase">+ Upload PDF</button>';
  h+='<div id="srUploadStatus" style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-top:6px;min-height:16px"></div>';
  h+='</div>';
  // Report list
  h+='<div id="srList">';
  if(sr.length===0){
    h+='<div style="text-align:center;padding:20px;color:rgba(58,58,56,.35);font-family:\'JetBrains Mono\',monospace;font-size:11px">No scouting reports for this week</div>';
  }else{
    for(var sri=0;sri<sr.length;sri++){
      var rpt=sr[sri];
      h+='<div style="display:flex;align-items:center;gap:10px;padding:10px;background:#fff;border:1px solid rgba(58,58,56,.1);border-radius:2px;margin-bottom:6px">';
      if(rpt.thumb){h+='<img src="'+rpt.thumb+'" style="width:48px;height:62px;object-fit:cover;border-radius:2px;border:1px solid rgba(58,58,56,.1);flex-shrink:0"/>';}
      else{h+='<div style="width:48px;height:62px;background:rgba(58,58,56,.06);border-radius:2px;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:18px">&#x1F4CB;</div>';}
      h+='<div style="flex:1;min-width:0"><div style="font-family:\'Space Grotesk\',sans-serif;font-weight:600;font-size:13px;color:#3A3A38;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(rpt.name)+'</div>';
      h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.35);margin-top:2px">Scouting Report</div></div>';
      h+='<button class="sr-del-btn" data-sridx="'+sri+'" style="background:none;border:1px solid rgba(255,140,105,.3);color:#FF8C69;font-family:\'JetBrains Mono\',monospace;font-size:9px;padding:4px 10px;border-radius:2px;cursor:pointer;font-weight:500;letter-spacing:.05em;text-transform:uppercase;flex-shrink:0">Delete</button>';
      h+='</div>';
    }
  }
  h+='</div>';
  h+='</div></div>';

  // Help Modal. Styled by the shared modal skin in styles.css (#helpModal rules). Keep the text in
  // step with the UI when features change.
  h+='<div id="helpModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.55);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:28px 32px;width:680px;max-width:92vw;max-height:85vh;overflow-y:auto;box-shadow:0 12px 40px rgba(0,0,0,.3)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px"><span style="font-family:\'Bebas Neue\',sans-serif;font-size:26px;color:#20201f;letter-spacing:.04em">How to Use Juice Box</span><button id="helpClose" aria-label="Close help" style="background:none;border:none;font-size:22px;cursor:pointer;color:#666">&times;</button></div>';

  var hs='font-family:\'Oswald\',sans-serif;font-weight:600;font-size:14px;color:#20201f;letter-spacing:.08em;text-transform:uppercase;margin:20px 0 8px;padding-bottom:6px;border-bottom:2px solid #B8A88A';
  var ps='font-family:\'Space Grotesk\',sans-serif;font-size:13px;color:#3A3A38;line-height:1.6;margin-bottom:6px';
  var ts='font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.5);letter-spacing:.04em;margin-bottom:10px';
  var kb='background:#e8e6e1;padding:1px 5px;border-radius:2px;border:1px solid #ccc';
  function hSec(t){return '<div class="hg-sec" style="'+hs+'">'+t+'</div>'}
  function hP(t){return '<div style="'+ps+'">'+t+'</div>'}
  function hI(name,t){return '<div class="hg-item" style="'+ps+'"><b>'+name+'</b> &mdash; '+t+'</div>'}
  function hK(keys,t){return '<div style="'+ts+'"><kbd style="'+kb+'">'+keys+'</kbd> &nbsp; '+t+'</div>'}

  h+='<div class="hs-box"><input type="search" id="helpSearch" placeholder="Search help: &ldquo;export a video&rdquo;, &ldquo;curved line&rdquo;&hellip;" aria-label="Search help" autocomplete="off"/></div>';
  h+='<div id="helpResults" class="hs-results" hidden></div>';
  h+='<div id="helpPopular" class="hs-pop"><div class="hs-poph">Popular questions</div>';
  [0,6,23,27,1,20].forEach(function(i){var e=JB_HELP_QA[i];if(e)h+='<button type="button" class="hs-chip" data-hq="'+i+'">'+e.q+'</button>'});
  h+='</div><div id="helpGuide">';
  h+=hP('Juice Box Football is a scout card tool for football coaches. Draw the plays you expect to see, organize them by week, print or share them with your players, and keep your own call playbook one tap away.');

  h+=hSec('The screen');
  h+=hI('Top bar','The play name (tap it to rename), then <b>Playbook</b>, <b>Build</b>, <b>Create</b>, <b>Export</b>, <b>Dark</b> (a dark field that is easier on the eyes; prints stay white), <b>What&rsquo;s new</b> and <b>Help</b>.');
  h+=hI('Left panel','Setup for the card you are on: field, hash, view, formation, front, your concepts and coverages, and details. The <b>SETUP</b> tab on its edge hides or shows it. Hover a short name like 4-3 OV to see the full name.');
  h+=hI('Field','The card itself. The toolbar floating over it has undo, the drawing tools and Coach View.');
  h+=hI('Right panel','Your library: files and the plays inside the open file. The <b>LIBRARY</b> tab on its edge hides or shows it.');
  h+=hI('Bottom bar','One tab per card in the open file. Tap to switch, <b>+ Card</b> to add a card.');

  h+=hSec('Make your first card');
  h+=hP('New accounts start with a short checklist in the corner that walks through these steps on a sample card. Close it any time.');
  h+=hP('<b>1.</b> Tap <b>+ Card</b> in the bottom bar to add a card.');
  h+=hP('<b>2.</b> In the left panel, pick an offense formation and a defense front.');
  h+=hP('<b>3.</b> Set the hash, then scroll to Details for the play name and down &amp; distance.');
  h+=hP('<b>4.</b> Tap a player and drag from the green dot to draw their route.');
  h+=hP('Everything saves on its own as you work. Signed in, it also syncs to your account so it is there on your other devices.');

  h+=hSec('Left panel: card setup');
  h+=hI('Field','High School, College, NFL or Blank hash marks. Then where on the field: Open, Midfield, Red Zone, Goal Line or Backed Up. <b>Line to Gain</b> adds the first-down line. <b>Grid</b> adds a light 1-yard grid, which also prints.');
  h+=hI('Hash','Ball on the left hash, middle or right hash.');
  h+=hI('View','Which side sits at the bottom of the card. <b>Offense</b> puts the offense on the bottom, <b>Defense</b> puts the defense on the bottom. Drawings and moved players are kept separately for each view.');
  h+=hI('Color / White','Draw the offense as colored markers or plain white ones.');
  h+=hI('Oval / Circle','Draw the offense as ovals or circles. The center stays a square.');
  h+=hI('Flip','Mirrors the whole play left to right and switches the formation to match, so Trips Rt becomes Trips Lt in the header, packets and printouts.');
  h+=hI('Reset','Puts every player back where the formation starts them.');
  h+=hI('Header','Shows or hides the title band on the card.');
  h+=hI('Offense and Defense','Tap a built-in formation or front to load it. <b>None</b> leaves the defense off the card.');
  h+=hI('Add and remove players','<b>+ Add player</b> under Offense or Defense puts another player on the card (the count shows how many are on the field). Tap a player &rarr; <b>Remove</b> to take him off. Removed players are listed under the section with <b>Bring back</b>. Saved formations and fronts keep the players you added or removed.');
  h+=hI('Details','Play name, down &amp; distance, tags and tendency notes. Tags are Run, Pass, Screen, RPO, Play Action, Boot, Gadget and Special Teams.');

  h+=hSec('Your own formations and fronts');
  h+=hI('Save','Move the players where you want them, type a name under the Offense or Defense list, and tap <b>Save</b>. It captures the positions and labels.');
  h+=hI('Use','Saved ones show under the built-in list with a dashed outline. Tap one to load it. Its name carries to the card header.');
  h+=hI('Reorder','Use the up and down arrows next to a saved formation or front to move it in the list.');
  h+=hI('Delete','Tap the <b>&#x2715;</b> next to it. Cards already built on it keep their players where they are.');
  h+=hI('Saved Combos','Now part of <b>My concepts</b> (below). Combos you saved before still show in that list.');

  h+=hSec('My concepts and My coverages');
  h+=hP('Build your own once and put them on any card. There are no built-in routes, concepts or coverages: everything here is yours.');
  h+=hI('My concepts','Draw a play&rsquo;s routes and the line&rsquo;s blocks on a card, type a name under <b>My concepts</b> in the left panel and tap <b>Save</b>. Tap it on any other card and every route lands by position: #1, #2 and #3 to the strength, the weak side, the back and the line. It flips itself for the other side.');
  h+=hI('My coverages','Draw the zones (Zone tool) and a drop line from each defender (Pen), then name it under <b>My coverages</b> and <b>Save</b>. Rules typed on that card&rsquo;s play sheet come along. Tap it on any card to draw it; <b>Clear coverage</b> takes it off.');
  h+=hI('Replace or delete','Saving with a name you already used replaces it. The <b>&#x2715;</b> next to one deletes it. Cards you already made keep their drawings.');

  h+=hSec('Players and routes');
  h+=hI('Move','Drag any player. Positions are saved per card.');
  h+=hI('Draw a route','Tap a player, then drag from the green dot and let go to set the first leg. The dot moves to the end of the route, so drag again to add the next leg.');
  h+=hI('Shape a route','Drag any point on the route to move it. Drag the small grey handle in the middle of a leg to bend it into a curve. Double-tap a point to remove it.');
  h+=hI('Player menu','Tap a player to open a small menu at the player. <b>Label</b> sets a jersey number or short label. <b>Color</b> changes the marker color for skill players and defenders. <b>Read</b> (defenders) puts a triangle, square or circle around an option read key. <b>Shade</b> shades a lineman left, right or full. <b>Scheme</b> (linemen) puts a saved blocking scheme on the whole line. <b>Block</b> (backs and tight ends) adds a block. <b>Line</b> appears once a route is drawn and sets its style, width, end and color, leg by leg. <b>Routes</b> (receivers) holds your saved routes: tap one to put it on the player, flipped to his side automatically.');
  h+=hI('Snap to yards','Off by default. Turn it on in a receiver&rsquo;s <b>Routes</b> tab and routes you draw or drag on the field snap to whole yards and clean straight, flat or 45&deg; breaks, with live depth, length and angle tags while you drag.');
  h+=hI('Option branches','With the Pen, start a line on a route or on another line and it branches off it: it stays attached when you move the route or the player.');
  h+=hI('Keyboard','Press Tab to move to a player and Enter to open his menu. Arrow keys move between players.');
  h+=hI('Pop-up menus','Drag a menu by the grip bar at its top to move it out of the way.');

  h+=hSec('Drawing tools');
  h+=hI('Select','Drag a box around players, drawings and text to select several at once, then move or delete them together.');
  h+=hI('Pen','Draw on the field. A strip under the toolbar sets the color, the width and the style: Solid, Arrow, Block, Dotted, Motion (a squiggle that turns into a solid line) or Marker for freehand. <b>Dashed</b> works with any of them.');
  h+=hI('Eraser','Tap a drawn line to remove it.');
  h+=hI('Circle and Rectangle','Mark a spot on the field.');
  h+=hI('Zone','Draws a see-through coverage zone: oval, circle, square or triangle, in the color you pick. Drag the corner handles to resize it; tap it for color, duplicate and delete.');
  h+=hI('Read numbers','The circled 1 in the toolbar. Tap the field to drop QB read circles: 1, then 2, then 3. Drag one to move it, double-tap to change the number, select it for size and color. Escape or tapping the tool again leaves it.');
  h+=hI('Text','Tap the field to place a text box. Double-tap it to edit. Select it for size, color and duplicate. Click an empty part of the field to deselect it.');
  h+=hI('Undo and Redo','The two arrows at the top left of the field.');
  h+=hI('Delete Selected','Removes whatever is selected. <b>Clear All</b> next to it wipes every drawing, route and text box on the card.');
  h+=hI('Coach View','Fills the screen with the card for teaching or film sessions. Step through cards with the arrows, switch view, and tap the last button to fit or fill the screen. Escape or the exit button leaves it.');

  h+=hSec('Route editor');
  h+=hP('Build a route once, exactly, then put it on any receiver with one tap. Open it from <b>Build &rarr; Route editor</b>, or tap a receiver &rarr; <b>Routes</b> &rarr; <b>+ New route</b>.');
  h+=hI('Draw','Tap the grid to add each break. Drag a point to move it. Everything snaps to whole yards, and tags show the depth of every break (from the line of scrimmage), each leg&rsquo;s length and the angle of each break.');
  h+=hI('Bend','Drag the &#9670; in the middle of a leg to curve it. Tap the leg, then Straighten, to undo it.');
  h+=hI('Line style','The Line row styles the whole route solid, dashed or squiggle. Tap one leg to style just that leg, or Split it in half. <b>Start of route</b> makes the first &#8531;, &#189;, &#8532; or all of it squiggle or dashed. Width and End (arrow, bar, dot, none) are below.');
  h+=hI('Options','Tap a break point (or the player) and <b>+ Option from here</b> to draw a choice or option route. Switch between the main route and each option at the top.');
  h+=hI('Sides','Opened from a receiver on the left, the editor shows the sideline on the left. Routes flip automatically for either side.');
  h+=hI('Save and use','Name it and Save. If you opened it from a player, the route goes on that player too. Saved routes show on every receiver&rsquo;s Routes tab and sync to your account.');
  h+=hI('Manage','<b>Manage</b> under My routes: check routes to delete several at once, use the arrows to set their order, or duplicate one to make a variation. To rename, open it, change the name and save.');

  h+=hSec('Blocking schemes');
  h+=hP('Draw the whole offensive line&rsquo;s blocks at once, save the scheme, and put it on any card with one tap. Open it from <b>Build &rarr; Blocking schemes</b>, or tap a lineman &rarr; <b>Scheme</b>.');
  h+=hI('Linemen','Tap LT, LG, C, RG or RT (on the grid or in the panel) to pick who you&rsquo;re editing. Pick several, or All, to edit them together: a tap on the grid adds the same step for each.');
  h+=hI('Draw','Tap the grid to add the next step. Drag a point to move it, or tap it and Delete point. Points snap to half yards. The card&rsquo;s defense shows in grey so you can block onto it.');
  h+=hI('Quick blocks and starters','Quick blocks (Drive, Reach, Zone, Down, Combo, Pull, Kick out, Hinge, Pass set) go on the linemen you pick, toward the play side. Starters fill the whole line: Inside zone, Outside zone, Power, Counter, Pass pro, Drive.');
  h+=hI('Branches','Tap a point on a block, then <b>+ Branch from here</b>, and tap the grid to draw a second block off it, like a double team that climbs to a linebacker. It gets its own end and solid or dashed style; <b>Done with branch</b> goes back to the main block. <b>Combo</b> draws the double team and the climb for you.');
  h+=hI('Play side and line','Left / Right mirrors the whole scheme. Set each lineman solid or dashed, with a bar, arrow or no end.');
  h+=hI('Use it','Save it by name, or Put on this card. On the field, tap any lineman &rarr; <b>Scheme</b>: tap a saved scheme for the whole line, &#x21C4; to put it on mirrored, Edit this line in the builder, or Clear the line.');

  h+=hSec('Library: files and plays');
  h+=hI('Search','The box at the top of the library searches every file at once: play names, notes, D&amp;D, tags, routes, formation, front and text on the card. Tap a result to open it. Press / to jump to search.');
  h+=hI('Files','A file is a set of cards: a game week, a play type, a situation, however you sort. Tap <b>+ File</b> to add a file and <b>&#8635;</b> to sort them. Rename or delete the open file at the bottom of the panel.');
  h+=hI('Plays','Every card in the open file. Tap one to open it, drag to reorder, <b>&#x2715;</b> to delete. The tag buttons filter the list.');
  h+=hI('Dup and Flip','<b>Dup</b> copies the current card. <b>Flip</b> copies it, mirrors the copy and switches its formation (Trips Rt becomes Trips Lt).');
  h+=hI('Select','Pick several cards at once, then Print, Share, Copy or Move them to another file as a batch.');
  h+=hI('Bottom bar','The same cards as tabs. Drag a tab to reorder. The bar and the list stay where you scrolled them.');

  h+=hSec('Playbook');
  h+=hP('<b>Playbook</b> in the top bar is your own call finder. Add every call once, then find any of them in three taps. It has a <b>Defense</b> side and an <b>Offense</b> side, each with its own call list; switch between them at the top.');
  h+=hI('Find a call','Defense: pick a pressure type (Base, Sim, Blitz, Twist game), then a front, then a coverage. Offense: pick a play type (Run, Pass, RPO, Screen, Play action, Trick), then a formation, then a concept. Flip the order with the switch at the top. Search by name any time.');
  h+=hI('Play card','Tap a call to see its drawing and details (front, coverage, pressure and who is coming on defense; formation, concept, play type and personnel on offense). A call with several sheets shows them all in order.');
  h+=hI('Import','Upload a call list as a CSV, then your playbook as a PDF. Each call with a slide number gets that page as its picture, and a call with several numbers gets every sheet. Import fills the side you have open, and each side has its own blank template in the Import window.');
  h+=hI('Add call','Add or edit one call by hand, with one or more pictures.');
  h+=hI('Add the card you are on','Tap the arrow next to <b>Playbook</b> in the top bar, then <b>Add this card to Playbook</b>. The formation, concept and play type are filled in from the card.');
  h+=hI('Share','Creates a view-only link for your staff. They need no account and cannot change anything. Turn the link off at any time. A coach you add under Account gets his own login with his own cards, so he still needs this link to see your book.');
  h+=hP('Only you can see your playbook unless you create a share link.');

  h+=hSec('Build menu');
  h+=hI('Route editor','Build a route once on the yard grid (see Route editor above).');
  h+=hI('Blocking schemes','Draw all five linemen at once (see Blocking schemes above).');

  h+=hSec('Create menu');
  h+=hI('Call sheet','Your calls by situation for the sideline, saved with the file. Pick <b>Offense</b> or <b>Defense</b> at the top; each has its own boxes (down and distance, red zone, goal line, 2-minute, 4th down, plus Shots, Screens and RPO on offense, or Vs Trips, Vs Empty, Pressures and Sims on defense). Type one call per line and rename any box. <b>Fill</b> pulls calls in from your cards and Playbook by tag and down and distance. Download a PDF or PNG.');
  h+=hI('Game plan call sheet','On the Defense call sheet, switch <b>One page</b> to <b>Game plan (2 pages)</b>. Page 1 has 1st &amp; 10, 2nd down, Red Zone, Twist Games, a Notes box with your tendencies (type them as Label | note) and an Empty strip. Page 2 has numbered 3rd down favorites and every 3rd down call by front. Calls are color-coded by coverage from the words in the call; end a line with a tag like [c3] or [man] to set it yourself. Start a line with * to box it in red, or ## to start a group.');
  h+=hI('Play sheet','A playbook page for the current card: a title bar across the top, the drawing below it, cropped to what is drawn, and two note boxes underneath. Pick the Defense, Offense pass or Offense run template for the box titles, or rename them. Start a line with a term and a dash and the term prints red. Download one page as a PDF or PNG, or every card in the file as one PDF. + Add to Playbook puts the sheet straight onto a call in your Playbook and tells you what to fill in. The sheet uses the Offense/Defense view the card is in, and your notes are saved on the card. Pick <b>Team brand</b> (from Account), <b>Juice Box</b>, or <b>Custom</b> (upload a logo and pick a color right there) for the title bar, frame and name along the bottom. Pick a <b>Layout</b>: the two note boxes, <b>Assignments &middot; 4 plays</b> (a grid of plays over a rules-by-position table) or <b>Assignments &middot; 2 plays</b> (stacked plays with tags, the table and a side box). On the assignment layouts, <b>Print for</b> prints one position group (line, receivers, backs, D-line, linebackers, secondary) and <b>Player copy</b> leaves out your Notes column, or the side box on the 2-play layout. <b>Fit all plays</b> puts every play back to 100%, and a note warns you when text will print too small. A card tagged Pass or Run starts with matching position rows. Text in the PDF can be selected and searched.');
  h+=hI('Install sheet','Builds a printable install sheet from plays in any file: pick 2, 4 or 6 boxes a page, or 8, 10 or 12 (6 on page one, the rest on page two). Tap a play to fill the next box, or tap a box first to fill that one. The top is a solid bar in your team color with your logo in both corners. Pick Team brand, Juice Box or Custom for the logo and color.');
  h+=hI('Scout packet','Pulls cards from this file or every file by down, distance, formation, front, field zone, tags or words, groups them (each group gets a title page), then prints them, fills an install sheet, or copies them into a new file in order.');
  h+=hI('Teaching card','Puts the current card together with a photo or film clip. Choose 9:16, 16:9 or 1:1, and make a video as long as the clip. Edit the title bar text, add a caption, pick the branding, set how much room the play and film get, and zoom or drag each one. Create Video builds the .mp4; Save PNG or Share for a picture.');

  h+=hSec('Export menu');
  h+=hI('Print / PDF','Opens a print view of your cards with a save-as-PDF option, one card per page.');
  h+=hI('PNG','Saves the current card as a picture in your Downloads.');
  h+=hI('Editable PowerPoint','Tap it, then pick <b>This card</b> or <b>All cards in this file</b>. You get one slide per card. The field is a background picture, and every player, route, block, zone and label is a real PowerPoint shape: drag players, right-click a route and choose Edit Points to bend it, retype labels. Changes made in PowerPoint do not come back into Juice Box.');

  h+=hSec('Account, branding and staff');
  h+=hI('Team branding','<b>Account &rarr; Edit team branding</b>: your team name, your logo (upload the file, or paste a link) and your team color. Pick Team brand in the Play sheet, Install sheet, Call sheet or Teaching card to use them, or Custom there for a one-off. Only an uploaded logo can go into downloads.');
  h+=hI('Logos on the color bar','If your logo would disappear on your team color (a navy logo on a navy bar), it is set on a small white or dark backing automatically. Logos that already stand out are left alone.');
  h+=hI('Staff seats and share links','A coach you add under <b>Account &rarr; Your staff</b> gets his own login with his own cards and playbook. To let staff see your playbook, send a view-only link from <b>Playbook &rarr; Share</b>. To send cards, tap <b>Select</b> in the library, pick them, then <b>Share</b>.');

  h+=hSec('Keyboard shortcuts');
  h+=hK('Ctrl/Cmd + Z','Undo');
  h+=hK('Ctrl/Cmd + Shift + Z','Redo (Ctrl/Cmd + Y also works)');
  h+=hK('Ctrl/Cmd + C','Copy the selected line or text box, or the whole card if nothing is selected');
  h+=hK('Ctrl/Cmd + V','Paste');
  h+=hK('Delete / Backspace','Delete the selected item');
  h+=hK('Escape','Leave a drawing tool, deselect, close a menu, or exit Coach View');
  h+=hK('/','Jump to the library search');
  h+=hK('Tab, then Enter','Move to a player on the field and open his menu');
  h+=hK('Arrow keys','Move between players on the field, or between items in an open menu');

  h+='</div>';
  h+='<div style="margin-top:24px;text-align:center;font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.3);letter-spacing:.1em;text-transform:uppercase">Juice Box Football &middot; juiceboxfootball.cc</div>';
  h+='</div></div>';

  // What's New Modal: newest first. Add a release at the top of JB_WHATS_NEW when shipping something coaches will notice.
  h+='<div id="wnModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.55);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:28px 32px;width:620px;max-width:92vw;max-height:85vh;overflow-y:auto;box-shadow:0 12px 40px rgba(0,0,0,.3)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span style="font-family:\'Bebas Neue\',sans-serif;font-size:26px;color:#20201f;letter-spacing:.04em">What&rsquo;s new</span><button id="wnClose" aria-label="Close what&rsquo;s new" style="background:none;border:none;font-size:22px;cursor:pointer;color:#666">&times;</button></div>';
  JB_WHATS_NEW.forEach(function(r){
    h+='<div class="wn-rel"><div class="wn-date">'+r.date+'</div>';
    r.items.forEach(function(it){h+='<div class="wn-item"><b>'+it[0]+'</b><span>'+it[1]+'</span></div>'});
    h+='</div>';
  });
  h+='<div class="wn-foot">Ideas or something not working? <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a></div>';
  h+='</div></div>';

  // Saved Plays Modal
  h+='<div id="savedPlaysModal" style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;align-items:center;justify-content:center">';
  h+='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:520px;max-width:90vw;max-height:85vh;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  h+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Saved Plays</span><button id="savedPlaysClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.45);margin-bottom:16px;letter-spacing:.05em">Save plays to reuse across weeks. Click a play to load it.</div>';
  h+='<div id="savedPlaysList">';
  if(savedPlays.length===0){
    h+='<div style="text-align:center;padding:30px;color:rgba(58,58,56,.35);font-family:\'JetBrains Mono\',monospace;font-size:11px">No saved plays yet. Use the &#x1F4BE; button in the sidebar to save the current play.</div>';
  }else{
    for(var spi=0;spi<savedPlays.length;spi++){
      var sp=savedPlays[spi];
      h+='<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:#fff;border:1px solid rgba(58,58,56,.1);border-radius:3px;margin-bottom:6px;cursor:pointer;transition:.15s" data-spload="'+spi+'" onmouseover="this.style.borderColor=\'#C6A355\'" onmouseout="this.style.borderColor=\'rgba(58,58,56,.1)\'">';
      h+='<div style="flex:1;min-width:0">';
      h+='<div style="font-family:\'Space Grotesk\',sans-serif;font-weight:600;font-size:13px;color:#8b5cf6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(sp.name)+'</div>';
      var spMeta=[];
      if(sp.data&&sp.data.fk){var fmn=(FORMATIONS[sp.data.fk]||{}).name;if(fmn)spMeta.push(fmn)}
      if(sp.data&&sp.data.hash)spMeta.push(sp.data.hash);
      var asgnCount=sp.data&&sp.data.asgn?Object.keys(sp.data.asgn).length:0;
      if(asgnCount)spMeta.push(asgnCount+' route'+(asgnCount!==1?'s':''));
      if(sp.savedAt){var d=new Date(sp.savedAt);spMeta.push(d.toLocaleDateString())}
      h+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.4);margin-top:2px">'+esc(spMeta.join(' \u00B7 '))+'</div>';
      h+='</div>';
      h+='<button data-spdel="'+spi+'" style="background:none;border:none;color:rgba(58,58,56,.3);cursor:pointer;font-size:14px;padding:4px 6px;flex-shrink:0" title="Delete">&times;</button>';
      h+='</div>';
    }
  }
  h+='</div>';
  h+='</div></div>';

  // Bake iPad sidebar collapsed state into the layout HTML so render() doesn't briefly flash the sidebar before JS re-applies the class
  // ===== v2 body: setup panel | canvas region | library panel =====
  h+='<div class="v2-body">';
  h+=buildSetupPanelHtml(card);
  h+='<button class="panel-tab pt-left" id="togSetup" title="'+(spCollapsed?'Show':'Hide')+' the Setup panel" aria-label="'+(spCollapsed?'Show':'Hide')+' Setup panel" aria-expanded="'+(!spCollapsed)+'"><span class="pt-ar">'+(spCollapsed?'&#9656;':'&#9666;')+'</span><span class="pt-lbl">Setup</span></button>';
  h+='<div class="canvas-region">';
  if(!coachView){
    // floating clusters over the canvas (CHLK pattern)
    h+='<div class="fc fc-tl">';
    h+='<button class="fc-btn" id="tbUndo" title="Undo"'+(undoStack.length===0?' disabled':'')+'><svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg></button>';
    h+='<button class="fc-btn" id="tbRedo" title="Redo"'+(redoStack.length===0?' disabled':'')+'><svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.13-9.36L23 10"/></svg></button>';
    h+='</div>';
    h+='<div class="fc fc-tc">';
    h+='<span class="fc-sep"></span>';
    h+='<button class="fc-btn'+(selectMode?' on':'')+'" id="tbSelect" title="Select (box-select)"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3,2"/></svg></button>';
    h+='<button class="fc-btn'+(drawMode&&!eraserMode?' on':'')+'" id="tbPen" title="Pen"><svg viewBox="0 0 24 24"><path d="M17 3a2.83 2.83 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg></button>';
    h+='<button class="fc-btn'+(eraserMode?' on':'')+'" id="tbErase" title="Eraser"><svg viewBox="0 0 24 24"><path d="M20 20H7L3 16l9-9 8 8-4 4"/></svg></button>';
    h+='<button class="fc-btn'+(shapeMode==='circle'?' on':'')+'" id="tbCircle" title="Circle"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg></button>';
    h+='<button class="fc-btn'+(shapeMode==='rect'?' on':'')+'" id="tbRect" title="Rectangle"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/></svg></button>';
    h+='<button class="fc-btn'+(isZoneMode(shapeMode)?' on':'')+'" id="tbZone" title="Zone (coverage)"><svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="10" ry="6.5" fill="currentColor" fill-opacity=".35"/></svg></button>';
    h+='<button class="fc-btn'+(readMode&&!textMode&&!drawMode&&!eraserMode&&!shapeMode&&!lineMode&&!selectMode?' on':'')+'" id="tbRead" title="QB read numbers: tap the field for 1, 2, 3&hellip;"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M10.5 9.5 12.5 8v8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
    h+='<button class="fc-btn'+(textMode?' on':'')+'" id="tbText" title="Text"><svg viewBox="0 0 24 24"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg></button>';
    h+='</div>';
    // inline style strip drops below the cluster when a draw tool is active
    if(isZoneMode(shapeMode)){
      h+='<div class="pen-strip zone-strip">';
      for(var zsi=0;zsi<ZONE_SHAPES.length;zsi++){var zs=ZONE_SHAPES[zsi];
        h+='<button class="ps-style'+(shapeMode===zs[0]?' on':'')+'" data-zshape="'+zs[0]+'" title="'+zs[1]+' zone"><svg viewBox="0 0 24 24">'+zs[2]+'</svg></button>';}
      h+='<span class="fc-sep"></span>';
      for(var zci=0;zci<ZONE_COLORS.length;zci++){var zc=ZONE_COLORS[zci];
        h+='<button class="ps-dot zone-dot'+(zoneColor===zc?' on act':'')+'" data-zcolor="'+zc+'" style="background:'+zc+'"></button>';}
      h+='</div>';
    } else if((drawMode&&!eraserMode)||shapeMode){
      h+='<div class="pen-strip">';
      for(var dci=0;dci<DRAW_COLORS.length;dci++){
        var dc=DRAW_COLORS[dci];
        h+='<button class="ps-dot color-btn'+(drawColor===dc?' on act':'')+'" data-dc="'+dc+'" style="background:'+dc+'"></button>';
      }
      h+='<span class="fc-sep"></span>';
      var lineStyles=[
        ['curved','Solid','<line x1="5" y1="19" x2="19" y2="5"/>'],
        ['curvedarrow','Arrow','<line x1="5" y1="19" x2="19" y2="5"/><polyline points="13,5 19,5 19,11"/>'],
        ['curvedblock','Block','<line x1="5" y1="19" x2="19" y2="5"/><line x1="16" y1="3" x2="21" y2="8"/>'],
        ['dot','Dotted','<line x1="5" y1="19" x2="16" y2="8"/><circle cx="17.5" cy="6.5" r="2.5" fill="currentColor" stroke="none"/>'],
        ['zig','Motion (squiggle into solid)','<path d="M2 17l2.5-4 2.5 4 2.5-4 2.5 4 2.5-4L17 15"/><polyline points="17,10 22,12 19,16"/>'],
        ['free','Marker (free draw)','<path d="M3 16c2.5-6 4.5 4 7-3s4.5 3 7-4 4 2 4-3"/>']
      ];
      for(var lsi=0;lsi<lineStyles.length;lsi++){
        var ls=lineStyles[lsi];
        h+='<button class="ps-style'+(drawMode&&!eraserMode&&drawStyle===ls[0]?' on':'')+'" data-lstyle="'+ls[0]+'" title="'+ls[1]+'"><svg viewBox="0 0 24 24">'+ls[2]+'</svg></button>';
      }
      h+='<button class="ps-style'+(drawDashed?' on':'')+'" id="tbDash" title="Dashed"><svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="7" y2="12"/><line x1="10" y1="12" x2="14" y2="12"/><line x1="17" y1="12" x2="21" y2="12"/></svg></button>';
      h+='<span class="fc-sep"></span>';
      for(var dwi=0;dwi<DRAW_WIDTHS.length;dwi++){
        var dw=DRAW_WIDTHS[dwi];
        h+='<button class="ps-style width-btn'+(drawWidth===dw?' on act':'')+'" data-dw="'+dw+'"><span style="width:'+(4+dwi*3)+'px;height:'+(4+dwi*3)+'px;border-radius:50%;background:currentColor;display:inline-block"></span></button>';
      }
      h+='</div>';
    }
    h+='<div class="fc fc-tr">';
    h+='<button class="fc-btn fc-danger" id="tbDel" title="Delete Selected"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>';
    h+='<button class="fc-btn fc-danger" id="tbClear" title="Clear All Drawings, Routes & Text"><svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>';
    h+='<span class="fc-sep"></span>';
    h+='<button class="fc-btn" id="btnCoachView" title="Coach View (fullscreen)"><rect x="4" y="5" width="16" height="11" rx="1.5" style="display:none"></rect><svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M12 16v4"/><path d="M8 20h8"/><path d="M8.5 12.5l2.5-2.5 2 2 3-4"/></svg></button>';
    h+='</div>';
  } else {
    // coach view: single minimal cluster, bottom center
    h+='<div class="fc" style="top:auto;bottom:14px;left:50%;transform:translateX(-50%)">';
    h+='<button class="fc-btn" id="cvExit" title="Exit Coach View"><svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>';
    h+='<span class="fc-sep"></span>';
    h+='<button class="fc-btn" id="btnPrevCard" title="Previous card"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg></button>';
    h+='<button class="fc-btn" id="btnNextCard" title="Next card"><svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg></button>';
    h+='<span class="fc-sep"></span>';
    h+='<button class="fc-btn'+(viewPerspective!=='off'?' on':'')+'" id="cvDef" title="Defense view"><svg viewBox="0 0 24 24"><path d="M12 21s8-4.5 8-11V5l-8-3-8 3v5c0 6.5 8 11 8 11z"/></svg></button>';
    h+='<button class="fc-btn'+(viewPerspective==='off'?' on':'')+'" id="cvOff" title="Offense view"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/></svg></button>';
    h+='<span class="fc-sep"></span>';
    h+='<button class="fc-btn'+(coachFit?' on':'')+'" id="btnCoachFit" title="Fit / Fill"><svg viewBox="0 0 24 24"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg></button>';
    h+='</div>';
  }

  // Quick Text stamp bar — hidden delegate carrying the real handlers (quick-text buttons proxy here)
  h+='<div class="quick-text-bar" id="qtBar" style="display:none">';
  h+='<span class="qt-label">Quick Text</span>';
  for(var qi=0;qi<quickTexts.length;qi++){
    h+='<button class="qt-btn" data-qt="'+qi+'">'+esc(quickTexts[qi])+'</button>';
  }
  h+='<button class="qt-edit" id="qtEditBtn" title="Add, remove, or reorder quick texts">Edit</button>';
  h+='</div>';

  h+='<div class="eb">';
  if(appMode==='playdesign') h+='<div class="field-col">';

  // Field SVG
  var svgClass=drawMode?'drawing':(textMode?'text-mode':((shapeMode||lineMode)?'drawing':''));
  // Give the SVG a definite (large, same-ratio) intrinsic size via width/height attributes. Safari
  // collapses a viewBox-only SVG with CSS width:auto/height:auto/aspect-ratio to zero height (blank
  // field); the attributes prevent that. They're 4x the viewBox so CSS max-width:100% always scales
  // them DOWN to fill the container — the field still grows to fill the space, never capped at 720.
  var vbStr=fieldVB?(fieldVB.x.toFixed(1)+' '+fieldVB.y.toFixed(1)+' '+fieldVB.w.toFixed(1)+' '+fieldVB.h.toFixed(1)):('0 0 '+FW+' '+FH);
  h+='<div class="field-wrap"><svg viewBox="'+vbStr+'" width="'+(FW*4)+'" height="'+(FH*4)+'" preserveAspectRatio="xMidYMid meet" id="fSvg"'+(svgClass?' class="'+svgClass+'"':'')+'>';
  h+=buildField(card);h+=buildZones(getCurLines(card));
  var rOff=getCurOffPlayers(card);
  var rDef=getCurDefPlayers(card);
  if(appMode==='playdesign'&&viewPerspective==='def'){
    // PD defensive: offense top (no routes), defense bottom (routes down)
    h+=buildPlayers(rOff,{},selSide==='off'?selPlayer:null,'o_',false,card.cl,null,false);
    h+=buildPlayers(rDef,card.asgn,selSide==='def'?selPlayer:null,'d_',true,card.cl,card.routePts,true,true,card.pn);
    h+=buildDrawnLines(getCurLines(card));
    h+=buildTextLabels(card);h+=buildTextBoxes(card);
    h+=buildShapeHandles(card);h+=buildWaypointHandles(card,rDef);
  } else if(appMode==='playdesign'&&viewPerspective==='off'){
    // PD offensive: defense top (no routes), offense bottom (routes up)
    h+=buildPlayers(rDef,{},selSide==='def'?selPlayer:null,'d_',true,card.cl,null,false);
    h+=buildPlayers(rOff,card.asgn,selSide==='off'?selPlayer:null,'o_',false,card.cl,card.routePts,true,false,card.pn);
    h+=buildDrawnLines(getCurLines(card));
    h+=buildTextLabels(card);h+=buildTextBoxes(card);
    h+=buildShapeHandles(card);h+=buildWaypointHandles(card,rOff);
  } else if(viewPerspective==='off'){
    // Scout offensive: offense top (routes down), defense bottom (no routes)
    h+=buildPlayers(rOff,card.asgn,selSide==='off'?selPlayer:null,'o_',false,card.cl,card.routePts,true,true);
    h+=buildPlayers(rDef,card.asgn,selSide==='def'?selPlayer:null,'d_',true,card.cl,card.routePts,true,true);
    h+=buildDrawnLines(getCurLines(card));
    h+=buildTextLabels(card);h+=buildTextBoxes(card);
    h+=buildShapeHandles(card);h+=buildWaypointHandles(card,selSide==='def'?rDef:rOff);
  } else {
    // Scout defensive (default): defense top (no routes), offense bottom (routes up)
    h+=buildPlayers(rDef,card.asgn,selSide==='def'?selPlayer:null,'d_',true,card.cl,card.routePts,true,true);
    h+=buildPlayers(rOff,card.asgn,selSide==='off'?selPlayer:null,'o_',false,card.cl,card.routePts);
    h+=buildDrawnLines(getCurLines(card));
    h+=buildTextLabels(card);h+=buildTextBoxes(card);
    h+=buildShapeHandles(card);h+=buildWaypointHandles(card,selSide==='def'?rDef:rOff);
  }
  h+='</svg>';
  // Floating two-level player context popup — categories on bottom, sub-options on top when active
  if(selPlayer){
    var ppPlayers=selSide==='def'?getCurDefPlayers(card):getCurOffPlayers(card);
    var ppP=ppPlayers[selPlayer];
    if(ppP){
      var ppIsOl=(ppP.side==='ol'||ppP.side==='c');
      var ppIsSkill=(ppP.side==='wr'||ppP.side==='rb'||ppP.side==='te');
      var ppIsDef=selSide==='def';
      var ppCl=card.cl[selPlayer]||'';
      // Decide which categories to show for this player type
      var cats=[];
      cats.push(['label','Label']);
      if(ppIsSkill||ppIsDef)cats.push(['color','Color']);
      if(ppIsOl)cats.push(['shade','Shade']);
      if(ppIsSkill)cats.push(['block','Block']);
      if(ppIsOl&&!ppIsDef)cats.push(['scheme','Scheme']);
      if(ppIsDef)cats.push(['read','Read']);
      // 'Line' tab shows when the player has a hand-drawn (custom) route — lets you pick
      // style/width/end the same way the freehand draw tool does.
      var ppHasCustom=card.asgn[selPlayer]==='custom';
      if(ppHasCustom)cats.push(['line','Line']);
      // 'Routes' tab: save the drawn route once, then put it on any skill player with one tap.
      if(ppIsSkill&&!ppIsDef)cats.push(['route','Routes']);
      // Player context popup — one floating context card at the object (tabs + option rows,
      // all driven by the shared data-pp-* button handlers below).
      // Capture the active category's option buttons into a string for the card shell.
      var subInner='';
      if(popupCat){
        var _ppHSave=h; h='';
        if(popupCat==='label'){
          h+='<input class="pp-input" id="ppLabel" type="text" placeholder="Number / label" maxlength="4" value="'+esc(ppCl)+'" style="width:140px"/>';
          // Marker form for offense skill/QB: keep the oval, or show just the letter/number
          if(!ppIsDef&&!ppIsOl){
            var curForm=(card.pShape&&card.pShape[selPlayer])||'oval';
            h+='<span class="pp-sep" style="display:inline-block;width:1px;height:18px;background:rgba(0,0,0,.15);margin:0 4px"></span>';
            h+='<button class="pp-btn'+(curForm!=='letter'?' act':'')+'" data-pp-form="oval">Oval</button>';
            h+='<button class="pp-btn'+(curForm==='letter'?' act':'')+'" data-pp-form="letter">Letter</button>';
          }
        } else if(popupCat==='color'){
          var ppColors=[['#cc0000'],['#0055cc'],['#22862a'],['#d4a017'],['#9333ea'],['#ffffff']];
          var curPpCol=ppIsDef?((card.cl._dc&&card.cl._dc[selPlayer])||''):((card.cl._pc&&card.cl._pc[selPlayer])||'');
          for(var ppci=0;ppci<ppColors.length;ppci++){
            var ppc=ppColors[ppci][0];
            var ppOn=curPpCol===ppc;
            h+='<button class="pp-color'+(ppOn?' act':'')+'" data-pp-color="'+ppc+'" style="background:'+ppc+(ppc==='#ffffff'?';border:1px solid #999':'')+'"></button>';
          }
          if(curPpCol){h+='<button class="pp-btn" data-pp-color="">&#x2715;</button>';}
        } else if(popupCat==='shade'){
          var curShade=(card.olShade&&card.olShade[selPlayer])||'';
          var shadeOpts=[['','None'],['left','L'],['right','R'],['full','Full']];
          for(var psi=0;psi<shadeOpts.length;psi++){
            var sv=shadeOpts[psi][0],sn=shadeOpts[psi][1];
            h+='<button class="pp-btn'+(curShade===sv?' act':'')+'" data-pp-shade="'+sv+'">'+sn+'</button>';
          }
        } else if(popupCat==='route'){
          // My routes: routes the coach drew once and saved. Tap to put one on this player
          // (mirrored automatically when the player is on the other side).
          var curSrc=(card.crSrc&&card.crSrc[selPlayer])||'';
          h+='<button class="pp-btn'+(jbSnapOn()?' act':'')+'" data-pp-snap="1" aria-pressed="'+(jbSnapOn()?'true':'false')+'" title="Snap route points to whole yards when you draw or drag on the field">Snap to yards: '+(jbSnapOn()?'On':'Off')+'</button>';
          h+='<div style="flex-basis:100%;height:0"></div><div class="pp-sub">My routes</div>';
          if(customRoutes.length){
            for(var cri=0;cri<customRoutes.length;cri++){
              var crn=customRoutes[cri].name;
              h+='<span class="pp-saved"><button class="pp-btn'+(curSrc===crn?' act':'')+'" data-pp-saved="'+cri+'">'+esc(crn)+'</button><button class="pp-x" data-pp-redit="'+cri+'" title="Edit '+esc(crn)+' in the route editor" aria-label="Edit '+esc(crn)+'">&#x270E;</button></span>';
            }
          } else {
            h+='<span class="pp-hint">Build a route once in the route editor, then put it on any player with one tap.</span>';
          }
          h+='<div style="flex-basis:100%;height:0"></div>';
          h+='<button class="pp-btn act" data-pp-reditor="new">+ New route</button>';
          if(customRoutes.length)h+='<button class="pp-btn" data-pp-reditor="manage">Manage routes</button>';
          var ppRp=card.routePts&&card.routePts[selPlayer];
          if(ppRp&&ppRp.length>=2)h+='<button class="pp-btn" data-pp-reditor="cur">Edit this route in the editor</button>';
        } else if(popupCat==='read'){
          // Option read keys around the defender: triangle (usually the give/keep read), square (pitch key), circle.
          var curRm=(card.readMk&&card.readMk['d_'+selPlayer])||'';
          [['tri','&#9651; Triangle'],['sq','&#9633; Square'],['circ','&#9675; Circle']].forEach(function(o){h+='<button class="pp-btn'+(curRm===o[0]?' act':'')+'" data-pp-read="'+o[0]+'">'+o[1]+'</button>'});
          if(curRm)h+='<button class="pp-btn" data-pp-read="">&#x2715;</button>';
        } else if(popupCat==='scheme'){
          // Blocking schemes: the whole line at once. Tap a saved scheme to put it on the line; the
          // arrows button puts it on mirrored for the other side.
          var curSch=card.schemeSrc||'';
          h+='<div class="pp-sub">My schemes</div>';
          if(customSchemes.length){
            for(var sci=0;sci<customSchemes.length;sci++){
              var scn=customSchemes[sci].name;
              h+='<span class="pp-saved"><button class="pp-btn'+(curSch===scn?' act':'')+'" data-pp-scheme="'+sci+'">'+esc(scn)+'</button><button class="pp-x" data-pp-schflip="'+sci+'" title="Put '+esc(scn)+' on mirrored, for the other side" aria-label="Put '+esc(scn)+' on mirrored">&#x21C4;</button></span>';
            }
          } else {
            h+='<span class="pp-hint">Build a scheme for all five linemen once, then put it on any card with one tap.</span>';
          }
          h+='<div style="flex-basis:100%;height:0"></div>';
          h+='<button class="pp-btn act" data-pp-sbuild="1">'+(SB_OL.some(function(k){return card.asgn[k]==='custom'})?'Edit this line in the builder':'Open scheme builder')+'</button>';
          if(SB_OL.some(function(k){return card.asgn[k]}))h+='<button class="pp-btn" data-pp-sclear="1">Clear the line</button>';
        } else if(popupCat==='block'){
          // Picker intentionally trimmed to Drive only — more will be re-added later.
          // The other block ROUTES/renderers stay defined so existing cards still display them.
          var blockOpts=[['bdrive','Drive'],['bzoneR','Zone Rt'],['bzoneL','Zone Lt'],['bkickR','Kick Rt'],['bkickL','Kick Lt']];
          var curB=card.asgn[selPlayer];
          for(var bki=0;bki<blockOpts.length;bki++){
            var bk=blockOpts[bki][0],bn=blockOpts[bki][1];
            h+='<button class="pp-btn'+(curB===bk?' act':'')+'" data-pp-route="'+bk+'">'+bn+'</button>';
          }
          if(curB){h+='<button class="pp-btn" data-pp-route="">&#x2715;</button>';}
        } else if(popupCat==='line'){
          // Line options for hand-drawn (custom) routes — style / width / end-cap.
          var rs=(card.routeStyle&&card.routeStyle[selPlayer])||{};
          var curLstyle=rs.style||'solid';
          var curLwidth=rs.width||'med';
          var curLend=rs.end||(ppIsOl?'block':'arrow');
          var styleOpts=[['solid','—'],['dashed','--'],['zig','&#8767;']];
          for(var sli=0;sli<styleOpts.length;sli++){
            var sv2=styleOpts[sli][0],sn2=styleOpts[sli][1];
            h+='<button class="pp-btn'+(curLstyle===sv2?' act':'')+'" data-pp-line="style:'+sv2+'" title="Style: '+sv2+'">'+sn2+'</button>';
          }
          h+='<span class="pp-sep" style="display:inline-block;width:1px;height:18px;background:rgba(0,0,0,.15);margin:0 4px"></span>';
          var widthOpts=[['thin','S'],['med','M'],['thick','L']];
          for(var wli=0;wli<widthOpts.length;wli++){
            var wv=widthOpts[wli][0],wn=widthOpts[wli][1];
            h+='<button class="pp-btn'+(curLwidth===wv?' act':'')+'" data-pp-line="width:'+wv+'" title="Width: '+wv+'">'+wn+'</button>';
          }
          h+='<span class="pp-sep" style="display:inline-block;width:1px;height:18px;background:rgba(0,0,0,.15);margin:0 4px"></span>';
          var endOpts=[['arrow','↗'],['block','—|'],['dot','●'],['none','◯']];
          for(var eli=0;eli<endOpts.length;eli++){
            var ev=endOpts[eli][0],en=endOpts[eli][1];
            h+='<button class="pp-btn'+(curLend===ev?' act':'')+'" data-pp-line="end:'+ev+'" title="End: '+ev+'">'+en+'</button>';
          }
          // Line color — swatches + reset to the route's default color
          h+='<div style="flex-basis:100%;height:0"></div>';
          var curLcol=rs.color||'';
          var lineCols=[['#000000'],['#cc0000'],['#0055cc'],['#22862a'],['#d4a017'],['#9333ea']];
          for(var lci=0;lci<lineCols.length;lci++){
            var lc2=lineCols[lci][0];
            h+='<button class="pp-color'+(curLcol===lc2?' act':'')+'" data-pp-line="color:'+lc2+'" style="background:'+lc2+'" title="Line color"></button>';
          }
          if(curLcol){h+='<button class="pp-btn" data-pp-line="color:" title="Default color">&#x2715;</button>';}
          // Per-segment style: one button per route segment, tap to cycle
          // solid → squiggle → dashed → back. Overrides the whole-route style for that leg.
          var rppSeg=card.routePts&&card.routePts[selPlayer];
          if(rppSeg&&rppSeg.length>=3){
            h+='<div style="flex-basis:100%;height:0"></div>';
            var segSt=(card.routeSegStyle&&card.routeSegStyle[selPlayer])||{};
            for(var sgi=0;sgi<rppSeg.length-1;sgi++){
              var sglyph=segSt[sgi]==='zig'?'&#8767;':segSt[sgi]==='dashed'?'--':'&#8212;';
              h+='<button class="pp-btn'+(segSt[sgi]?' act':'')+'" data-pp-seg="'+sgi+'" title="Leg '+(sgi+1)+': tap to cycle solid / squiggle / dashed">'+(sgi+1)+' '+sglyph+'</button>';
            }
          }
        }
        subInner=h; h=_ppHSave;
      }
      // Category tabs — one floating context card AT the object (CHLK pattern), icon + tiny label.
      var ctxIcons={
        label:'<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
        color:'<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="15.5" cy="10" r="1.2"/>',
        shade:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" stroke="none"/>',
        route:'<path d="M5 19L14 10"/><polyline points="9,9 15,9 15,15"/>',
        block:'<line x1="5" y1="19" x2="15" y2="9"/><line x1="11" y1="5" x2="19" y2="13"/>',
        line:'<line x1="5" y1="19" x2="19" y2="5"/>',
        read:'<polygon points="12,3 21,19 3,19"/>',
        scheme:'<line x1="4" y1="17" x2="4" y2="9"/><line x1="2" y1="9" x2="6" y2="9"/><line x1="12" y1="17" x2="12" y2="7"/><line x1="10" y1="7" x2="14" y2="7"/><line x1="20" y1="17" x2="20" y2="9"/><line x1="18" y1="9" x2="22" y2="9"/>'
      };
      var tabsRow='';
      for(var ci=0;ci<cats.length;ci++){
        var cat=cats[ci][0],cn=cats[ci][1];
        tabsRow+='<button class="ctx-tab'+(popupCat===cat?' on':'')+'" data-pp-cat="'+cat+'" title="'+cn+'"><svg viewBox="0 0 24 24">'+(ctxIcons[cat]||ctxIcons.label)+'</svg><span>'+cn+'</span></button>';
      }
      tabsRow+='<button class="ctx-tab ctx-del" data-pp-remove="1" title="Remove this player from the card"><svg viewBox="0 0 24 24"><polyline points="4,7 20,7"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg><span>Remove</span></button>';
      var ppData='id="playerPopup" data-pp-key="p:'+selSide+':'+selPlayer+'" data-pp-x="'+ppP.x+'" data-pp-y="'+ppP.y+'"';
      h+='<div class="player-popup" '+ppData+'><div class="ctx-card" id="ppCard"><span class="ctx-tail" id="ppTail"></span><div class="ctx-grip" id="ppGrip" title="Drag to move"></div><div class="ctx-tabs">'+tabsRow+'</div>'+(popupCat?'<div class="ctx-opts">'+subInner+'</div>':'')+'</div></div>';
    }
  } else if(selLine!==null&&getCurLines(card)[selLine]&&getCurLines(card)[selLine].zone){
    var zln=getCurLines(card)[selLine];
    var zcx=(zln.x1+zln.x2)/2,zcy=Math.min(zln.y1,zln.y2);
    h+='<div class="player-popup" id="playerPopup" data-pp-key="z:'+selLine+'" data-pp-x="'+zcx.toFixed(1)+'" data-pp-y="'+zcy.toFixed(1)+'"><div class="ctx-card" id="ppCard"><span class="ctx-tail" id="ppTail"></span><div class="ctx-grip" id="ppGrip" title="Drag to move"></div><div class="ctx-opts" style="margin-top:0;padding-top:0;border-top:none;flex-wrap:nowrap;align-items:center;gap:5px">';
    for(var zsw=0;zsw<ZONE_COLORS.length;zsw++){h+='<button class="pp-btn pp-zdot'+(zln.color===ZONE_COLORS[zsw]?' act':'')+'" data-zset="'+ZONE_COLORS[zsw]+'" title="Color" style="--zc:'+ZONE_COLORS[zsw]+'"></button>';}
    h+='<button class="pp-btn" id="btnDupZone">Dup</button>';
    h+='<button class="pp-btn" id="btnDelZone">&#x2715;</button>';
    h+='</div></div></div>';
  } else if(selLine!==null&&getCurLines(card)[selLine]&&getCurLines(card)[selLine].pts&&getCurLines(card)[selLine].pts.length>=2){
    // Line context card — motion head treatment (squiggle / dashed / off) + how much of
    // the line it covers. Anchored at the line's midpoint.
    var mln=getCurLines(card)[selLine];
    var mMid=polylinePointAt(mln.pts,polylineLength(mln.pts)/2).pt;
    var ppDataL='id="playerPopup" data-pp-key="l:'+mMid.x.toFixed(0)+','+mMid.y.toFixed(0)+'" data-pp-x="'+mMid.x.toFixed(1)+'" data-pp-y="'+mMid.y.toFixed(1)+'"';
    h+='<div class="player-popup" '+ppDataL+'><div class="ctx-card" id="ppCard"><span class="ctx-tail" id="ppTail"></span><div class="ctx-grip" id="ppGrip" title="Drag to move"></div><div class="ctx-opts" style="margin-top:0;padding-top:0;border-top:none">';
    var mCur=mln.motion||'';
    var mOpts=[['','Solid'],['zig','Squiggle'],['dash','Dashed']];
    for(var moi=0;moi<mOpts.length;moi++){
      h+='<button class="pp-btn'+(mCur===mOpts[moi][0]?' act':'')+'" data-lnmotion="'+mOpts[moi][0]+'">'+mOpts[moi][1]+'</button>';
    }
    if(mCur){
      h+='<span class="pp-sep" style="display:inline-block;width:1px;height:18px;background:rgba(0,0,0,.15);margin:0 4px"></span>';
      var mfCur=(mln.mfrac==null)?1:mln.mfrac;
      var mfOpts=[[0.33,'&#8531;'],[0.5,'&#189;'],[0.66,'&#8532;'],[1,'All']];
      for(var mfi=0;mfi<mfOpts.length;mfi++){
        h+='<button class="pp-btn'+(Math.abs(mfCur-mfOpts[mfi][0])<0.01?' act':'')+'" data-lnfrac="'+mfOpts[mfi][0]+'" title="Squiggle/dash portion">'+mfOpts[mfi][1]+'</button>';
      }
    }
    h+='</div></div></div>';
  } else if(selTextBox!==null){
    // Text-box context card — size / color / duplicate / delete at the text box
    var tbs4=getCurTB(card);
    var tb4=tbs4[selTextBox];
    if(tb4){
      var ppDataT='id="playerPopup" data-pp-key="t:'+selTextBox+'" data-pp-x="'+tb4.x+'" data-pp-y="'+tb4.y+'"';
      h+='<div class="player-popup" '+ppDataT+'><div class="ctx-card" id="ppCard"><span class="ctx-tail" id="ppTail"></span><div class="ctx-grip" id="ppGrip" title="Drag to move"></div><div class="ctx-opts" style="margin-top:0;padding-top:0;border-top:none">';
      h+='<select class="sp-input" id="tbSizeSel" style="width:auto;padding:5px 6px">';
      var tbSizes=[8,10,12,14,16,20];
      for(var tsz=0;tsz<tbSizes.length;tsz++){h+='<option value="'+tbSizes[tsz]+'"'+(tb4.size===tbSizes[tsz]?' selected':'')+'>'+tbSizes[tsz]+'px</option>';}
      h+='</select>';
      h+='<select class="sp-input" id="tbColorSel" style="width:auto;padding:5px 6px">';
      var tbColors=[['#222','Black'],['#cc0000','Red'],['#0055cc','Blue'],['#22862a','Green'],['#9333ea','Purple'],['#1A3C2B','Forest'],['#888','Gray']];
      for(var tcl=0;tcl<tbColors.length;tcl++){h+='<option value="'+tbColors[tcl][0]+'"'+(tb4.color===tbColors[tcl][0]?' selected':'')+'>'+tbColors[tcl][1]+'</option>';}
      h+='</select>';
      h+='<button class="pp-btn" id="btnDupTB">Dup</button>';
      h+='<button class="pp-btn" id="btnDelTB">&#x2715;</button>';
      h+='</div></div></div>';
    }
  }
  h+='</div>';

  // Play Designer: close the field-col wrapper
  if(appMode==='playdesign'){
    h+='</div>'; // close field-col
  }
  h+='</div>'; // eb
  h+='</div>'; // canvas-region

  // ---- Library panel (right) + edge toggle ----
  h+=buildLibPanelHtml();
  h+='<button class="panel-tab pt-right" id="togLib" title="'+(libCollapsed?'Show':'Hide')+' the Library: your files and cards" aria-label="'+(libCollapsed?'Show':'Hide')+' Library" aria-expanded="'+(!libCollapsed)+'"><span class="pt-ar">'+(libCollapsed?'&#9666;':'&#9656;')+'</span><span class="pt-lbl">Library</span></button>';
  h+='</div>'; // v2-body

  // ---- Bottom play tabs (primary card navigation) ----
  h+='<div class="play-tabs" id="playTabs">';
  h+='<button class="pt-add" id="btnA" title="New card in this file" aria-label="New card">+ Card</button>';
  for(var pti=0;pti<cards.length;pti++){
    var ptc=cards[pti];
    if(activeTagFilter&&(!ptc.tags||ptc.tags.indexOf(activeTagFilter)<0))continue;
    var ptOn=pti===activeIdx;
    var ptSel=cardSelectMode&&cardSel.indexOf(pti)>=0;
    h+='<button class="pt-tab'+((ptOn&&!cardSelectMode)||ptSel?' on':'')+'" data-ci="'+pti+'"'+(cardSelectMode?'':' draggable="true"')+'>';
    h+='<span class="pt-name">#'+(pti+1)+' '+(esc(ptc.play)||'Unnamed')+'</span>';
    if(ptOn&&!cardSelectMode)h+='<span class="pt-x" data-cdel="'+pti+'" title="Delete card">&#x2715;</span>';
    h+='</button>';
  }
  h+='</div>';

  h+='</div>'; // app-shell

  // Replacing #app rebuilds every panel, which would snap each one back to its start. Remember where
  // the bottom play tabs, the right library list and the left setup panel were scrolled to, and put
  // them back, so dragging a play to reorder it (or any other tap) leaves the bar where it was.
  var keepScroll=[];
  for(var ksi=0;ksi<SCROLL_KEEP.length;ksi++){
    var ksEl=document.querySelector(SCROLL_KEEP[ksi]);
    keepScroll.push(ksEl?[ksEl.scrollLeft,ksEl.scrollTop]:null);
  }
  document.getElementById('app').innerHTML=h;
  for(var ksj=0;ksj<SCROLL_KEEP.length;ksj++){
    if(!keepScroll[ksj])continue;
    var ksNew=document.querySelector(SCROLL_KEEP[ksj]);
    if(ksNew){ksNew.scrollLeft=keepScroll[ksj][0];ksNew.scrollTop=keepScroll[ksj][1]}
  }
  bind();
  autoSave();
  }catch(err){
    // If render blows up on bad data, fall back to a recoverable screen instead of a blank app.
    // The console error gives us the line to investigate, and the user gets a "Reset & Reload"
    // escape hatch so corrupt local/cloud data doesn't permanently brick the page.
    console.error('Render crashed:',err);
    var app=document.getElementById('app');
    if(app){
      app.innerHTML='<div style="max-width:560px;margin:80px auto;padding:32px;background:#fff;border:2px solid #2d2d2d;font-family:\'Patrick Hand\',sans-serif;color:#2d2d2d">'+
        '<h2 style="font-family:\'Kalam\',cursive;font-size:28px;margin:0 0 12px">Something Tripped Us Up</h2>'+
        '<p style="font-size:16px;line-height:1.55;margin:0 0 8px">The editor hit an error trying to load your data. It\'s usually one bad card in the deck. Reload the page first; if that doesn\'t help, hit the Reset button below to clear your local cache (your cloud-saved cards are safe).</p>'+
        '<details style="font-size:13px;color:#666;margin:12px 0"><summary style="cursor:pointer">Error details</summary><pre style="margin:8px 0 0;white-space:pre-wrap;font-family:\'JetBrains Mono\',monospace;font-size:11px">'+(err&&(err.stack||err.message||String(err)))+'</pre></details>'+
        '<div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">'+
          '<button onclick="location.reload()" style="padding:10px 18px;background:#ef4444;color:#fff;border:2px solid #2d2d2d;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer">Reload Page</button>'+
          '<button onclick="if(confirm(\'Clear local cache and reload? Your cloud-saved cards are unaffected.\'))(function(){try{localStorage.clear()}catch(_){}location.reload()})()" style="padding:10px 18px;background:#fff;color:#2d2d2d;border:2px solid #2d2d2d;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer">Reset Local Data &amp; Reload</button>'+
        '</div>'+
      '</div>';
    }
  }
}

function bind(){
  var card=cards[activeIdx];

  // Sidebar
  var cis=document.querySelectorAll('[data-ci]');
  for(var i=0;i<cis.length;i++){
    cis[i].addEventListener('click',(function(idx){return function(){
      if(cardSelectMode){
        var sp=cardSel.indexOf(idx);
        if(sp>=0)cardSel.splice(sp,1);else cardSel.push(idx);
        render();return;
      }
      activeIdx=idx;selPlayer=null;var l=document.querySelector('.layout');if(l)l.classList.remove('show-sidebar');render()
    }})(parseInt(cis[i].getAttribute('data-ci'))));
  }
  var ciDels=document.querySelectorAll('[data-cdel]');
  for(var di=0;di<ciDels.length;di++){
    ciDels[di].addEventListener('click',(function(idx){return function(e){
      e.stopPropagation();
      if(confirm('Delete card #'+(idx+1)+'?')){
        pushUndo();cards.splice(idx,1);
        if(!cards.length)cards=[appMode==='playdesign'?mkPlayCard():mkCard()];
        activeIdx=Math.min(activeIdx,cards.length-1);selPlayer=null;render();
      }
    }})(parseInt(ciDels[di].getAttribute('data-cdel'))));
  }

  // Card drag-to-reorder
  var cardDragIdx=null;
  for(var cdi=0;cdi<cis.length;cdi++){
    (function(el,idx){
      el.addEventListener('dragstart',function(e){cardDragIdx=idx;el.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',idx)});
      el.addEventListener('dragend',function(){el.classList.remove('dragging');cardDragIdx=null;var all=document.querySelectorAll('[data-ci].drag-over');for(var r=0;r<all.length;r++)all[r].classList.remove('drag-over')});
      el.addEventListener('dragover',function(e){e.preventDefault();e.dataTransfer.dropEffect='move';var all=document.querySelectorAll('[data-ci].drag-over');for(var r=0;r<all.length;r++)all[r].classList.remove('drag-over');if(idx!==cardDragIdx)el.classList.add('drag-over')});
      el.addEventListener('dragleave',function(){el.classList.remove('drag-over')});
      el.addEventListener('drop',function(e){e.preventDefault();el.classList.remove('drag-over');if(cardDragIdx===null||cardDragIdx===idx)return;var moved=cards.splice(cardDragIdx,1)[0];cards.splice(idx,0,moved);if(activeIdx===cardDragIdx)activeIdx=idx;else if(cardDragIdx<activeIdx&&idx>=activeIdx)activeIdx--;else if(cardDragIdx>activeIdx&&idx<=activeIdx)activeIdx++;cardDragIdx=null;render()});
    })(cis[cdi],parseInt(cis[cdi].getAttribute('data-ci')));
  }

  // ===== v2 chrome bindings =====
  // Eraser tool (the old iPad rail's eraser is gone; the dock never had one)
  var tbErase=document.getElementById('tbErase');
  if(tbErase)tbErase.addEventListener('click',function(){
    if(eraserMode){eraserMode=false;drawMode=false}
    else{eraserMode=true;drawMode=true;textMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
    selPlayer=null;selTextBox=null;render();
  });
  // Setup panel pills — replicate the old select handlers exactly
  document.querySelectorAll('[data-spzone]').forEach(function(b){
    b.addEventListener('click',function(){
      card.fieldZone=this.getAttribute('data-spzone');
      render();
    });
  });
  document.querySelectorAll('[data-sposhape]').forEach(function(b){
    b.addEventListener('click',function(){
      var v=this.getAttribute('data-sposhape');if((card.oShape||'oval')===v)return;
      pushUndo();if(v==='circle')card.oShape='circle';else delete card.oShape;
      try{localStorage.setItem('jbOShape',v)}catch(_){}
      render();
    });
  });
  document.querySelectorAll('[data-spostyle]').forEach(function(b){
    b.addEventListener('click',function(){
      card.oStyle=this.getAttribute('data-spostyle');
      render();
    });
  });
  var spFieldGrid=document.getElementById('spFieldGrid');
  if(spFieldGrid)spFieldGrid.addEventListener('click',function(){pushUndo();card.fieldGrid=!card.fieldGrid;render()});
  var spRedLine=document.getElementById('spRedLine');
  if(spRedLine)spRedLine.addEventListener('click',function(){
    card.redLine=!card.redLine;
    render();
  });
  document.querySelectorAll('[data-spft]').forEach(function(b){
    b.addEventListener('click',function(){
      var oldHo=getHashOffset(card);
      card.fieldType=this.getAttribute('data-spft');
      var newHo=getHashOffset(card);var delta=newHo-oldHo;
      if(delta!==0){
        var stores=[card.opos,card.dpos,card.pdOpos,card.pdDpos];
        for(var si=0;si<stores.length;si++){var st=stores[si];if(!st)continue;
          var ks=Object.keys(st);for(var ki=0;ki<ks.length;ki++){st[ks[ki]].x+=delta;
            if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;}}
        if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
      }
      render();
    });
  });
  document.querySelectorAll('[data-sphash]').forEach(function(b){
    b.addEventListener('click',function(){
      var oldHo=getHashOffset(card);
      card.hash=this.getAttribute('data-sphash');
      var newHo=getHashOffset(card);var delta=newHo-oldHo;
      if(delta!==0){
        var stores=[card.opos,card.dpos];
        for(var si=0;si<stores.length;si++){var st=stores[si];if(!st)continue;
          var ks=Object.keys(st);for(var ki=0;ki<ks.length;ki++){st[ks[ki]].x+=delta;
            if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;}}
        if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
      }
      render();
    });
  });
  document.querySelectorAll('[data-spfk]').forEach(function(b){
    b.addEventListener('click',function(){
      card._offPreset=null;
      card.fk=this.getAttribute('data-spfk');
      card.asgn={};card.routePts={};card.routeCurves={};
      // Clear custom-dragged positions for BOTH views — the flipped (defense-view) store
      // must reset too, or stale drags from the old formation stick in that perspective.
      if(appMode==='playdesign'){card.pdOpos={};card.pdOposOff={}}else{card.opos=null;card.oposOff=null}
      selPlayer=null;render();
    });
  });
  document.querySelectorAll('[data-spcon]').forEach(function(b){b.addEventListener('click',function(){jbApplyConcept(card,customConcepts[+this.getAttribute('data-spcon')])})});
  document.querySelectorAll('[data-delcon]').forEach(function(b){b.addEventListener('click',function(){var i=+this.getAttribute('data-delcon'),c=customConcepts[i];if(c&&confirm('Delete the concept "'+c.name+'"?')){customConcepts.splice(i,1);savePresets();render()}})});
  document.querySelectorAll('[data-spcov]').forEach(function(b){b.addEventListener('click',function(){var k=this.getAttribute('data-spcov');if(k==='clear'){pushUndo();jbClearCoverage(card);card.covName='';render()}else jbApplyCoverage(card,customCoverages[+k])})});
  document.querySelectorAll('[data-delcov]').forEach(function(b){b.addEventListener('click',function(){var i=+this.getAttribute('data-delcov'),c=customCoverages[i];if(c&&confirm('Delete the coverage "'+c.name+'"?')){customCoverages.splice(i,1);savePresets();render()}})});
  var saveNamed=function(inputId,btnId,list,make,what,empty){var b=document.getElementById(btnId),inp=document.getElementById(inputId);if(!b||!inp)return;
    var go=function(){var nm=inp.value.trim();if(!nm){inp.focus();showToast('Give the '+what+' a name first');return}var o=make(card,nm);if(!o){showToast(empty);return}
      var ex=-1;list.forEach(function(x,i){if(x.name.toLowerCase()===nm.toLowerCase())ex=i});if(ex>=0){if(!confirm('Replace your '+what+' "'+list[ex].name+'"?'))return;list[ex]=o}else list.push(o);
      savePresets();try{jbTrack(what+'_saved',{})}catch(_){}render();showToast('Saved '+what+' "'+nm+'"')};
    b.addEventListener('click',go);inp.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'){e.preventDefault();go()}})};
  saveNamed('conName','btnSaveCon',customConcepts,jbConceptFromCard,'concept','Put routes or blocks on the players first, then save.');
  saveNamed('covName','btnSaveCov',customCoverages,jbCoverageFromCard,'coverage','Draw zones or drop lines from the defenders first, then save.');
  document.querySelectorAll('[data-spdfk]').forEach(function(b){
    b.addEventListener('click',function(){
      card._defPreset=null;
      card.dfk=this.getAttribute('data-spdfk');
      if(appMode==='playdesign'){card.pdDpos={};card.pdDposOff={}}else{card.dpos=null;card.dposOff=null}
      render();
    });
  });
  // Panel edge toggles
  var togSetup=document.getElementById('togSetup');
  if(togSetup)togSetup.addEventListener('click',function(){
    spCollapsed=!spCollapsed;
    try{localStorage.setItem('v2spCollapsed',spCollapsed?'1':'0')}catch(_){}
    render();
  });
  var togLib=document.getElementById('togLib');
  if(togLib)togLib.addEventListener('click',function(){
    libCollapsed=!libCollapsed;
    try{localStorage.setItem('v2libCollapsed',libCollapsed?'1':'0')}catch(_){}
    render();
  });
  // Top-bar play title: tap to rename in place
  var v2t=document.getElementById('v2Title');
  if(v2t)v2t.addEventListener('click',function(){
    var wrap=this.parentElement;
    var inp=document.createElement('input');
    inp.className='v2-title-input';inp.type='text';inp.value=card.play||'';
    wrap.innerHTML='';wrap.appendChild(inp);inp.focus();inp.select();
    var done=false;
    function fin(){if(done)return;done=true;card.play=inp.value;render();}
    inp.addEventListener('keydown',function(e){
      e.stopPropagation();
      if(e.key==='Enter'){e.preventDefault();fin();}
      else if(e.key==='Escape'){e.preventDefault();done=true;render();}
    });
    inp.addEventListener('blur',fin);
  });
  // Library panel
  var lsI=document.getElementById('libSearchI');
  if(lsI){
    lsI.addEventListener('input',function(){libSearch=lsI.value;updateLibSearch()});
    lsI.addEventListener('keydown',function(e){
      if(e.key==='Escape'){e.preventDefault();libSearch='';lsI.value='';updateLibSearch();lsI.blur()}
      else if(e.key==='Enter'){var f=document.querySelector('#libResults .lib-sr, #libResults [data-sr]');if(f){e.preventDefault();f.click()}}
    });
  }
  var lsX=document.getElementById('libSearchX');
  if(lsX)lsX.addEventListener('click',function(){libSearch='';var i=document.getElementById('libSearchI');if(i){i.value='';i.focus()}updateLibSearch()});
  bindLibSearchResults();
  var libSort=document.getElementById('libSort');
  if(libSort)libSort.addEventListener('click',function(){
    filesSort=filesSort==='az'?'recent':'az';
    try{localStorage.setItem('filesSort',filesSort)}catch(_){}
    render();
  });
  var libNewFile=document.getElementById('libNewFile');
  if(libNewFile)libNewFile.addEventListener('click',function(){
    jbAsk({title:'New file',label:'File name',placeholder:'West Ridge Week 3, or Red Zone Install',hint:'A file holds a set of cards, like one opponent or one install.',ok:'Create file'}).then(function(nm){
    if(nm&&nm.trim()){
      syncActiveFile();exitSelectMode();
      addGame(nm.trim());
      games[activeGameIdx].updatedAt=Date.now();
    }
    });
  });
  document.querySelectorAll('[data-fopen2]').forEach(function(b){
    b.addEventListener('click',function(e){
      var idx=parseInt(this.getAttribute('data-fopen2'));
      // The first click of a double-click has already opened the file and redrawn this list; the
      // second lands on the new row with a click count of 2.
      if(e.detail>=2){jbFileBrowse(window._jbFileClick&&Date.now()-window._jbFileClick.t<700?window._jbFileClick.i:idx);return}
      window._jbFileClick={i:idx,t:Date.now()};
      if(idx===activeGameIdx)return;
      syncActiveFile();exitSelectMode();
      switchGame(idx);
    });
  });
  document.querySelectorAll('[data-fbrowse]').forEach(function(b){b.addEventListener('click',function(){jbFileBrowse(parseInt(this.getAttribute('data-fbrowse')))})});
  document.querySelectorAll('[data-jblib]').forEach(function(b){b.addEventListener('click',function(){jbLibBrowse(this.getAttribute('data-jblib'))})});
  document.querySelectorAll('[data-jbltog]').forEach(function(b){b.addEventListener('click',function(){try{localStorage.setItem('jbLibOpen',jbLibOpen()?'0':'1')}catch(_){}render()})});
  var libFileSel=document.getElementById('libFileSel');
  if(libFileSel)libFileSel.addEventListener('click',function(){fileSelMode=!fileSelMode;fileSel=[];render()});
  document.querySelectorAll('[data-fsel]').forEach(function(b){b.addEventListener('click',function(){
    var idx=parseInt(this.getAttribute('data-fsel')),at=fileSel.indexOf(idx);if(at>=0)fileSel.splice(at,1);else fileSel.push(idx);render()})});
  var fsGroup=document.getElementById('fsGroup');
  if(fsGroup)fsGroup.addEventListener('click',function(){
    if(!fileSel.length)return;var have=jbFolderNames();
    jbAsk({title:'Move '+fileSel.length+' file'+(fileSel.length!==1?'s':'')+' to a folder',label:'Folder name',placeholder:'2026 Scout Cards',
      hint:have.length?'Type a new name, or one of your folders to add to it: '+have.join(', ')+'.':'A folder groups files, like one season of scout cards.',ok:'Move'}).then(function(nm){
      if(!nm||!nm.trim())return;nm=nm.trim().slice(0,60);
      var same=have.filter(function(x){return x.toLowerCase()===nm.toLowerCase()})[0];if(same)nm=same;
      fileSel.forEach(function(i){if(games[i])games[i].folder=nm});
      delete folderShut[nm];jbFolderShutSave();fileSelMode=false;fileSel=[];autoSave();render();
    });
  });
  var fsUngroup=document.getElementById('fsUngroup');
  if(fsUngroup)fsUngroup.addEventListener('click',function(){
    fileSel.forEach(function(i){if(games[i])delete games[i].folder});fileSelMode=false;fileSel=[];autoSave();render()});
  document.querySelectorAll('[data-ftog]').forEach(function(b){b.addEventListener('click',function(){
    var fn=this.getAttribute('data-ftog');if(folderShut[fn])delete folderShut[fn];else folderShut[fn]=1;jbFolderShutSave();render()})});
  document.querySelectorAll('[data-fren2]').forEach(function(b){b.addEventListener('click',function(){
    var old=this.getAttribute('data-fren2');
    jbAsk({title:'Rename folder',label:'Folder name',value:old,ok:'Rename'}).then(function(nv){
      if(!nv||!nv.trim()||nv.trim()===old)return;nv=nv.trim().slice(0,60);
      games.forEach(function(g){if(g&&g.folder===old)g.folder=nv});
      if(folderShut[old]){delete folderShut[old];folderShut[nv]=1;jbFolderShutSave()}
      autoSave();render();
    })})});
  var libRen=document.getElementById('libRen');
  if(libRen)libRen.addEventListener('click',function(){
    jbAsk({title:'Rename file',label:'File name',value:gameTitle,ok:'Rename'}).then(function(nv){
    if(nv&&nv.trim()){
      gameTitle=nv.trim();
      games[activeGameIdx].name=gameTitle;
      games[activeGameIdx].updatedAt=Date.now();
      autoSave();render();
    }
    });
  });
  var libDelFile=document.getElementById('libDelFile');
  if(libDelFile)libDelFile.addEventListener('click',function(){
    if(games.length<=1){alert('This is your only file.');return;}
    if(confirm('Delete "'+gameTitle+'" and all its cards?')){
      syncActiveFile();exitSelectMode();
      deleteGame(activeGameIdx);
    }
  });
  // Coach-view cluster (distinct ids — the setup panel's View pills own btnViewDef/btnViewOff)
  var cvExit=document.getElementById('cvExit');
  if(cvExit)cvExit.addEventListener('click',function(){
    coachView=false;
    selPlayer=null;selTextBox=null;selLine=null;selLabel=null;popupCat=null;
    render();
  });
  var cvDef=document.getElementById('cvDef');
  if(cvDef)cvDef.addEventListener('click',function(){viewPerspective='def';selPlayer=null;popupCat=null;render();});
  var cvOff=document.getElementById('cvOff');
  if(cvOff)cvOff.addEventListener('click',function(){viewPerspective='off';selPlayer=null;popupCat=null;render();});

  // SVG interactions
  var svg=document.getElementById('fSvg');
  if(svg){
    svg.addEventListener('pointerdown',function(e){
      hideRadialTools();
      // Release iPad's implicit pointer capture on the touch target — otherwise after render()
      // destroys the target element, subsequent pointermove events go nowhere and drag is broken
      try{if(e.target&&e.target.releasePointerCapture&&e.pointerId!==undefined)e.target.releasePointerCapture(e.pointerId)}catch(_){}
      try{if(svg.hasPointerCapture&&e.pointerId!==undefined&&svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId)}catch(_){}
      _svgCapPid=null;
      // RECOVERY (iPad "touch stops working after a few edits"): a fresh primary press means any
      // leftover drag / marquee / draw state is stale — a previous gesture ended without cleaning up
      // (an interrupted render mid-drag, a lost pointerup, palm rejection, etc.). Left set, a stuck
      // `marquee` makes every later move a no-op selection and a stuck `dragInfo` swallows the next
      // gesture — which reads as "the canvas froze." Clear it here so this press starts clean and the
      // canvas self-heals; the branches below re-establish whatever this gesture actually needs.
      if(e.isPrimary!==false&&(dragInfo||marquee||currentLine)){
        dragInfo=null;marquee=null;currentLine=null;
        var _mpp=document.getElementById('marqueePreview');if(_mpp)_mpp.remove();
        var _rbp=document.getElementById('routeBuildPreview');if(_rbp)_rbp.remove();
      }
      // If an inline editor is open, close it on any click on the field
      var activeEditor=document.querySelector('.inline-edit-multi')||document.querySelector('.inline-edit');
      if(activeEditor){activeEditor.blur();e.preventDefault();return}
      // Read numbers: tap empty field for the next numbered read circle; tap one to select or drag it.
      if(readMode&&!textMode&&!drawMode&&!eraserMode&&!shapeMode&&!lineMode&&!selectMode){
        var rtg=e.target,rtb=rtg.getAttribute&&rtg.getAttribute('data-tb');
        if(rtb===null||rtb===undefined){
          var rpt=svgPoint(svg,e),rtbs=getCurTB(card),rn=0;
          rtbs.forEach(function(t){if(t.badge){var v=parseInt(t.text,10);if(v>rn)rn=v}});
          pushUndo();rtbs.push({id:tbNid++,x:rpt.x,y:rpt.y,text:String(rn+1),color:'#cc0000',size:9,badge:'circle'});
          selTextBox=null;selPlayer=null;render();bindDrag();e.preventDefault();return;
        }
      }
      // Text mode: click to create text box
      if(textMode||(readMode&&!drawMode&&!eraserMode&&!shapeMode&&!lineMode&&!selectMode)){
        var pt=svgPoint(svg,e);
        // Check if clicking existing text box
        var tgt=e.target;
        var tbAttr=tgt.getAttribute&&tgt.getAttribute('data-tb');
        if(tbAttr!==null&&tbAttr!==undefined){
          var clickedTBIdx=parseInt(tbAttr);
          var wasAlreadySel2=(selTextBox===clickedTBIdx);
          selTextBox=clickedTBIdx;selPlayer=null;
          var pt2=svgPoint(svg,e);
          var tb=getCurTB(card)[selTextBox];
          dragInfo={isTextBox:true,idx:selTextBox,offX:pt2.x-tb.x,offY:pt2.y-tb.y,moved:false,editOnRelease:wasAlreadySel2};
          // Don't render() here — destroying the SVG mid-touch breaks drag on iPad. pointerup renders at end.
          e.preventDefault();return;
        }
        // A text box is selected and the click is on empty field: just deselect it. The next click adds a new one.
        if(textMode&&selTextBox!==null&&!(tgt.closest&&tgt.closest('[data-tbdup],[data-tbrs],[data-dp]'))){selTextBox=null;render();bindDrag();e.preventDefault();return}
        // Create text box at click point and immediately inline edit
        var curTBs2=getCurTB(card);
        curTBs2.push({id:tbNid++,x:pt.x,y:pt.y,text:'Text',color:'#222',size:12});
        var newIdx=curTBs2.length-1;
        selTextBox=newIdx;selPlayer=null;
        render();bindDrag();
        // Defer inline edit so the element renders first
        setTimeout(function(){
          startInlineEditMulti(String(newIdx),'' ,function(nv){
            var curTBs3=getCurTB(card);
            if(!nv||nv===''){curTBs3.splice(newIdx,1);selTextBox=null}
            else{curTBs3[newIdx].text=nv}
            render();bindDrag();
          });
        },50);
        e.preventDefault();return;
      }
      // Straight line mode: click to place waypoints
      if(lineMode){
        var pt=svgPoint(svg,e);
        if(!currentStraightLine){
          currentStraightLine={pts:[{x:pt.x,y:pt.y}],color:drawColor,width:drawWidth,style:drawStyle};
        } else {
          currentStraightLine.pts.push({x:pt.x,y:pt.y});
        }
        // Live preview
        var el=document.getElementById('straightLinePreview');
        if(!el){
          el=document.createElementNS('http://www.w3.org/2000/svg','path');
          el.id='straightLinePreview';
          el.setAttribute('fill','none');
          el.setAttribute('stroke-linecap','round');
          el.setAttribute('stroke-linejoin','round');
          svg.appendChild(el);
        }
        var slPts=currentStraightLine.pts;
        var d='M '+slPts[0].x.toFixed(1)+' '+slPts[0].y.toFixed(1);
        for(var si=1;si<slPts.length;si++){d+=' L '+slPts[si].x.toFixed(1)+' '+slPts[si].y.toFixed(1)}
        el.setAttribute('d',d);
        el.setAttribute('stroke',currentStraightLine.color);
        el.setAttribute('stroke-width',currentStraightLine.width);
        if(currentStraightLine.style==='dashed')el.setAttribute('stroke-dasharray','8,5');
        else el.removeAttribute('stroke-dasharray');
        // Draw point markers
        svg.querySelectorAll('.sl-marker').forEach(function(m){m.remove()});
        for(var mi=0;mi<slPts.length;mi++){
          var mk=document.createElementNS('http://www.w3.org/2000/svg','circle');
          mk.setAttribute('cx',slPts[mi].x.toFixed(1));mk.setAttribute('cy',slPts[mi].y.toFixed(1));
          mk.setAttribute('r','4');mk.setAttribute('fill',currentStraightLine.color);mk.setAttribute('stroke','#fff');mk.setAttribute('stroke-width','1.5');
          mk.classList.add('sl-marker');
          svg.appendChild(mk);
        }
        e.preventDefault();return;
      }
      // Shape / zone resize handle
      var shphAttr=e.target.getAttribute&&e.target.getAttribute('data-shph');
      if(shphAttr){
        var shParts=shphAttr.split('_'),shLn=getCurLines(card)[parseInt(shParts[0])];
        if(shLn&&shLn.shape){
          var corner=parseInt(shParts[1]);
          var sx1=Math.min(shLn.x1,shLn.x2),sx2=Math.max(shLn.x1,shLn.x2),sy1=Math.min(shLn.y1,shLn.y2),sy2=Math.max(shLn.y1,shLn.y2);
          var opp=[[sx2,sy2],[sx1,sy2],[sx1,sy1],[sx2,sy1]][corner];
          pushUndo();
          dragInfo={isShapeHandle:true,lineIdx:parseInt(shParts[0]),fx:opp[0],fy:opp[1],moved:false};
          try{if(e.pointerId!==undefined&&svg.setPointerCapture){svg.setPointerCapture(e.pointerId);_svgCapPid=e.pointerId;}}catch(_){}
          e.preventDefault();bindDrag();return;
        }
      }
      // Shape mode: click-drag to draw circle or rectangle
      if(shapeMode){
        var pt=svgPoint(svg,e);
        currentShape={type:shapeMode,x1:pt.x,y1:pt.y,x2:pt.x,y2:pt.y,color:isZoneMode(shapeMode)?zoneColor:drawColor,width:drawWidth};
        e.preventDefault();return;
      }
      // Line midpoint click to add waypoint
      var lnmidAttr=e.target.getAttribute&&e.target.getAttribute('data-lnmid');
      if(lnmidAttr){
        var midParts=lnmidAttr.split('_');
        var midLineIdx=parseInt(midParts[0]),midSegIdx=parseInt(midParts[1]);
        var midLn=getCurLines(card)[midLineIdx];
        if(midLn&&midLn.pts&&midSegIdx<midLn.pts.length-1){
          var ma=midLn.pts[midSegIdx],mb=midLn.pts[midSegIdx+1];
          pushUndo();
          midLn.pts.splice(midSegIdx+1,0,{x:(ma.x+mb.x)/2,y:(ma.y+mb.y)/2});
          render();bindDrag();
        }
        e.preventDefault();return;
      }
      // Line waypoint drag handle
      var lnptAttr=e.target.getAttribute&&e.target.getAttribute('data-lnpt');
      if(lnptAttr){
        var lnParts=lnptAttr.split('_');
        var lnIdx=parseInt(lnParts[0]);
        var ptIdx=parseInt(lnParts[1]);
        var pt=svgPoint(svg,e);
        var lnPts=getCurLines(card)[lnIdx].pts;
        if(lnPts&&lnPts[ptIdx]){
          dragInfo={isLinePt:true,lineIdx:lnIdx,ptIdx:ptIdx,offX:pt.x-lnPts[ptIdx].x,offY:pt.y-lnPts[ptIdx].y,moved:false};
          e.preventDefault();bindDrag();return;
        }
      }
      // Click line/shape to select or drag-move it
      var lineSelAttr=e.target.getAttribute&&e.target.getAttribute('data-linesel');
      // Tapping the visible stroke itself (not just its wider hit area) also selects the line.
      if((lineSelAttr===null||lineSelAttr===undefined)&&e.target.getAttribute&&!eraserMode)lineSelAttr=e.target.getAttribute('data-line');
      if(lineSelAttr!==null&&lineSelAttr!==undefined&&!drawMode&&!eraserMode&&!shapeMode&&!selectMode){
        var clickedIdx=parseInt(lineSelAttr);
        var pt=svgPoint(svg,e);
        if(selLine===clickedIdx){
          // Already selected — start drag to move
          pushUndo();
          dragInfo={isLineDrag:true,lineIdx:clickedIdx,startX:pt.x,startY:pt.y,moved:false};
          e.preventDefault();bindDrag();return;
        }
        selLine=clickedIdx;selPlayer=null;selTextBox=null;
        render();e.preventDefault();return;
      }
      // Box-select mode — start marquee on empty area, or toggle / group-drag on tapping any item
      // (player, drawn line/shape, or text box).
      if(selectMode){
        var msKey=null;
        var msTarget=findPlayerEl(e.target);
        if(msTarget){var msDp=msTarget.getAttribute('data-dp');if(msDp&&msDp.indexOf('rsz_')!==0&&msDp.indexOf('t_')!==0)msKey=msDp;}
        if(msKey===null&&e.target&&e.target.getAttribute){
          var lAttr=e.target.getAttribute('data-linesel');if(lAttr===null)lAttr=e.target.getAttribute('data-line');
          if(lAttr!==null&&lAttr!==undefined)msKey='L_'+lAttr;
        }
        if(msKey===null&&e.target&&e.target.getAttribute){
          var bAttr=e.target.getAttribute('data-tb');if(bAttr!==null&&bAttr!==undefined)msKey='B_'+bAttr;
        }
        if(msKey!==null){
          var inMs=multiSel.indexOf(msKey)>=0;
          // Already selected → set up a group drag (a tap with no move toggles it out on pointerup).
          if(inMs&&multiSel.length>1){
            var pt=svgPoint(svg,e);
            pushUndo();
            dragInfo={isGroup:true,lastX:pt.x,lastY:pt.y,moved:false,tapToggleDp:msKey};
            e.preventDefault();
            return;
          }
          // Not selected yet — toggle immediately so the selection visibly grows.
          pushUndo();
          if(inMs)multiSel.splice(multiSel.indexOf(msKey),1);else multiSel.push(msKey);
          render();e.preventDefault();return;
        }
        // Empty area — start marquee
        var mPt=svgPoint(svg,e);
        marquee={x1:mPt.x,y1:mPt.y,x2:mPt.x,y2:mPt.y};
        try{if(e.pointerId!==undefined&&svg.setPointerCapture){svg.setPointerCapture(e.pointerId);_svgCapPid=e.pointerId;}}catch(_){}
        e.preventDefault();return;
      }
      // Drawing/eraser mode
      if(drawMode||eraserMode){
        if(drawMode&&!eraserMode){
          selLine=null;
          var pt=svgPoint(svg,e);
          currentLine={pts:[{x:pt.x,y:pt.y}],color:drawColor,width:drawWidth,style:drawStyle,dashed:drawDashed};
          try{if(e.pointerId!==undefined&&svg.setPointerCapture){svg.setPointerCapture(e.pointerId);_svgCapPid=e.pointerId;}}catch(_){}
          e.preventDefault();
          return;
        } else if(eraserMode){
          var tgt=e.target;
          var li=tgt.getAttribute&&tgt.getAttribute('data-line');
          if(li!==null&&li!==undefined){
            var idx=parseInt(li);
            var cc=cards[activeIdx];
            if(cc.lines&&cc.lines[idx]!==undefined){
              pushUndo();
              cc.lines.splice(idx,1);
              selLine=null;
              render();
            }
          }
          e.preventDefault();
          return;
        }
      }

      // Check for waypoint handle click
      var tgt2=e.target;
      var wpAttr=tgt2.getAttribute&&tgt2.getAttribute('data-wp');
      if(wpAttr){
        var parts=wpAttr.split('_');
        var wpIdx=parseInt(parts[parts.length-1]);
        var wpPlayer=parts.slice(0,-1).join('_');
        var pt=svgPoint(svg,e);
        var wpPts=card.routePts[wpPlayer];
        if(wpPts&&wpPts[wpIdx]){
          dragInfo={isWaypoint:true,player:wpPlayer,wpIdx:wpIdx,offX:pt.x-wpPts[wpIdx].x,offY:pt.y-wpPts[wpIdx].y,moved:false};
          e.preventDefault();bindDrag();return;
        }
      }
      // Check for curve-midpoint click — drag bows this segment into a quadratic curve.
      var wpCurveAttr=tgt2.getAttribute&&tgt2.getAttribute('data-wpcurve');
      if(wpCurveAttr){
        var parts2=wpCurveAttr.split('_');
        var segIdx=parseInt(parts2[parts2.length-1]);
        var wpPlayer2=parts2.slice(0,-1).join('_');
        var wpPts2=card.routePts[wpPlayer2];
        if(wpPts2&&wpPts2[segIdx]!==undefined&&wpPts2[segIdx+1]!==undefined){
          pushUndo();
          if(!card.routeCurves)card.routeCurves={};
          if(!card.routeCurves[wpPlayer2])card.routeCurves[wpPlayer2]={};
          dragInfo={isCurve:true,player:wpPlayer2,segIdx:segIdx,moved:false};
          // Capture the pointer so the drag keeps tracking even past overlays / off the handle.
          try{if(e.pointerId!==undefined&&svg.setPointerCapture){svg.setPointerCapture(e.pointerId);_svgCapPid=e.pointerId;}}catch(_){}
          // Don't render() in pointerdown — iPad pointer capture survives only if the SVG target stays alive
        }
        e.preventDefault();return;
      }
      // Duplicate-text-box handle (tap to clone) — check before the plain text-box select below.
      var tbDup=tgt2.getAttribute&&tgt2.getAttribute('data-tbdup');
      if(tbDup!==null&&tbDup!==undefined){
        duplicateTextBox(parseInt(tbDup));
        e.preventDefault();return;
      }
      // Check for text box click
      var tbAttr2=tgt2.getAttribute&&tgt2.getAttribute('data-tb');
      if(tbAttr2!==null&&tbAttr2!==undefined){
        var clickedTBIdx2=parseInt(tbAttr2);
        var wasAlreadySel=(selTextBox===clickedTBIdx2);
        selTextBox=clickedTBIdx2;selPlayer=null;selLabel=null;
        var pt3=svgPoint(svg,e);
        var tb2=getCurTB(card)[selTextBox];
        dragInfo={isTextBox:true,idx:selTextBox,offX:pt3.x-tb2.x,offY:pt3.y-tb2.y,moved:false,editOnRelease:wasAlreadySel};
        // Don't render() in pointerdown — destroying the SVG mid-touch breaks iPad drag. pointerup renders at end.
        e.preventDefault();return;
      }
      // === CHLK-style chain-segment route drawing ===
      // The green draw-anchor lives at the end of the current route (or at the player if no route yet).
      // Drag from it → previews a straight segment; release → commits a new waypoint at the drop point.
      var routeBuild=tgt2.getAttribute&&tgt2.getAttribute('data-routebuild');
      if(routeBuild){
        var rbPrefix=routeBuild.substring(0,2);
        var rbKey=routeBuild.substring(2);
        if(rbPrefix==='o_'||rbPrefix==='d_'){
          var rbSide=(rbPrefix==='d_')?'def':'off';
          // Ensure player is selected on the correct side (defensive guard — should already be)
          selSide=rbSide;selPlayer=rbKey;
          if(!card.routePts)card.routePts={};
          // If no waypoints stored, seed pts[0] with the player's current position so the line draws from the player
          var rbPlayers=(rbSide==='def')?getCurDefPlayers(card):getCurOffPlayers(card);
          var rbPP=rbPlayers[rbKey];
          if(!rbPP){e.preventDefault();return;}
          if(!card.routePts[rbKey]||card.routePts[rbKey].length===0){
            card.routePts[rbKey]=[{x:rbPP.x,y:rbPP.y}];
          }
          // Auto-assign 'custom' route so the line renders if no preset has been picked
          if(!card.asgn[rbKey]){card.asgn[rbKey]='custom'}
          var rbStart=card.routePts[rbKey][card.routePts[rbKey].length-1];
          dragInfo={isRouteBuild:true,player:rbKey,side:rbSide,startX:rbStart.x,startY:rbStart.y,moved:false};
          // Capture the pointer on the SVG so pointermove keeps firing even when the cursor
          // crosses over the player popup or other overlays during the drag.
          try{if(e.pointerId!==undefined&&svg.setPointerCapture){svg.setPointerCapture(e.pointerId);_svgCapPid=e.pointerId;}}catch(_){}
          e.preventDefault();return;
        }
      }
      // Route / block line click — select the owning player so the route's waypoints appear and can be dragged
      var routeHit=tgt2.getAttribute&&tgt2.getAttribute('data-routehit');
      if(routeHit){
        var hitPrefix=routeHit.substring(0,2);
        var hitKey=routeHit.substring(2);
        if(hitPrefix==='o_'||hitPrefix==='d_'){
          selSide=(hitPrefix==='d_')?'def':'off';
          selPlayer=hitKey;selTextBox=null;selLine=null;selLabel=null;popupCat=null;
          // Auto-populate waypoints so the route is immediately editable (drag handles appear)
          var ra=card.asgn&&card.asgn[hitKey];
          if(ra){
            if(!card.routePts)card.routePts={};
            if(!card.routePts[hitKey]||card.routePts[hitKey].length<2){
              var hitPlayers=(selSide==='def')?getCurDefPlayers(card):getCurOffPlayers(card);
              var hpp=hitPlayers[hitKey];
              if(hpp){
                var isRightHit=hpp.x>CX;
                var dirDownHit=(selSide==='def')&&!(appMode==='playdesign'&&viewPerspective==='off');
                card.routePts[hitKey]=routePath(ra,hpp.x,hpp.y,isRightHit,dirDownHit);
              }
            }
          }
          render();
          e.preventDefault();return;
        }
      }

      // Normal player select/drag
      var hadSelTB=selTextBox!==null,hadSelLine=selLine!==null; // so an empty-field click redraws without the selection box
      selTextBox=null;
      selLine=null;
      var el=findPlayerEl(e.target);
      if(el){
        var dp=el.getAttribute('data-dp');

        // Resize handle drag (labels)
        if(dp.indexOf('rsz_')===0){
          var rszKey=dp.substring(4);
          var pt4=svgPoint(svg,e);
          var curCard3=cards[activeIdx];
          pushUndo();
          if(rszKey.indexOf('tb_')===0){
            var tbIdx=parseInt(rszKey.substring(3));
            var rTB=getCurTB(curCard3)[tbIdx],tbSz=rTB?rTB.size||(rTB.badge?9:12):12;
            dragInfo={isResize:true,isTbResize:true,idx:tbIdx,startY:pt4.y,startSize:tbSz};
          }else{
            var curSz=labelSz(curCard3,rszKey);
            dragInfo={isResize:true,key:rszKey,startY:pt4.y,startSize:curSz};
          }
          e.preventDefault();bindDrag();return;
        }

        // Text label click/drag (notes, player notes are draggable; play, dd are header-only)
        if(dp.indexOf('t_')===0){
          var labelKey=dp.substring(2);
          selLabel=labelKey;selPlayer=null;
          // Header labels (play, dd, header) are not draggable — inline edit
          if(labelKey==='header'){
            selLabel=null;e.preventDefault();
            var c=cards[activeIdx];
            var autoH=((FORMATIONS[c.fk]||{}).name||c.fk)+' · '+(HASH_LABELS[c.hash]||c.hash);
            startInlineEdit('header',c.headerText||autoH,function(nv){
              c.headerText=nv;render();bindDrag();
            });
            return;
          }
          if(labelKey==='play'){
            selLabel=null;e.preventDefault();
            startInlineEdit('play',cards[activeIdx].play||'',function(nv){
              cards[activeIdx].play=nv;var pEl=document.getElementById('pI');if(pEl)pEl.value=nv;
              render();bindDrag();
            });
            return;
          }
          if(labelKey==='dd'){
            selLabel=null;e.preventDefault();
            startInlineEdit('dd',cards[activeIdx].dd||'',function(nv){
              cards[activeIdx].dd=nv;var dEl=document.getElementById('dI');if(dEl)dEl.value=nv;
              render();bindDrag();
            });
            return;
          }
          var pt2=svgPoint(svg,e);
          var curCard2=cards[activeIdx];
          if(!curCard2.lpos)curCard2.lpos={};
          var defaults={notes:{x:CX,y:HDR_H+30}};
          var curPos=curCard2.lpos[labelKey]||defaults[labelKey]||{x:pt2.x,y:pt2.y};
          pushUndo();dragInfo={key:labelKey,isLabel:true,offX:pt2.x-curPos.x,offY:pt2.y-curPos.y,moved:false};
          e.preventDefault();
          // Don't render() here — destroying the SVG mid-touch breaks drag on iPad. pointerup renders at end.
          return;
        }

        var isDef=dp.indexOf('d_')===0;
        var pk=dp.replace(/^[od]_/,'');
        // Group drag — if the tapped player is in multiSel, move the entire group together
        if(!selectMode&&multiSel.indexOf(dp)>=0&&multiSel.length>1){
          var pt=svgPoint(svg,e);
          pushUndo();
          dragInfo={isGroup:true,lastX:pt.x,lastY:pt.y,moved:false};
          e.preventDefault();
          return;
        }
        selPlayer=pk;selLabel=null;
        selSide=isDef?'def':'off';

        // Start drag
        var pt=svgPoint(svg,e);
        var curCard=cards[activeIdx];
        var players=isDef?getCurDefPlayers(curCard):getCurOffPlayers(curCard);
        var pp=players[pk];
        if(pp){
          pushUndo();dragInfo={key:pk,isDef:isDef,offX:pt.x-pp.x,offY:pt.y-pp.y,moved:false};
        }
        // Don't render() here — on touch devices, destroying the SVG mid-touch breaks the drag.
        // pointermove updates positions via setAttribute directly; pointerup renders at the end.
        e.preventDefault();
      }else{
        // Clicked empty area — deselect player/label/popup/multi-select
        var needsRender=false;
        if(selPlayer){selPlayer=null;popupCat=null;needsRender=true}
        if(selLabel){selLabel=null;needsRender=true}
        if(multiSel.length){multiSel=[];needsRender=true}
        if(hadSelTB||hadSelLine)needsRender=true;
        if(needsRender)render();
      }
    });
  }

  bindDrag();
  bindDraw();
  bindPinchZoom();

  // Floating player context popup — position near the selected player and wire up actions
  var pPop=document.getElementById('playerPopup');
  if(pPop){
    var svgEl=document.getElementById('fSvg');
    var fwEl=document.querySelector('.field-wrap');
    if(svgEl&&fwEl){
      try{
        var ctm=svgEl.getScreenCTM();
        var fwR=fwEl.getBoundingClientRect();
        var px=parseFloat(pPop.getAttribute('data-pp-x'));
        var py=parseFloat(pPop.getAttribute('data-pp-y'));
        if(ctm&&!isNaN(px)&&!isNaN(py)){
          var sx=ctm.a*px+ctm.c*py+ctm.e;
          var sy=ctm.b*px+ctm.d*py+ctm.f;
          // Position relative to field-wrap (which has position:relative)
          var lx=sx-fwR.left;
          var ly=sy-fwR.top;
          pPop.style.visibility='hidden';
          // Anchor on the object (light clamp), then place the context card around it: below by
          // default, flipped above when there's no room, shifted horizontally to stay on-field
          // while the tail slides to keep pointing at the object.
          var finalX=Math.max(10,Math.min(fwR.width-10,lx));
          var finalY=Math.max(10,Math.min(fwR.height-10,ly));
          pPop.style.left=finalX+'px';
          pPop.style.top=finalY+'px';
          var ctxEl=document.getElementById('ppCard'),tail=document.getElementById('ppTail');
          if(ctxEl){
            var cr=ctxEl.getBoundingClientRect();
            var cardW=cr.width||260,cardH=cr.height||90,gap=48;
            // When the selected player has a route, place the card BESIDE the player on the side
            // AWAY from the route so it never covers the line or its waypoint handles (a route can
            // still be adjusted while the card is open). Vertical routes pick the roomier side.
            var placed=false;
            var routeMy=0, hasRt=false;
            try{
              var rcx=cards[activeIdx];
              if(selPlayer&&rcx&&rcx.routePts&&rcx.routePts[selPlayer]&&rcx.routePts[selPlayer].length>1){
                hasRt=true;
                var rpts=rcx.routePts[selPlayer],routeMx=0;
                for(var rqi=1;rqi<rpts.length;rqi++){routeMx+=(rpts[rqi].x-rpts[0].x);routeMy+=(rpts[rqi].y-rpts[0].y);}
                routeMx/=(rpts.length-1); routeMy/=(rpts.length-1);
                var side=Math.abs(routeMx)<18?(finalX<fwR.width/2?'r':'l'):(routeMx>0?'l':'r');
                var sideOff=40;
                function ctxFits(sd){return sd==='r'?(finalX+sideOff+cardW<=fwR.width-8):(finalX-sideOff-cardW>=8);}
                // Only place beside when the side AWAY from the route fits. If it doesn't (player
                // near a sideline) DON'T flip onto the route side — fall through to above/below so
                // the card never covers the line or its green extend-anchor.
                if(ctxFits(side)){
                  var topOff=-cardH/2;
                  if(finalY+topOff<8)topOff=8-finalY;
                  if(finalY+topOff+cardH>fwR.height-8)topOff=fwR.height-8-cardH-finalY;
                  ctxEl.style.top=topOff+'px';
                  ctxEl.style.left=(side==='r'?sideOff:-(sideOff+cardW))+'px';
                  ctxEl.classList.remove('ctx-up','ctx-side-r','ctx-side-l');
                  ctxEl.classList.add('ctx-side',side==='r'?'ctx-side-r':'ctx-side-l');
                  if(tail){tail.style.left='';tail.style.top=Math.max(10,Math.min(cardH-22,-topOff-6))+'px';}
                  placed=true;
                }
              }
            }catch(_){}
            if(!placed){
              // Float the card off the player on the side away from where the route heads, so it
              // clears the line and its end anchor: route going up -> card below; otherwise above
              // (default), dropping below only when it would clip the top of the canvas.
              ctxEl.classList.remove('ctx-side','ctx-side-r','ctx-side-l');
              if(tail)tail.style.top='';
              var flipDown;
              if(hasRt && routeMy < -6){ flipDown=(finalY+gap+cardH<=fwR.height-6); }
              else { flipDown=(finalY-gap-cardH<6); }
              ctxEl.style.top=(flipDown?gap:-(gap+cardH))+'px';
              var centeredLeft=finalX-cardW/2;
              var clampedLeft=Math.max(8,Math.min(Math.max(8,fwR.width-cardW-8),centeredLeft));
              ctxEl.style.left=(clampedLeft-finalX)+'px';
              ctxEl.classList.toggle('ctx-up',!flipDown);
              if(tail){var tailX=Math.max(16,Math.min(cardW-16,finalX-clampedLeft));tail.style.left=tailX+'px';}
            }
          }
          if(ctxEl)ppApplyDrag(pPop,ctxEl,fwR);
          pPop.style.visibility='visible';
        }
      }catch(_){}
    }
    // Wire up label input
    var ppLabelEl=document.getElementById('ppLabel');
    if(ppLabelEl)ppLabelEl.addEventListener('input',function(){
      if(!selPlayer)return;
      card.cl[selPlayer]=this.value;
      // Update only the player text directly to avoid full re-render and losing focus
      var svgT=document.getElementById('fSvg');
      if(svgT){
        var dp=(selSide==='def'?'d_':'o_')+selPlayer;
        var siblings=svgT.querySelectorAll('[data-dp="'+dp+'"]');
        for(var sti=0;sti<siblings.length;sti++){
          var nxt=siblings[sti].nextElementSibling;
          if(nxt&&nxt.tagName==='text'&&nxt.getAttribute('pointer-events')==='none'){nxt.textContent=this.value||siblings[sti].getAttribute('data-default-label')||''}
        }
      }
    });
    // Color buttons
    pPop.querySelectorAll('[data-pp-color]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        var v=this.getAttribute('data-pp-color');
        if(selSide==='def'){
          if(!card.cl._dc)card.cl._dc={};
          if(v)card.cl._dc[selPlayer]=v;else delete card.cl._dc[selPlayer];
        }else{
          if(!card.cl._pc)card.cl._pc={};
          if(v)card.cl._pc[selPlayer]=v;else delete card.cl._pc[selPlayer];
        }
        render();
      });
    });
    // Shade buttons
    pPop.querySelectorAll('[data-pp-remove]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;pushUndo();
        jbRemovePlayer(card,selPlayer,selSide==='def');
        if(typeof multiSel!=='undefined')multiSel=multiSel.filter(function(m){return m!==(selSide==='def'?'d_':'o_')+selPlayer});
        selPlayer=null;popupCat=null;render();
        showToast('Player removed. Bring removed players back in the left panel.');
      });
    });
    pPop.querySelectorAll('[data-pp-read]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;pushUndo();
        if(!card.readMk)card.readMk={};
        var v=this.getAttribute('data-pp-read'),rk='d_'+selPlayer;
        if(v&&card.readMk[rk]!==v)card.readMk[rk]=v;else delete card.readMk[rk];
        render();
      });
    });
    pPop.querySelectorAll('[data-pp-shade]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        pushUndo();
        if(!card.olShade)card.olShade={};
        var v=this.getAttribute('data-pp-shade');
        if(v)card.olShade[selPlayer]=v;else delete card.olShade[selPlayer];
        render();
      });
    });
    // Line option buttons (style/width/end for hand-drawn custom routes)
    pPop.querySelectorAll('[data-pp-line]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        var kv=this.getAttribute('data-pp-line').split(':');
        var key=kv[0],val=kv[1];
        if(!card.routeStyle)card.routeStyle={};
        if(!card.routeStyle[selPlayer]){
          // Seed with the role-aware default end so changing another option (e.g. width) on a lineman
          // doesn't silently flip its block bar to an arrow.
          var _lpl=(selSide==='def'?getCurDefPlayers(card):getCurOffPlayers(card))[selPlayer];
          card.routeStyle[selPlayer]={style:'solid',width:'med',end:defaultRouteEnd(_lpl&&_lpl.side)};
        }
        card.routeStyle[selPlayer][key]=val;
        render();
      });
    });
    // Marker form buttons — oval vs standalone letter for one offensive player
    pPop.querySelectorAll('[data-pp-form]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        pushUndo();
        if(!card.pShape)card.pShape={};
        if(this.getAttribute('data-pp-form')==='letter')card.pShape[selPlayer]='letter';
        else delete card.pShape[selPlayer];
        render();
      });
    });
    // Per-segment style buttons — cycle solid → squiggle → dashed for one leg of the route
    pPop.querySelectorAll('[data-pp-seg]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        var idx=parseInt(this.getAttribute('data-pp-seg'),10);
        pushUndo();
        if(!card.routeSegStyle)card.routeSegStyle={};
        if(!card.routeSegStyle[selPlayer])card.routeSegStyle[selPlayer]={};
        var cur=card.routeSegStyle[selPlayer][idx];
        if(!cur)card.routeSegStyle[selPlayer][idx]='zig';
        else if(cur==='zig')card.routeSegStyle[selPlayer][idx]='dashed';
        else delete card.routeSegStyle[selPlayer][idx];
        render();
      });
    });
    // Category buttons — toggle which sub-options row is visible
    pPop.querySelectorAll('[data-pp-cat]').forEach(function(b){
      b.addEventListener('click',function(){
        var cat=this.getAttribute('data-pp-cat');
        popupCat=(popupCat===cat)?null:cat;
        render();
      });
    });
    pPop.querySelectorAll('[data-pp-rk]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer||selSide!=='off')return;var rk=this.getAttribute('data-pp-rk');
        var pp3=getOffPlayers(card)[selPlayer];if(!pp3)return;
        pushUndo();card.asgn[selPlayer]=rk;['crSrc','routeCurves','routeSegStyle'].forEach(function(k){if(card[k])delete card[k][selPlayer]});
        card.routePts[selPlayer]=routePath(rk,pp3.x,pp3.y,pp3.x>CX);render();
      });
    });
    // Saved routes: apply / delete / save
    pPop.querySelectorAll('[data-pp-saved]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        var cr=customRoutes[parseInt(this.getAttribute('data-pp-saved'))];if(!cr)return;
        var pSrc=selSide==='def'?getCurDefPlayers(card):getCurOffPlayers(card);var pp2=pSrc[selPlayer];if(!pp2)return;
        pushUndo();
        jbApplySavedRoute(card,selPlayer,pp2,cr,selSide==='def'&&appMode==='playdesign'&&viewPerspective==='def');
        render();
      });
    });
    pPop.querySelectorAll('[data-pp-snap]').forEach(function(b){
      b.addEventListener('click',function(){var on=!jbSnapOn();try{localStorage.setItem('jbSnap',on?'1':'0')}catch(e){}
        var st=document.getElementById('snapState');if(st)st.textContent=on?'On':'Off';
        if(typeof jbTrack==='function')jbTrack('snap_toggled',{on:on});render()});
    });
    pPop.querySelectorAll('[data-pp-scheme],[data-pp-schflip]').forEach(function(b){
      b.addEventListener('click',function(){
        var fl=this.hasAttribute('data-pp-schflip'),e=customSchemes[parseInt(this.getAttribute(fl?'data-pp-schflip':'data-pp-scheme'))];if(!e)return;
        pushUndo();jbApplyScheme(card,e,fl);render();
      });
    });
    pPop.querySelectorAll('[data-pp-sbuild]').forEach(function(b){b.addEventListener('click',function(){sbOpen({card:true})})});
    pPop.querySelectorAll('[data-pp-sclear]').forEach(function(b){b.addEventListener('click',function(){pushUndo();sbClearCard(card);render()})});
    pPop.querySelectorAll('[data-pp-redit]').forEach(function(b){
      b.addEventListener('click',function(){reOpen({edit:parseInt(this.getAttribute('data-pp-redit')),player:selPlayer,side:selSide})});
    });
    pPop.querySelectorAll('[data-pp-reditor]').forEach(function(b){
      b.addEventListener('click',function(){
        var mode=this.getAttribute('data-pp-reditor');
        var o={player:selPlayer,side:selSide};if(mode==='manage'){o={manage:true}}
        if(mode==='cur'){
          var pSrc=selSide==='def'?getCurDefPlayers(card):getCurOffPlayers(card);var pp2=pSrc[selPlayer];
          var rp=card.routePts&&card.routePts[selPlayer];
          if(pp2&&rp&&rp.length>=2){var mir=pp2.x>CX?1:-1;var losE=((appMode==='playdesign'&&viewPerspective==='def')||(appMode!=='playdesign'&&viewPerspective==='off'))?PD_LOS_Y:LOS_Y;o.pts=rp.map(function(p,i){return i?[Math.round((p.x-rp[0].x)*mir/jbXpy()),Math.round((losE-p.y)/YPX)]:[0,0]});
            var rs=card.routeStyle&&card.routeStyle[selPlayer];if(rs)o.style={style:rs.style,end:rs.end};var rcv0=card.routeCurves&&card.routeCurves[selPlayer];if(rcv0){o.curve={};Object.keys(rcv0).forEach(function(j){if(rcv0[j])o.curve[j]={a:rcv0[j].a,b:rcv0[j].b*mir}})}var rss=card.routeSegStyle&&card.routeSegStyle[selPlayer];if(rss){o.seg={};Object.keys(rss).forEach(function(j){if(rss[j]==='dashed')o.seg[j]='dashed'})}o.name=(card.crSrc&&card.crSrc[selPlayer])||''}
        }
        reOpen(o);
      });
    });
    // Route/Block buttons (data-pp-route applies a route key, '' clears)
    pPop.querySelectorAll('[data-pp-route]').forEach(function(b){
      b.addEventListener('click',function(){
        if(!selPlayer)return;
        pushUndo();
        var v=this.getAttribute('data-pp-route');
        if(v){
          card.asgn[selPlayer]=v;
          // Generate editable waypoints so the user can drag and reshape the route
          var pSrc=selSide==='def'?getCurDefPlayers(card):getCurOffPlayers(card);
          var pp2=pSrc[selPlayer];
          if(pp2){
            if(!card.routePts)card.routePts={};
            var isRight=pp2.x>CX;
            var dirDown=(selSide==='def'&&appMode==='playdesign'&&viewPerspective==='def');
            card.routePts[selPlayer]=routePath(v,pp2.x,pp2.y,isRight,dirDown);
          }
        } else{
          delete card.asgn[selPlayer];
          if(card.routePts)delete card.routePts[selPlayer];
        }
        render();
      });
    });
  }

  setupRadialToolMenus();

  var btnCoachView=document.getElementById('btnCoachView');
  if(btnCoachView)btnCoachView.addEventListener('click',function(){
    coachView=!coachView;
    selPlayer=null;selTextBox=null;selLine=null;selLabel=null;popupCat=null;
    hideRadialTools();
    render();
  });
  var btnPrevCard=document.getElementById('btnPrevCard');
  if(btnPrevCard)btnPrevCard.addEventListener('click',function(){
    if(activeIdx<=0)return;
    activeIdx--;
    selPlayer=null;selTextBox=null;selLine=null;selLabel=null;popupCat=null;
    hideRadialTools();
    render();
  });
  var btnNextCard=document.getElementById('btnNextCard');
  if(btnNextCard)btnNextCard.addEventListener('click',function(){
    if(activeIdx>=cards.length-1)return;
    activeIdx++;
    selPlayer=null;selTextBox=null;selLine=null;selLabel=null;popupCat=null;
    hideRadialTools();
    render();
  });
  var btnCoachFit=document.getElementById('btnCoachFit');
  if(btnCoachFit)btnCoachFit.addEventListener('click',function(){
    coachFit=!coachFit;
    hideRadialTools();
    render();
  });

  // Draw toolbar buttons
  var tbSelect=document.getElementById('tbSelect');
  if(tbSelect)tbSelect.addEventListener('click',function(){
    if(selectMode){selectMode=false}else{selectMode=true;drawMode=false;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;commitStraightLine()}
    // Keep multiSel so the user can drag the group after turning select tool off
    selPlayer=null;selTextBox=null;popupCat=null;render();
  });
  var tbPen=document.getElementById('tbPen');
  if(tbPen)tbPen.addEventListener('click',function(){
    if(drawMode&&!eraserMode){drawMode=false}else{drawMode=true;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
    selPlayer=null;selTextBox=null;render();
  });
  var tbErase=document.getElementById('tbErase');
  if(tbErase)tbErase.addEventListener('click',function(){
    if(eraserMode){eraserMode=false;drawMode=false}else{eraserMode=true;drawMode=true;textMode=false;shapeMode=false;lineMode=false;commitStraightLine()}
    selPlayer=null;selTextBox=null;render();
  });
  var tbUndo=document.getElementById('tbUndo');
  if(tbUndo)tbUndo.addEventListener('click',function(){
    if(popUndo()){render()}
  });
  var tbRedo=document.getElementById('tbRedo');
  if(tbRedo)tbRedo.addEventListener('click',function(){
    if(popRedo()){render()}
  });
  var tbDel=document.getElementById('tbDel');
  if(tbDel)tbDel.addEventListener('click',function(){deleteSelected()});
  var tbClear=document.getElementById('tbClear');
  if(tbClear)tbClear.addEventListener('click',function(){
    var card=cards[activeIdx];
    var clines2=getCurLines(card);
    var hasLines=clines2.length>0;
    var curTBsCl=getCurTB(card);
    var hasTextBoxes=curTBsCl.length>0;
    // Player routes AND blocks live in asgn/routePts (drawn from the green anchor), separate
    // from freehand pen lines — include them so the X truly clears everything drawn.
    var hasRoutes=(card.asgn&&Object.keys(card.asgn).length>0)||(card.routePts&&Object.keys(card.routePts).length>0);
    if(hasLines||hasTextBoxes||hasRoutes){
      if(confirm('Clear all drawings, routes, and text on this card?')){
        pushUndo();
        card[getCurLinesKey()]=[];
        card[getCurTBKey()]=[];
        card.asgn={};card.routePts={};card.routeCurves={};card.routeStyle={};card.routeSegStyle={};
        selPlayer=null;
        render();
      }
    }
  });
  var dStyleSel=document.getElementById('dStyle');
  if(dStyleSel)dStyleSel.addEventListener('change',function(){drawStyle=this.value});
  // Line style icon buttons — toggle off if pressed while already active
  var lsBtns=document.querySelectorAll('[data-lstyle]');
  for(var lsi=0;lsi<lsBtns.length;lsi++){
    lsBtns[lsi].addEventListener('click',(function(s){return function(){
      if(drawMode&&!eraserMode&&drawStyle===s){drawMode=false}
      else{drawStyle=s;drawMode=true;eraserMode=false;textMode=false;shapeMode=false;lineMode=false}
      render();
    }})(lsBtns[lsi].getAttribute('data-lstyle')));
  }

  // Dashed toggle
  var tbDash=document.getElementById('tbDash');
  if(tbDash)tbDash.addEventListener('click',function(){drawDashed=!drawDashed;render()});

  // Color buttons
  var cbs=document.querySelectorAll('.color-btn');
  for(var cbi=0;cbi<cbs.length;cbi++){
    cbs[cbi].addEventListener('click',(function(c){return function(){drawColor=c;drawMode=true;eraserMode=false;shapeMode=false;render()}})(cbs[cbi].getAttribute('data-dc')));
  }
  // Width buttons
  var wbs=document.querySelectorAll('.width-btn');
  for(var wbi=0;wbi<wbs.length;wbi++){
    wbs[wbi].addEventListener('click',(function(w){return function(){drawWidth=parseFloat(w);drawMode=true;eraserMode=false;shapeMode=false;render()}})(wbs[wbi].getAttribute('data-dw')));
  }

  // Route buttons
  var rbs=document.querySelectorAll('.rb');
  for(var rb=0;rb<rbs.length;rb++){
    rbs[rb].addEventListener('click',(function(rk){return function(){
      if(selPlayer&&selSide==='off'){
        pushUndo();card.asgn[selPlayer]=rk;
        var oP=getOffPlayers(card);var pp=oP[selPlayer];
        if(pp){var isRight=pp.x>CX;card.routePts[selPlayer]=routePath(rk,pp.x,pp.y,isRight)}
        render();
      } else if(selPlayer&&selSide==='def'&&appMode==='playdesign'&&viewPerspective==='def'){
        pushUndo();card.asgn[selPlayer]=rk;
        var dP=getCurDefPlayers(card);var pp=dP[selPlayer];
        if(pp){var isRight=pp.x>CX;card.routePts[selPlayer]=routePath(rk,pp.x,pp.y,isRight,true)}
        render();
      }
    }})(rbs[rb].getAttribute('data-rk')));
  }

  var bClr=document.getElementById('bClr');
  if(bClr)bClr.addEventListener('click',function(){if(selPlayer){pushUndo();delete card.asgn[selPlayer];delete card.routePts[selPlayer];render()}});
  var bResetPlayerPos=document.getElementById('bResetPlayerPos');
  if(bResetPlayerPos)bResetPlayerPos.addEventListener('click',function(){
    if(!selPlayer)return;
    var posStore=getCurPosStore(selSide==='def');
    if(!card[posStore]||!card[posStore][selPlayer])return;
    pushUndo();
    if(resetSelectedPlayerPosition())render();
  });
  var playerNavBtns=document.querySelectorAll('[data-player-nav]');
  for(var pnbi=0;pnbi<playerNavBtns.length;pnbi++){
    playerNavBtns[pnbi].addEventListener('click',(function(delta){return function(){
      if(selectAdjacentPlayer(delta))render();
    }})(parseInt(playerNavBtns[pnbi].getAttribute('data-player-nav'))||0));
  }

  var bFlipRoute=document.getElementById('bFlipRoute');
  if(bFlipRoute)bFlipRoute.addEventListener('click',function(){
    if(!selPlayer||!card.routePts||!card.routePts[selPlayer])return;
    pushUndo();
    var pts=card.routePts[selPlayer];
    var px=pts[0].x;
    for(var fi=1;fi<pts.length;fi++){
      pts[fi].x=px+(px-pts[fi].x);
    }
    render();
  });

  var pI=document.getElementById('pI');if(pI)pI.addEventListener('input',function(){card.play=this.value;upSB()});
  var dI=document.getElementById('dI');if(dI)dI.addEventListener('input',function(){card.dd=this.value;var w=document.getElementById('dIWarn');if(w)w.hidden=pkDDState(card.dd)!=='bad';upSB()});
  var bToggleHdr=document.getElementById('bToggleHdr');if(bToggleHdr)bToggleHdr.addEventListener('click',function(){
    // false → true, anything else (including undefined for legacy cards) → false
    card.showHeader=(card.showHeader===false);
    render();
  });
  var ftSel=document.getElementById('ftSel');if(ftSel)ftSel.addEventListener('change',function(){
    var oldHo=getHashOffset(card);
    card.fieldType=this.value;
    var newHo=getHashOffset(card);var delta=newHo-oldHo;
    if(delta!==0){
      var stores=[card.opos,card.dpos,card.pdOpos,card.pdDpos];
      for(var si=0;si<stores.length;si++){var st=stores[si];if(!st)continue;
        var ks=Object.keys(st);for(var ki=0;ki<ks.length;ki++){st[ks[ki]].x+=delta;
          if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;}}
      if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
    }
    render();
  });
  var hSel=document.getElementById('hSel');if(hSel)hSel.addEventListener('change',function(){
    var oldHo=getHashOffset(card);
    card.hash=this.value;
    var newHo=getHashOffset(card);
    var delta=newHo-oldHo;
    // Shift custom positions by hash delta instead of clearing them
    if(delta!==0){
      var stores=[card.opos,card.dpos];
      for(var si=0;si<stores.length;si++){
        var st=stores[si];if(!st)continue;
        var ks=Object.keys(st);
        for(var ki=0;ki<ks.length;ki++){
          st[ks[ki]].x+=delta;
          if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;
          if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;
        }
      }
      // Shift route waypoints
      if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
    }
    upSB();render();
  });
  var nI=document.getElementById('nI');if(nI)nI.addEventListener('input',function(){card.notes=this.value});
  var hudlI=document.getElementById('hudlI');if(hudlI)hudlI.addEventListener('input',function(){card.hudlUrl=this.value});
  var pnI=document.getElementById('pnI');if(pnI)pnI.addEventListener('input',function(){if(!selPlayer)return;var v=this.value;if(v){card.pn[selPlayer]=v}else{delete card.pn[selPlayer]}});
  var clI=document.getElementById('clI');if(clI)clI.addEventListener('input',function(){
    if(selPlayer){
      if(this.value){card.cl[selPlayer]=this.value}else{delete card.cl[selPlayer]}
      render();
      // Refocus the input after render
      var ni=document.getElementById('clI');if(ni){ni.focus();ni.selectionStart=ni.selectionEnd=ni.value.length}
    }
  });
  var btnFiles=document.getElementById('btnFiles');
  if(btnFiles)btnFiles.addEventListener('click',openFilesModal);

  var fSel=document.getElementById('fSel');
  if(fSel)fSel.addEventListener('change',function(){
    var v=this.value;
    if(v.indexOf('offp_')===0){
      // Saved offensive preset
      var idx=parseInt(v.substring(5));
      var p=offPresets[idx];if(!p)return;
      card.fk=p.data.fk;
      card._offPreset=idx;jbPresetPlayers(card,p.data,false);
      if(appMode==='playdesign'){card.pdOpos=scoutToPdPos(JSON.parse(JSON.stringify(p.data.opos)),true)}
      else{card.opos=JSON.parse(JSON.stringify(p.data.opos))}
      applyPresetCl(card,p.data.cl);
      card.mir=false;selPlayer=null;render();
    } else {
      // Built-in formation
      card._offPreset=null;
      card.fk=v;card.asgn={};card.routePts={};card.routeCurves={};
      if(appMode==='playdesign'){card.pdOpos={}}else{card.opos=null}
      selPlayer=null;render();
    }
  });

  var dfSel=document.getElementById('dfSel');
  if(dfSel)dfSel.addEventListener('change',function(){
    var v=this.value;
    if(v.indexOf('defp_')===0){
      var idx=parseInt(v.substring(5));
      var p=defPresets[idx];if(!p)return;
      card.dfk=p.data.dfk;
      card._defPreset=idx;jbPresetPlayers(card,p.data,true);
      if(appMode==='playdesign'){card.pdDpos=scoutToPdPos(JSON.parse(JSON.stringify(p.data.dpos)),false)}
      else{card.dpos=JSON.parse(JSON.stringify(p.data.dpos))}
      applyPresetCl(card,p.data.cl);
      render();
    } else {
      card._defPreset=null;
      card.dfk=v;
      if(appMode==='playdesign'){card.pdDpos={}}else{card.dpos=null}
      render();
    }
  });
  var dfSel2=document.getElementById('dfSel2');
  if(dfSel2)dfSel2.addEventListener('change',function(){
    var v=this.value;
    if(v.indexOf('defp_')===0){
      var idx=parseInt(v.substring(5));
      var p=defPresets[idx];if(!p)return;
      card.dfk=p.data.dfk;
      card._defPreset=idx;jbPresetPlayers(card,p.data,true);
      if(appMode==='playdesign'){card.pdDpos=scoutToPdPos(JSON.parse(JSON.stringify(p.data.dpos)),false)}
      else{card.dpos=JSON.parse(JSON.stringify(p.data.dpos))}
      applyPresetCl(card,p.data.cl);
      render();
    } else {
      card._defPreset=null;card.dfk=v;
      if(appMode==='playdesign'){card.pdDpos={}}else{card.dpos=null}
      render();
    }
  });

  var bFlip=document.getElementById('bFlip');
  if(bFlip)bFlip.addEventListener('click',function(){
    pushUndo();
    // Get fully rendered positions before flip
    var renderedOff=getOffPlayers(card);
    var renderedDef=getDefPlayers(card);
    // Toggle mirror and flip hash
    card.mir=!card.mir;
    var hashFlip={'L':'R','R':'L','LM':'RM','RM':'LM','M':'M'};
    card.hash=hashFlip[card.hash]||card.hash;
    // Mirror all rendered positions around CX
    card.opos={};var oks=Object.keys(renderedOff);
    for(var i=0;i<oks.length;i++){card.opos[oks[i]]={x:CX+(CX-renderedOff[oks[i]].x),y:renderedOff[oks[i]].y}}
    card.dpos={};var dks=Object.keys(renderedDef);
    for(var i=0;i<dks.length;i++){card.dpos[dks[i]]={x:CX+(CX-renderedDef[dks[i]].x),y:renderedDef[dks[i]].y}}
    // Mirror route waypoints
    if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x=CX+(CX-rp[rpi].x)}}}}
    // Mirror drawings
    var clines=getCurLines(card);
    for(var li=0;li<clines.length;li++){var pts=clines[li].pts;if(pts){for(var pi=0;pi<pts.length;pi++){pts[pi].x=CX+(CX-pts[pi].x)}}}
    // Mirror text boxes
    var flipTBs=getCurTB(card);
    for(var ti=0;ti<flipTBs.length;ti++){flipTBs[ti].x=CX+(CX-flipTBs[ti].x)}
    // Mirror label positions
    if(card.lpos){var lks=Object.keys(card.lpos);for(var lki=0;lki<lks.length;lki++){card.lpos[lks[lki]].x=CX+(CX-card.lpos[lks[lki]].x)}}
    jbFlipFormation(card);
    selPlayer=null;render();
  });

  var bResetPos=document.getElementById('bResetPos');
  if(bResetPos)bResetPos.addEventListener('click',function(){
    pushUndo();
    card.opos=null;card.dpos=null;
    if(appMode==='playdesign'){card.pdOpos={};card.pdDpos={};card.pdOposOff={};card.pdDposOff={}}
    selPlayer=null;render();
  });

  // iPad sidebar/top toolbar button wiring — inline toggle. iOS Safari sometimes fires
  // both a touch-derived click and a pointer-derived click on the same tap, which would
  // double-toggle (on→off net no-op). Guard with a 350ms debounce window per button group.
  function _tapGuard(fn){
    var last=0;
    return function(){
      var now=(window.performance&&performance.now)?performance.now():(+new Date());
      if(now-last<350)return;
      last=now;
      fn.apply(this,arguments);
    };
  }
  document.querySelectorAll('.ipad-side [data-istool], .ipad-top [data-istool]').forEach(function(btn){
    var tool=btn.getAttribute('data-istool');
    var handler=_tapGuard(function(e){
      if(e&&e.preventDefault)e.preventDefault();
      if(tool==='pen'){
        if(drawMode&&!eraserMode){drawMode=false}else{drawMode=true;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;render();
      } else if(tool==='erase'){
        if(eraserMode){eraserMode=false;drawMode=false}else{eraserMode=true;drawMode=true;textMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;render();
      } else if(tool==='text'){
        if(textMode){textMode=false}else{textMode=true;drawMode=false;eraserMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;render();
      } else if(tool==='circle'){
        if(shapeMode==='circle'){shapeMode=false}else{shapeMode='circle';drawMode=false;eraserMode=false;textMode=false;lineMode=false;selectMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;render();
      } else if(tool==='rect'){
        if(shapeMode==='rect'){shapeMode=false}else{shapeMode='rect';drawMode=false;eraserMode=false;textMode=false;lineMode=false;selectMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;render();
      } else if(tool==='select'){
        if(selectMode){selectMode=false}else{selectMode=true;drawMode=false;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;commitStraightLine()}
        selPlayer=null;selTextBox=null;popupCat=null;render();
      } else if(tool==='undo'){
        if(popUndo())render();
      } else if(tool==='redo'){
        if(popRedo())render();
      } else if(tool==='del'){
        deleteSelected();
      }
    });
    // Pointerup fires the FIRST and most reliably on iPad touch; click is the fallback
    // for mouse/trackpad. The debounce keeps a single tap from triggering both.
    btn.addEventListener('pointerup',handler);
    btn.addEventListener('click',handler);
  });
  document.querySelectorAll('.ipad-side [data-islstyle], .ipad-top [data-islstyle]').forEach(function(btn){
    var handler=_tapGuard(function(e){
      if(e&&e.preventDefault)e.preventDefault();
      var s=this.getAttribute('data-islstyle');
      // Inline toggle — second tap on the same style deselects pen mode entirely
      if(drawMode&&!eraserMode&&drawStyle===s){drawMode=false}
      else{drawStyle=s;drawMode=true;eraserMode=false;textMode=false;shapeMode=false;lineMode=false;selectMode=false}
      render();
    });
    btn.addEventListener('pointerup',handler);
    btn.addEventListener('click',handler);
  });
  document.querySelectorAll('.ipad-side [data-iscolor], .ipad-top [data-iscolor]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var c=this.getAttribute('data-iscolor');
      var t=document.querySelector('[data-dc="'+c+'"]');if(t)t.click();
    });
  });
  document.querySelectorAll('.ipad-side [data-iswidth], .ipad-top [data-iswidth]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var w=this.getAttribute('data-iswidth');
      var t=document.querySelector('[data-dw="'+w+'"]');if(t)t.click();
    });
  });
  // iPad dashed-line toggle — delegates to desktop tbDash
  document.querySelectorAll('.ipad-top [data-isdash]').forEach(function(btn){
    btn.addEventListener('click',function(){var t=document.getElementById('tbDash');if(t)t.click()});
  });
  // Sidebar collapse toggle (iPad only) — persists across renders via localStorage
  var layoutEl2=document.querySelector('.layout');
  if(layoutEl2&&localStorage.getItem(lsKey('ipadSideCollapsed'))==='1'){
    layoutEl2.classList.add('ipad-side-collapsed');
  }
  var ipadSideTog=document.getElementById('ipadSideToggle');
  if(ipadSideTog){
    ipadSideTog.addEventListener('click',function(){
      var l=document.querySelector('.layout');
      if(l){
        var on=l.classList.toggle('ipad-side-collapsed');
        try{localStorage.setItem(lsKey('ipadSideCollapsed'),on?'1':'0')}catch(_){}
      }
    });
  }
  // Section collapse toggles (FORMATION / DEFENSE / HASH / QUICK TEXT)
  function loadIpadSecState(){try{return JSON.parse(localStorage.getItem(lsKey('ipadSecCollapsed'))||'{}')}catch(_){return{}}}
  function saveIpadSecState(s){try{localStorage.setItem(lsKey('ipadSecCollapsed'),JSON.stringify(s))}catch(_){}}
  var ipadSec=loadIpadSecState();
  document.querySelectorAll('.ipad-side .is-section').forEach(function(sec){
    var key=sec.getAttribute('data-issec');
    if(ipadSec[key])sec.classList.add('is-collapsed');
    var lbl=sec.querySelector('.is-label.is-toggle');
    if(lbl)lbl.addEventListener('click',function(){
      sec.classList.toggle('is-collapsed');
      ipadSec[key]=sec.classList.contains('is-collapsed');
      saveIpadSecState(ipadSec);
    });
  });
  document.querySelectorAll('.ipad-side [data-isft]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var newFt=this.getAttribute('data-isft');
      var oldHo=getHashOffset(card);
      card.fieldType=newFt;
      // Hash positions shift with the field type — slide existing player overrides + route
      // waypoints by the delta so the formation visually stays at the same hash spot.
      var newHo=getHashOffset(card);var delta=newHo-oldHo;
      if(delta!==0){
        var stores=[card.opos,card.dpos,card.pdOpos,card.pdDpos];
        for(var si=0;si<stores.length;si++){var st=stores[si];if(!st)continue;
          var ks=Object.keys(st);for(var ki=0;ki<ks.length;ki++){st[ks[ki]].x+=delta;
            if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;}}
        if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
      }
      render();
    });
  });
  document.querySelectorAll('.ipad-side [data-isfk]').forEach(function(btn){
    btn.addEventListener('click',function(){
      card._offPreset=null;
      card.fk=this.getAttribute('data-isfk');
      card.asgn={};card.routePts={};card.routeCurves={};
      if(appMode==='playdesign'){card.pdOpos={}}else{card.opos=null}
      selPlayer=null;render();
    });
  });
  document.querySelectorAll('.ipad-side [data-isdfk]').forEach(function(btn){
    btn.addEventListener('click',function(){
      card._defPreset=null;
      card.dfk=this.getAttribute('data-isdfk');
      if(appMode==='playdesign'){card.pdDpos={}}else{card.dpos=null}
      render();
    });
  });
  document.querySelectorAll('.ipad-side [data-ishash]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var oldHo=getHashOffset(card);
      card.hash=this.getAttribute('data-ishash');
      var newHo=getHashOffset(card);var delta=newHo-oldHo;
      if(delta!==0){
        var stores=[card.opos,card.dpos];
        for(var si=0;si<stores.length;si++){var st=stores[si];if(!st)continue;
          var ks=Object.keys(st);for(var ki=0;ki<ks.length;ki++){st[ks[ki]].x+=delta;
            if(st[ks[ki]].x<SL+15)st[ks[ki]].x=SL+15;if(st[ks[ki]].x>SR-15)st[ks[ki]].x=SR-15;}}
        if(card.routePts){var rks=Object.keys(card.routePts);for(var ri=0;ri<rks.length;ri++){var rp=card.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x+=delta}}}}
      }
      render();
    });
  });
  document.querySelectorAll('.ipad-side [data-isqt]').forEach(function(btn){
    btn.addEventListener('click',function(){
      var idx=parseInt(this.getAttribute('data-isqt'));
      var t=document.querySelector('.qt-btn[data-qt="'+idx+'"]');if(t)t.click();
    });
  });

  // Panel toggles (iPad / touch only — buttons hidden by CSS on desktop)
  var layoutEl=document.querySelector('.layout');
  var togSidebar=document.getElementById('togSidebar');
  var togRp=document.getElementById('togRp');
  var panelBackdrop=document.getElementById('panelBackdrop');
  function closePanels(){if(layoutEl)layoutEl.classList.remove('show-sidebar','show-rp')}
  if(togSidebar&&layoutEl)togSidebar.addEventListener('click',function(){
    var on=layoutEl.classList.toggle('show-sidebar');
    if(on)layoutEl.classList.remove('show-rp');
  });
  if(togRp&&layoutEl)togRp.addEventListener('click',function(){
    var on=layoutEl.classList.toggle('show-rp');
    if(on)layoutEl.classList.remove('show-sidebar');
  });
  if(panelBackdrop)panelBackdrop.addEventListener('click',closePanels);

  var bDel=document.getElementById('bDel');
  if(bDel)bDel.addEventListener('click',function(){
    cards=cards.filter(function(c){return c.id!==card.id});
    if(!cards.length)cards=[mkCard()];
    activeIdx=Math.min(activeIdx,cards.length-1);selPlayer=null;render();
  });

  var btnA=document.getElementById('btnA');
  if(btnA)btnA.addEventListener('click',function(){var nc0=appMode==='playdesign'?mkPlayCard():mkCard();try{if(localStorage.getItem('jbOShape')==='circle')nc0.oShape='circle'}catch(_){}cards.push(nc0);activeIdx=cards.length-1;selPlayer=null;render()});
  var btnSelMode=document.getElementById('btnSelMode');
  if(btnSelMode)btnSelMode.addEventListener('click',function(){cardSelectMode=!cardSelectMode;cardSel=[];render()});
  var selDone=document.getElementById('selDone');
  if(selDone)selDone.addEventListener('click',function(){exitSelectMode();render()});
  var selPrint=document.getElementById('selPrint');
  if(selPrint)selPrint.addEventListener('click',function(){
    if(!cardSel.length){showToast('Tap cards to select them first');return;}
    exportPrintView(selectedCardsList());
  });
  var selShareB=document.getElementById('selShareB');
  if(selShareB)selShareB.addEventListener('click',function(){shareSelectedCards()});
  var selCopy=document.getElementById('selCopy');
  if(selCopy)selCopy.addEventListener('click',function(){copySelectedToFile(false)});
  var selMove=document.getElementById('selMove');
  if(selMove)selMove.addEventListener('click',function(){copySelectedToFile(true)});

  var btnD=document.getElementById('btnD');
  if(btnD)btnD.addEventListener('click',function(){
    var src=cards[activeIdx];var d=mkCard();
    d.fk=src.fk;d.dfk=src.dfk;d.play=jbCopyName(src.play,cards);d.hash=src.hash;d.dd=src.dd;d.notes=src.notes;d.mir=src.mir;
    d.asgn=JSON.parse(JSON.stringify(src.asgn));d.pn=JSON.parse(JSON.stringify(src.pn));
    if(src.opos)d.opos=JSON.parse(JSON.stringify(src.opos));
    if(src.dpos)d.dpos=JSON.parse(JSON.stringify(src.dpos));
    var dupLK=getCurLinesKey();
    if(src[dupLK]&&src[dupLK].length)d[dupLK]=JSON.parse(JSON.stringify(src[dupLK]));
    if(src.lpos)d.lpos=JSON.parse(JSON.stringify(src.lpos));
    if(src.cl&&Object.keys(src.cl).length)d.cl=JSON.parse(JSON.stringify(src.cl));
    if(src.routePts&&Object.keys(src.routePts).length)d.routePts=JSON.parse(JSON.stringify(src.routePts));
    if(src.routeCurves&&Object.keys(src.routeCurves).length)d.routeCurves=JSON.parse(JSON.stringify(src.routeCurves));
    var srcTBKey=getCurTBKey();
    if(src[srcTBKey]&&src[srcTBKey].length)d[srcTBKey]=JSON.parse(JSON.stringify(src[srcTBKey]));
    if(src.tags&&src.tags.length)d.tags=src.tags.slice();
    cards.splice(activeIdx+1,0,d);activeIdx++;render();
  });
  var btnDF=document.getElementById('btnDF');
  if(btnDF)btnDF.addEventListener('click',function(){
    var src=cards[activeIdx];var d=mkCard();
    d.fk=src.fk;d.dfk=src.dfk;d.play=src.play;d.dd=src.dd;d.notes=src.notes;
    d.mir=!src.mir; // toggle mirror
    // Flip hash: L↔R, LM↔RM, M stays
    var hashFlip={'L':'R','R':'L','LM':'RM','RM':'LM','M':'M'};
    d.hash=hashFlip[src.hash]||src.hash;
    d.asgn=JSON.parse(JSON.stringify(src.asgn));d.pn=JSON.parse(JSON.stringify(src.pn));
    // Get fully rendered positions (includes hash offset, presets, custom drags)
    var renderedOff=getOffPlayers(src);
    var renderedDef=getDefPlayers(src);
    // Mirror all rendered positions around CX and store as custom positions
    d.opos={};var oks=Object.keys(renderedOff);
    for(var i=0;i<oks.length;i++){d.opos[oks[i]]={x:CX+(CX-renderedOff[oks[i]].x),y:renderedOff[oks[i]].y}}
    d.dpos={};var dks2=Object.keys(renderedDef);
    for(var i=0;i<dks2.length;i++){d.dpos[dks2[i]]={x:CX+(CX-renderedDef[dks2[i]].x),y:renderedDef[dks2[i]].y}}
    // Mirror drawings
    var dfLK=getCurLinesKey();
    if(src[dfLK]&&src[dfLK].length){d[dfLK]=JSON.parse(JSON.stringify(src[dfLK]));for(var li=0;li<d[dfLK].length;li++){var pts=d[dfLK][li].pts;if(pts){for(var pi=0;pi<pts.length;pi++){pts[pi].x=CX+(CX-pts[pi].x)}}}}
    if(src.cl&&Object.keys(src.cl).length)d.cl=JSON.parse(JSON.stringify(src.cl));
    // Mirror route waypoints
    if(src.routePts&&Object.keys(src.routePts).length){d.routePts=JSON.parse(JSON.stringify(src.routePts));var rks=Object.keys(d.routePts);for(var ri=0;ri<rks.length;ri++){var rp=d.routePts[rks[ri]];if(rp){for(var rpi=0;rpi<rp.length;rpi++){rp[rpi].x=CX+(CX-rp[rpi].x)}}}}
    // Mirror route curves — x-reflection keeps the tangential offset (a) but flips perpendicular (b)
    if(src.routeCurves&&Object.keys(src.routeCurves).length){d.routeCurves=JSON.parse(JSON.stringify(src.routeCurves));var cks=Object.keys(d.routeCurves);for(var ci=0;ci<cks.length;ci++){var segs=d.routeCurves[cks[ci]];for(var sk in segs){if(segs.hasOwnProperty(sk))segs[sk].b=-segs[sk].b}}}
    // Mirror text boxes
    var dfTBKey=getCurTBKey();
    if(src[dfTBKey]&&src[dfTBKey].length){d[dfTBKey]=JSON.parse(JSON.stringify(src[dfTBKey]));for(var ti=0;ti<d[dfTBKey].length;ti++){d[dfTBKey][ti].x=CX+(CX-d[dfTBKey][ti].x)}}
    if(src.tags&&src.tags.length)d.tags=src.tags.slice();
    // Mirror label positions
    if(src.lpos){d.lpos=JSON.parse(JSON.stringify(src.lpos));var lks=Object.keys(d.lpos);for(var lki=0;lki<lks.length;lki++){d.lpos[lks[lki]].x=CX+(CX-d.lpos[lks[lki]].x)}}
    jbFlipFormation(d);
    cards.splice(activeIdx+1,0,d);activeIdx++;render();
  });

  var btnSv=document.getElementById('btnSv');
  if(btnSv)btnSv.addEventListener('click',function(){
    games[activeGameIdx].cards=cards;games[activeGameIdx].name=gameTitle;
    saveToCloud();
    try{localStorage.setItem(lsKey('scoutCards2'),JSON.stringify(buildSavePayload()))}catch(e){}
    alert('Saved!');
  });

  var btnLd=document.getElementById('btnLd');
  if(btnLd)btnLd.addEventListener('click',function(){
    if(currentUser&&supabase){
      loadFromCloud();
    }else{
      try{var r=localStorage.getItem(lsKey('scoutCards2'));if(r){loadGamesFromData(JSON.parse(r));render()}else alert('No saved data')}catch(e){alert('Load failed')}
    }
  });

  var btnPDF=document.getElementById('btnExportPDF');
  if(btnPDF)btnPDF.addEventListener('click',function(){exportPrintView()});

  var hideTools=function(){document.querySelectorAll('.v2-menu').forEach(function(m){m.style.display='none'})};
  var bP1=document.getElementById('btnPptxOne');if(bP1)bP1.addEventListener('click',function(){hideTools();jbExportPptx([cards[activeIdx]],cards[activeIdx].play||gameTitle)});
  var bPA=document.getElementById('btnPptxAll');if(bPA)bPA.addEventListener('click',function(){hideTools();jbExportPptx(cards.slice(),gameTitle)});
  var btnPNG=document.getElementById('btnExportPNG');
  if(btnPNG)btnPNG.addEventListener('click',function(){exportPNG()});
  var btnPS=document.getElementById('btnPlaySheet');
  if(btnPS)btnPS.addEventListener('click',function(){var m=document.getElementById('toolsMenu');if(m)m.style.display='none';openPlaySheet()});

  var btnC2P=document.getElementById('btnCardToPlaybook');
  if(btnC2P)btnC2P.addEventListener('click',function(){var m=document.getElementById('toolsMenu');if(m)m.style.display='none';cardToPlaybook()});
  var btnTC=document.getElementById('btnTeachingCard');
  if(btnTC)btnTC.addEventListener('click',function(){var m=document.getElementById('toolsMenu');if(m)m.style.display='none';openTeachingCard()});
  var btnShare=document.getElementById('btnShare');
  if(btnShare)btnShare.addEventListener('click',function(){shareToPlayers()});

  // Branding modal
  var btnBranding=document.getElementById('btnBranding');
  var brandingModal=document.getElementById('brandingModal');
  if(brandingModal){
    if(btnBranding)btnBranding.addEventListener('click',function(){brandingModal.style.display='flex'});
    document.getElementById('brandingClose').addEventListener('click',function(){brandingModal.style.display='none'});
    brandingModal.addEventListener('click',function(e){if(e.target===brandingModal)brandingModal.style.display='none'});
    var brandColor=document.getElementById('brandColor');
    var brandColorHex=document.getElementById('brandColorHex');
    brandColor.addEventListener('input',function(){brandColorHex.textContent=this.value});
    var pendingLogo; // undefined = unchanged, '' = removed, data URL = new upload
    var brandFile=document.getElementById('brandLogoFile'),brandPrev=document.getElementById('brandLogoPrev');
    if(brandFile)brandFile.addEventListener('change',function(){
      var f=this.files&&this.files[0];if(!f)return;
      shrinkLogo(f).then(function(d){pendingLogo=d;if(brandPrev){brandPrev.src=d;brandPrev.style.display=''}})
        .catch(function(){alert('That picture could not be read. Try a PNG or JPG.')});
    });
    var brandRm=document.getElementById('brandLogoRemove');
    if(brandRm)brandRm.addEventListener('click',function(){pendingLogo='';var u=document.getElementById('brandLogoUrl').value.trim();if(brandPrev){if(u)brandPrev.src=u;else brandPrev.style.display='none'}this.textContent='Removed. Save to keep this.'});
    document.getElementById('brandingSave').addEventListener('click',function(){
      teamBranding.teamName=document.getElementById('brandTeamName').value.trim();
      teamBranding.logoUrl=document.getElementById('brandLogoUrl').value.trim();
      teamBranding.primaryColor=document.getElementById('brandColor').value;
      if(pendingLogo!==undefined)teamBranding.logoData=pendingLogo;
      psBrandCache=null;
      saveBranding();
      brandingModal.style.display='none';
      render();
    });
  }

  // Playbook tab (playbook.js)
  var btnPlaybookTab=document.getElementById('btnPlaybookTab');
  if(btnPlaybookTab)btnPlaybookTab.addEventListener('click',function(){if(window.JBPlaybook)window.JBPlaybook.open()});
  // PDF Library modal (was "Playbooks")
  var btnPlaybooks=document.getElementById('btnPlaybooks');
  var playbooksModal=document.getElementById('playbooksModal');
  if(playbooksModal){ // (the PDF Library button is gone; this block also wires the rest of the top bar)
    if(btnPlaybooks)btnPlaybooks.addEventListener('click',function(){playbooksModal.style.display='flex'});

  // Perspective toggle
  var btnVD=document.getElementById('btnViewDef');
  if(btnVD)btnVD.addEventListener('click',function(){if(viewPerspective!=='def'){viewPerspective='def';selPlayer=null;render()}});
  var btnVO=document.getElementById('btnViewOff');
  if(btnVO)btnVO.addEventListener('click',function(){if(viewPerspective!=='off'){viewPerspective='off';selPlayer=null;render()}});
  // Tools dropdown (topbar) — toggle, close on outside tap or after any item action
  // Dark field: a display-only theme for the editor (prints and exports stay white).
  var btnDarkField=document.getElementById('btnDarkField');
  function jbApplyDark(on){
    document.body.classList.toggle('jb-dark-field',!!on);
    if(btnDarkField){btnDarkField.setAttribute('aria-pressed',on?'true':'false');btnDarkField.classList.toggle('active',!!on)}
  }
  var jbDarkOn=false;try{jbDarkOn=localStorage.getItem('jbDarkField')==='1'}catch(e){}
  jbApplyDark(jbDarkOn);
  if(btnDarkField){btnDarkField.addEventListener('click',function(){
    jbDarkOn=!jbDarkOn;try{localStorage.setItem('jbDarkField',jbDarkOn?'1':'0')}catch(e){}
    jbApplyDark(jbDarkOn);
    if(typeof jbTrack==='function')jbTrack('dark_field_toggled',{on:jbDarkOn});
  })}
  var btnRouteEditor=document.getElementById('btnRouteEditor');
  if(btnRouteEditor)btnRouteEditor.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';reOpen({})});
  var btnSchemeBuilder=document.getElementById('btnSchemeBuilder');
  if(btnSchemeBuilder)btnSchemeBuilder.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';sbOpen({card:true})});

  var jbMenus=[].slice.call(document.querySelectorAll('.v2-menu')),jbCloseMenus=function(except){jbMenus.forEach(function(m){if(m!==except){m.style.display='none'}});
    document.querySelectorAll('[data-menu]').forEach(function(b){b.setAttribute('aria-expanded',String(!!except&&b.getAttribute('data-menu')===(except.id||'').replace(/^menu/,'')))});
    var sc=document.getElementById('pptxScope');if(sc&&!except)sc.style.display='none'};
  document.querySelectorAll('[data-menu]').forEach(function(btn){var m=document.getElementById('menu'+btn.getAttribute('data-menu'));if(!m)return;
    btn.addEventListener('click',function(e){e.stopPropagation();var open=m.style.display==='none';jbCloseMenus(open?m:null);m.style.display=open?'block':'none';
      if(open){var f=m.querySelector('button');if(f&&e.detail===0)f.focus()}});
    m.addEventListener('click',function(e){var t=e.target.closest('button');if(t&&!t.hasAttribute('data-keepopen'))setTimeout(function(){if(document.body.contains(m))jbCloseMenus(null)},0)});
    m.addEventListener('keydown',function(e){if(e.key==='Escape'){e.stopPropagation();jbCloseMenus(null);btn.focus();return}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();var it=[].slice.call(m.querySelectorAll('button')).filter(function(x){return x.offsetParent}),i=it.indexOf(document.activeElement);var n=it[(i+(e.key==='ArrowDown'?1:it.length-1))%it.length];if(n)n.focus()}})});
  if(!window._jbMenuDoc){window._jbMenuDoc=1;document.addEventListener('pointerdown',function(e){if(!e.target.closest('.v2-menu-wrap'))document.querySelectorAll('.v2-menu').forEach(function(m){m.style.display='none'})})}
  var bPx=document.getElementById('btnPptx'),pxS=document.getElementById('pptxScope');
  if(bPx&&pxS)bPx.addEventListener('click',function(){var o=pxS.style.display==='none';pxS.style.display=o?'flex':'none';bPx.setAttribute('aria-expanded',String(o));if(o){var c=pxS.querySelector('button');if(c)c.focus()}});
  var bPO=document.getElementById('btnPlaybookOpen');if(bPO)bPO.addEventListener('click',function(){var t=document.getElementById('btnPlaybookTab');if(t)t.click()});

  // Play Designer notes
  var pdFN=document.getElementById('pdFrontNotes');
  if(pdFN)pdFN.addEventListener('input',function(){card.frontNotes=this.value});
  var pdCN=document.getElementById('pdCoverageNotes');
  if(pdCN)pdCN.addEventListener('input',function(){card.coverageNotes=this.value});
  var pdFT=document.getElementById('pdFrontTitle');
  if(pdFT)pdFT.addEventListener('blur',function(){card.frontTitle=this.textContent.trim()||'FRONTS: ADJUSTMENTS / STUNTS'});
  var pdCT=document.getElementById('pdCovTitle');
  if(pdCT)pdCT.addEventListener('blur',function(){card.covTitle=this.textContent.trim()||'COVERAGE DETAILS'});
    document.getElementById('playbooksClose').addEventListener('click',function(){playbooksModal.style.display='none'});
    playbooksModal.addEventListener('click',function(e){if(e.target===playbooksModal)playbooksModal.style.display='none'});
    // Upload button
    var pbUploadBtn=document.getElementById('pbUploadBtn');
    var pbUploadFile=document.getElementById('pbUploadFile');
    pbUploadBtn.addEventListener('click',function(){pbUploadFile.click()});
    pbUploadFile.addEventListener('change',async function(){
      if(!this.files.length)return;
      if(!supabase||!currentUser){document.getElementById('pbUploadStatus').textContent='Sign up to unlock uploads';return}
      var status=document.getElementById('pbUploadStatus');
      pbUploadBtn.disabled=true;
      for(var fi=0;fi<this.files.length;fi++){
        var file=this.files[fi];
        status.textContent='Generating thumbnail '+(fi+1)+'/'+this.files.length+'...';
        var thumb=await pdfThumbnail(file);
        status.textContent='Uploading '+(fi+1)+'/'+this.files.length+': '+file.name+'...';
        var storagePath=currentUser.id+'/playbooks/'+Date.now()+'_'+file.name;
        var upRes=await supabase.storage.from('playbooks').upload(storagePath,file,{contentType:'application/pdf',upsert:true});
        if(!upRes.error){
          userPlaybooks.push({name:file.name.replace(/\.pdf$/i,''),path:storagePath,thumb:thumb});
          savePlaybooks();
        }else{
          status.textContent='Upload failed: '+upRes.error.message;
        }
      }
      status.textContent='Done!';
      pbUploadFile.value='';
      playbooksModal.style.display='none';
      render();
      updateActiveShareMeta();
    });
    // Delete buttons
    var delBtns=document.querySelectorAll('.pb-del-btn');
    for(var di=0;di<delBtns.length;di++){
      (function(btn){
        btn.addEventListener('click',async function(){
          var idx=parseInt(btn.getAttribute('data-pbidx'));
          var pb=userPlaybooks[idx];
          if(!pb)return;
          if(!confirm('Delete "'+pb.name+'"?'))return;
          // Delete from Supabase storage
          if(supabase&&currentUser&&pb.path){
            await supabase.storage.from('playbooks').remove([pb.path]);
          }
          userPlaybooks.splice(idx,1);
          savePlaybooks();
          playbooksModal.style.display='none';
          render();
          updateActiveShareMeta();
        });
      })(delBtns[di]);
    }

    // Glossary upload
    var glossaryUploadBtn=document.getElementById('glossaryUploadBtn');
    var glossaryFile=document.getElementById('glossaryFile');
    if(glossaryUploadBtn&&glossaryFile){
      glossaryUploadBtn.addEventListener('click',function(){glossaryFile.click()});
      glossaryFile.addEventListener('change',async function(){
        if(!this.files.length)return;
        if(!supabase||!currentUser){document.getElementById('glossaryStatus').textContent='Sign up to unlock uploads';return}
        var file=this.files[0];
        var status=document.getElementById('glossaryStatus');
        status.textContent='Uploading glossary...';
        var thumb=await pdfThumbnail(file);
        var storagePath=currentUser.id+'/glossary/'+Date.now()+'_'+file.name;
        var upRes=await supabase.storage.from('playbooks').upload(storagePath,file,{contentType:'application/pdf',upsert:true});
        if(!upRes.error){
          glossaryPdf={name:file.name.replace(/\.pdf$/i,''),path:storagePath,thumb:thumb};
          saveGlossary();
          playbooksModal.style.display='none';
          render();
          updateActiveShareMeta();
        }else{
          status.textContent='Upload failed: '+upRes.error.message;
        }
      });
    }
    // Glossary delete
    var glossaryDel=document.getElementById('glossaryDel');
    if(glossaryDel){
      glossaryDel.addEventListener('click',async function(){
        if(!confirm('Remove glossary?'))return;
        if(supabase&&currentUser&&glossaryPdf&&glossaryPdf.path){
          await supabase.storage.from('playbooks').remove([glossaryPdf.path]);
        }
        glossaryPdf=null;
        saveGlossary();
        playbooksModal.style.display='none';
        render();
        updateActiveShareMeta();
      });
    }
  }

  // Scouting Reports modal
  var btnReports=document.getElementById('btnReports');
  var reportsModal=document.getElementById('reportsModal');
  if(reportsModal){
    if(btnReports)btnReports.addEventListener('click',function(){reportsModal.style.display='flex'});
    document.getElementById('reportsClose').addEventListener('click',function(){reportsModal.style.display='none'});
    reportsModal.addEventListener('click',function(e){if(e.target===reportsModal)reportsModal.style.display='none'});
    // Upload
    var srUploadBtn=document.getElementById('srUploadBtn');
    var srUploadFile=document.getElementById('srUploadFile');
    srUploadBtn.addEventListener('click',function(){srUploadFile.click()});
    srUploadFile.addEventListener('change',async function(){
      if(!this.files.length)return;
      if(!supabase||!currentUser){document.getElementById('srUploadStatus').textContent='Sign up to unlock uploads';return}
      var status=document.getElementById('srUploadStatus');
      var sr=getScoutReports();
      for(var fi=0;fi<this.files.length;fi++){
        var file=this.files[fi];
        status.textContent='Uploading '+(fi+1)+'/'+this.files.length+'...';
        var thumb=await pdfThumbnail(file);
        var storagePath=currentUser.id+'/reports/'+Date.now()+'_'+file.name;
        var upRes=await supabase.storage.from('playbooks').upload(storagePath,file,{contentType:'application/pdf',upsert:true});
        if(!upRes.error){
          sr.push({name:file.name.replace(/\.pdf$/i,''),path:storagePath,thumb:thumb});
        }else{
          status.textContent='Upload failed: '+upRes.error.message;
        }
      }
      status.textContent='Done!';
      srUploadFile.value='';
      autoSave();
      reportsModal.style.display='none';
      render();
      updateActiveShareMeta();
    });
    // Delete buttons
    var srDelBtns=document.querySelectorAll('.sr-del-btn');
    for(var sdi=0;sdi<srDelBtns.length;sdi++){
      (function(btn){
        btn.addEventListener('click',async function(){
          var idx=parseInt(btn.getAttribute('data-sridx'));
          var sr=getScoutReports();
          var rpt=sr[idx];
          if(!rpt)return;
          if(!confirm('Delete "'+rpt.name+'"?'))return;
          if(supabase&&currentUser&&rpt.path){
            await supabase.storage.from('playbooks').remove([rpt.path]);
          }
          sr.splice(idx,1);
          autoSave();
          reportsModal.style.display='none';
          render();
          updateActiveShareMeta();
        });
      })(srDelBtns[sdi]);
    }
  }

  // Help modal
  var btnWN=document.getElementById('btnWhatsNew'),wnModal=document.getElementById('wnModal'),wnDot=document.getElementById('wnDot');
  if(btnWN&&wnModal){
    var wnSeen='';try{wnSeen=localStorage.getItem('jbWnSeen')||''}catch(e){}
    if(wnDot)wnDot.hidden=(wnSeen===JB_WHATS_NEW[0].id);
    btnWN.addEventListener('click',function(){wnModal.style.display='flex';try{localStorage.setItem('jbWnSeen',JB_WHATS_NEW[0].id)}catch(e){}if(wnDot)wnDot.hidden=true;if(typeof jbTrack==='function')jbTrack('whats_new_opened',{})});
    document.getElementById('wnClose').addEventListener('click',function(){wnModal.style.display='none'});
    wnModal.addEventListener('click',function(e){if(e.target===wnModal)wnModal.style.display='none'});
  }
  var btnHelp=document.getElementById('btnHelp');
  var helpModal=document.getElementById('helpModal');
  if(btnHelp&&helpModal){
    btnHelp.addEventListener('click',function(){helpModal.style.display='flex';var hsI=document.getElementById('helpSearch');if(hsI&&!('ontouchstart' in window))setTimeout(function(){hsI.focus()},30)});
    jbHelpWire();
    document.getElementById('helpClose').addEventListener('click',function(){helpModal.style.display='none'});
    helpModal.addEventListener('click',function(e){if(e.target===helpModal)helpModal.style.display='none'});
  }

  var btnAccount=document.getElementById('btnAccount');
  if(btnAccount)btnAccount.addEventListener('click',function(){openAccount(false)});
  var btnRewards=document.getElementById('btnRewards');if(btnRewards)btnRewards.addEventListener('click',openRewards);
  var jbBB=document.getElementById('jbBannerBtn');
  if(jbBB)jbBB.addEventListener('click',function(){if(jbAccess&&jbAccess.status==='past_due'&&jbAccess.role==='owner')jbBilling({action:'portal'},jbBB,null);else openAccount(true)});
  var btnSignOut=document.getElementById('btnSignOut');
  if(btnSignOut)btnSignOut.addEventListener('click',function(){signOut()});
  var btnExitDemo=document.getElementById('btnExitDemo');
  if(btnExitDemo)btnExitDemo.addEventListener('click',function(){exitDemoToAuth()});
  var demoBannerBtn=document.getElementById('demoBannerSignUp');
  if(demoBannerBtn)demoBannerBtn.addEventListener('click',function(){exitDemoToAuth()});

  // ===== SAVED PLAYS =====
  var btnSavePlay=document.getElementById('btnSavePlay');
  if(btnSavePlay)btnSavePlay.addEventListener('click',function(){
    var card=cards[activeIdx];
    var defName=card.play||'Untitled Play';
    jbAsk({title:'Save play',label:'Play name',value:defName,ok:'Save play',hint:'Saved plays can be loaded onto any card later.'}).then(function(name){
    if(!name)return;
    // Deep copy the card data
    var playData=JSON.parse(JSON.stringify(card));
    delete playData.id; // Remove card-specific id
    savedPlays.push({name:name,data:playData,savedAt:Date.now()});
    savePresets();
    render();showToast('Saved play "'+name+'"');
    });
  });
  var savedPlayBtns=document.querySelectorAll('#btnSavedPlays,[data-open-saved-plays]');
  var savedPlaysModal=document.getElementById('savedPlaysModal');
  if(savedPlayBtns.length&&savedPlaysModal){
    for(var spbi=0;spbi<savedPlayBtns.length;spbi++){
      savedPlayBtns[spbi].addEventListener('click',function(){savedPlaysModal.style.display='flex'});
    }
    document.getElementById('savedPlaysClose').addEventListener('click',function(){savedPlaysModal.style.display='none'});
    savedPlaysModal.addEventListener('click',function(e){if(e.target===savedPlaysModal)savedPlaysModal.style.display='none'});
    // Load play
    var spLoadBtns=document.querySelectorAll('[data-spload]');
    for(var sli=0;sli<spLoadBtns.length;sli++){
      (function(btn){
        btn.addEventListener('click',function(e){
          if(e.target.hasAttribute('data-spdel'))return; // Don't load when clicking delete
          var idx=parseInt(btn.getAttribute('data-spload'));
          var sp=savedPlays[idx];
          if(!sp||!sp.data)return;
          pushUndo();
          var newCard=JSON.parse(JSON.stringify(sp.data));
          newCard.id=nid++;
          cards.push(newCard);
          activeIdx=cards.length-1;
          selPlayer=null;selTextBox=null;selLine=null;
          savedPlaysModal.style.display='none';
          autoSave();
          render();
        });
      })(spLoadBtns[sli]);
    }
    // Delete saved play
    var spDelBtns=document.querySelectorAll('[data-spdel]');
    for(var sdi2=0;sdi2<spDelBtns.length;sdi2++){
      (function(btn){
        btn.addEventListener('click',function(e){
          e.stopPropagation();
          var idx=parseInt(btn.getAttribute('data-spdel'));
          if(!confirm('Delete saved play "'+savedPlays[idx].name+'"?'))return;
          savedPlays.splice(idx,1);
          savePresets();
          savedPlaysModal.style.display='none';
          render();
        });
      })(spDelBtns[sdi2]);
    }
  }

  // ===== PRESET BINDINGS =====
  // Save Offensive Formation
  document.querySelectorAll('[data-addp]').forEach(function(b){b.addEventListener('click',function(){
    var card=cards[activeIdx],isDef=b.getAttribute('data-addp')==='d';pushUndo();
    var k=jbAddPlayer(card,isDef);selPlayer=k;selSide=isDef?'def':'off';popupCat='label';render();
  })});
  document.querySelectorAll('[data-restorep]').forEach(function(b){b.addEventListener('click',function(){
    var card=cards[activeIdx],pfx=b.getAttribute('data-restorep')==='d'?'d_':'o_';pushUndo();
    Object.keys(card.hideP||{}).forEach(function(k){if(k.indexOf(pfx)===0)delete card.hideP[k]});render();
  })});
  var btnSaveOff=document.getElementById('btnSaveOff');
  if(btnSaveOff)btnSaveOff.addEventListener('click',function(){
    var nameEl=document.getElementById('offPName');
    var name=nameEl?nameEl.value.trim():'';
    if(!name){alert('Enter a preset name');return}
    var card=cards[activeIdx];
    // Capture current offensive positions
    var oPlayers=getOffPlayers(card);
    var posData={};
    var ks=Object.keys(oPlayers);
    for(var i=0;i<ks.length;i++){posData[ks[i]]={x:oPlayers[ks[i]].x,y:oPlayers[ks[i]].y}}
    // Save custom labels and colors for offensive players
    var clData={};
    for(var i=0;i<ks.length;i++){if(card.cl[ks[i]])clData[ks[i]]=card.cl[ks[i]]}
    if(card.cl._pc){var pcData={};for(var i=0;i<ks.length;i++){if(card.cl._pc[ks[i]])pcData[ks[i]]=card.cl._pc[ks[i]]}if(Object.keys(pcData).length)clData._pc=pcData}
    var hideO=Object.keys(card.hideP||{}).filter(function(k){return k.indexOf('o_')===0});
    offPresets.push({name:name,data:{fk:card.fk,opos:posData,cl:clData,xOff:card.xOff&&Object.keys(card.xOff).length?JSON.parse(JSON.stringify(card.xOff)):undefined,hide:hideO.length?hideO:undefined}});
    savePresets();render();
  });

  // Load Offensive Formation
  var loadOffs=document.querySelectorAll('[data-loadoff]');
  for(var loi=0;loi<loadOffs.length;loi++){
    loadOffs[loi].addEventListener('click',(function(idx){return function(){
      var p=offPresets[idx];if(!p)return;
      var card=cards[activeIdx];
      card.fk=p.data.fk;
      card._offPreset=idx;jbPresetPlayers(card,p.data,false);
      if(appMode==='playdesign'){card.pdOpos=scoutToPdPos(JSON.parse(JSON.stringify(p.data.opos)),true)}
      else{card.opos=JSON.parse(JSON.stringify(p.data.opos))}
      applyPresetCl(card,p.data.cl);
      card.mir=false;
      selPlayer=null;render();
    }})(parseInt(loadOffs[loi].getAttribute('data-loadoff'))));
  }

  // Reorder saved formations and fronts (up / down arrows)
  var movePs=document.querySelectorAll('[data-movepreset]');
  for(var mpi=0;mpi<movePs.length;mpi++){
    movePs[mpi].addEventListener('click',function(){
      movePreset(this.getAttribute('data-movepreset'),parseInt(this.getAttribute('data-idx')),parseInt(this.getAttribute('data-dir')));
    });
  }

  // Delete Offensive Preset
  var delOffs=document.querySelectorAll('[data-deloff]');
  for(var doi=0;doi<delOffs.length;doi++){
    delOffs[doi].addEventListener('click',(function(idx){return function(){
      deletePreset('off',idx);
    }})(parseInt(delOffs[doi].getAttribute('data-deloff'))));
  }

  // Save Defensive Front
  var btnSaveDef=document.getElementById('btnSaveDef');
  if(btnSaveDef)btnSaveDef.addEventListener('click',function(){
    var nameEl=document.getElementById('defPName');
    var name=nameEl?nameEl.value.trim():'';
    if(!name){alert('Enter a preset name');return}
    var card=cards[activeIdx];
    var dPlayers=getDefPlayers(card);
    var posData={};
    var ks=Object.keys(dPlayers);
    for(var i=0;i<ks.length;i++){posData[ks[i]]={x:dPlayers[ks[i]].x,y:dPlayers[ks[i]].y,l:dPlayers[ks[i]].l,side:dPlayers[ks[i]].side}}
    // Save custom labels and colors for defensive players
    var clData={};
    for(var i=0;i<ks.length;i++){if(card.cl[ks[i]])clData[ks[i]]=card.cl[ks[i]]}
    if(card.cl._dc){var dcData={};for(var i=0;i<ks.length;i++){if(card.cl._dc[ks[i]])dcData[ks[i]]=card.cl._dc[ks[i]]}if(Object.keys(dcData).length)clData._dc=dcData}
    var hideD=Object.keys(card.hideP||{}).filter(function(k){return k.indexOf('d_')===0});
    defPresets.push({name:name,data:{dfk:card.dfk,dpos:posData,cl:clData,xDef:card.xDef&&Object.keys(card.xDef).length?JSON.parse(JSON.stringify(card.xDef)):undefined,hide:hideD.length?hideD:undefined}});
    savePresets();render();
  });

  // Load Defensive Front
  var loadDefs=document.querySelectorAll('[data-loaddef]');
  for(var ldi=0;ldi<loadDefs.length;ldi++){
    loadDefs[ldi].addEventListener('click',(function(idx){return function(){
      var p=defPresets[idx];if(!p)return;
      var card=cards[activeIdx];
      card.dfk=p.data.dfk;
      card._defPreset=idx;jbPresetPlayers(card,p.data,true);
      if(appMode==='playdesign'){card.pdDpos=scoutToPdPos(JSON.parse(JSON.stringify(p.data.dpos)),false)}
      else{card.dpos=JSON.parse(JSON.stringify(p.data.dpos))}
      applyPresetCl(card,p.data.cl);
      selPlayer=null;render();
    }})(parseInt(loadDefs[ldi].getAttribute('data-loaddef'))));
  }

  // Delete Defensive Preset
  var delDefs=document.querySelectorAll('[data-deldef]');
  for(var ddi=0;ddi<delDefs.length;ddi++){
    delDefs[ddi].addEventListener('click',(function(idx){return function(){
      deletePreset('def',idx);
    }})(parseInt(delDefs[ddi].getAttribute('data-deldef'))));
  }

  // Save Route Combo
  var btnSaveRoute=document.getElementById('btnSaveRoute');
  if(btnSaveRoute)btnSaveRoute.addEventListener('click',function(){
    var nameEl=document.getElementById('routePName');
    var name=nameEl?nameEl.value.trim():'';
    if(!name){alert('Enter a preset name');return}
    var card=cards[activeIdx];
    if(!card.asgn||Object.keys(card.asgn).length===0){alert('No routes assigned to save');return}
    routePresets.push({name:name,data:{asgn:JSON.parse(JSON.stringify(card.asgn)),routePts:JSON.parse(JSON.stringify(card.routePts||{}))}});
    savePresets();render();
  });

  // Load Route Combo
  var loadRoutes=document.querySelectorAll('[data-loadroute]');
  for(var lri=0;lri<loadRoutes.length;lri++){
    loadRoutes[lri].addEventListener('click',(function(idx){return function(){
      var p=routePresets[idx];if(!p)return;
      var card=cards[activeIdx];
      card.asgn=JSON.parse(JSON.stringify(p.data.asgn));
      if(p.data.routePts)card.routePts=JSON.parse(JSON.stringify(p.data.routePts));
      render();
    }})(parseInt(loadRoutes[lri].getAttribute('data-loadroute'))));
  }

  // Delete Route Preset
  var delRoutes=document.querySelectorAll('[data-delroute]');
  for(var dri=0;dri<delRoutes.length;dri++){
    delRoutes[dri].addEventListener('click',(function(idx){return function(){
      routePresets.splice(idx,1);savePresets();render();
    }})(parseInt(delRoutes[dri].getAttribute('data-delroute'))));
  }

  // Save Custom Route (single player route as reusable preset)
  var btnSaveCR=document.getElementById('btnSaveCR');
  if(btnSaveCR)btnSaveCR.addEventListener('click',function(){
    var nameEl=document.getElementById('crName');
    var name=nameEl?nameEl.value.trim():'';
    if(!name){alert('Enter a route name');return}
    var card=cards[activeIdx];
    if(!selPlayer||!card.routePts||!card.routePts[selPlayer]||card.routePts[selPlayer].length<2)return;
    var pts=card.routePts[selPlayer];
    var startPt=pts[0];
    // Store as relative offsets from player position
    var offsets=[];
    for(var oi=1;oi<pts.length;oi++){
      offsets.push([pts[oi].x-pts[oi-1].x, pts[oi].y-pts[oi-1].y]);
    }
    var isRight=startPt.x>CX;
    var ra=card.asgn[selPlayer];
    var rtype=(ra&&ROUTES[ra])?ROUTES[ra].t:'pass';
    customRoutes.push({name:name,offsets:offsets,wasRight:isRight,type:rtype});
    rebuildCustomRoutes();
    savePresets();render();
  });

  // Delete Custom Route
  var delCRs=document.querySelectorAll('[data-delcr]');
  for(var dcri=0;dcri<delCRs.length;dcri++){
    delCRs[dcri].addEventListener('click',(function(idx){return function(){
      customRoutes.splice(idx,1);rebuildCustomRoutes();savePresets();render();
    }})(parseInt(delCRs[dcri].getAttribute('data-delcr'))));
  }

  // === READ NUMBERS TOOL ===
  var tbRead=document.getElementById('tbRead');
  if(tbRead)tbRead.addEventListener('click',function(){
    var on=readMode&&!textMode&&!drawMode&&!eraserMode&&!shapeMode&&!lineMode&&!selectMode;
    if(on){readMode=false}else{readMode=true;textMode=false;drawMode=false;eraserMode=false;shapeMode=false;lineMode=false;selectMode=false;commitStraightLine()}
    selPlayer=null;render();
  });
  // === TEXT TOOL BUTTON ===
  var tbText=document.getElementById('tbText');
  if(tbText)tbText.addEventListener('click',function(){
    if(textMode){textMode=false}else{textMode=true;readMode=false;drawMode=false;eraserMode=false;shapeMode=false;lineMode=false;commitStraightLine()}
    selPlayer=null;render();
  });

  // === QUICK TEXT STAMPS ===
  var qtBtns=document.querySelectorAll('.qt-btn[data-qt]');
  for(var qti=0;qti<qtBtns.length;qti++){
    qtBtns[qti].addEventListener('click',(function(idx){return function(){
      var card=cards[activeIdx];
      var txt=quickTexts[idx];if(!txt)return;
      pushUndo();
      var curTBs=getCurTB(card);
      // Place at center of field, stagger slightly if multiple
      var offsetY=(curTBs.length%5)*20;
      curTBs.push({id:tbNid++,x:CX,y:Math.round(LOS_Y-5*YPX)+offsetY,text:txt,color:'#222',size:12});
      selTextBox=curTBs.length-1;selPlayer=null;
      textMode=true;drawMode=false;eraserMode=false;shapeMode=false;lineMode=false;
      render();
    }})(parseInt(qtBtns[qti].getAttribute('data-qt'))));
  }
  var qtEditBtn=document.getElementById('qtEditBtn');
  if(qtEditBtn)qtEditBtn.addEventListener('click',function(){
    var existing=document.getElementById('qtEditModal');
    if(existing)existing.remove();
    var m=document.createElement('div');m.id='qtEditModal';
    m.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;display:flex;align-items:center;justify-content:center';
    var mh='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:420px;max-width:90vw;box-shadow:0 8px 32px rgba(0,0,0,.25);max-height:80vh;overflow-y:auto">';
    mh+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Edit Quick Texts</span><button id="qtEditClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
    mh+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.5);margin-bottom:12px">Click &times; to remove. Add new terms below.</div>';
    mh+='<div id="qtList" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px">';
    for(var i=0;i<quickTexts.length;i++){
      mh+='<div style="display:flex;align-items:center;gap:2px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:3px;padding:4px 6px 4px 10px;font-family:\'JetBrains Mono\',monospace;font-size:11px;color:#3A3A38"><span>'+esc(quickTexts[i])+'</span><button data-qtdel="'+i+'" style="background:none;border:none;cursor:pointer;color:#999;font-size:14px;padding:0 2px;line-height:1">&times;</button></div>';
    }
    mh+='</div>';
    mh+='<div style="display:flex;gap:6px;margin-bottom:12px"><input id="qtNewInput" type="text" placeholder="Add new text..." style="flex:1;padding:8px 10px;border:1px solid rgba(58,58,56,.15);border-radius:3px;font-family:\'JetBrains Mono\',monospace;font-size:11px"/><button id="qtAddBtn" style="padding:8px 14px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:3px;font-family:\'JetBrains Mono\',monospace;font-size:11px;font-weight:600;cursor:pointer">Add</button></div>';
    mh+='<button id="qtResetBtn" style="padding:6px 12px;background:transparent;border:1px dashed rgba(58,58,56,.2);border-radius:3px;font-family:\'JetBrains Mono\',monospace;font-size:10px;color:rgba(58,58,56,.4);cursor:pointer">Reset to Defaults</button>';
    mh+='</div>';
    m.innerHTML=mh;
    document.body.appendChild(m);
    document.getElementById('qtEditClose').addEventListener('click',function(){m.remove()});
    m.addEventListener('click',function(e){if(e.target===m)m.remove()});
    // Delete buttons
    var delBtns=m.querySelectorAll('[data-qtdel]');
    for(var di=0;di<delBtns.length;di++){
      delBtns[di].addEventListener('click',(function(idx){return function(){
        quickTexts.splice(idx,1);saveQuickTexts();m.remove();render();
      }})(parseInt(delBtns[di].getAttribute('data-qtdel'))));
    }
    // Add button
    var addFn=function(){
      var inp=document.getElementById('qtNewInput');
      var val=inp.value.trim();
      if(!val)return;
      quickTexts.push(val);saveQuickTexts();
      inp.value='';m.remove();render();
    };
    document.getElementById('qtAddBtn').addEventListener('click',addFn);
    document.getElementById('qtNewInput').addEventListener('keydown',function(e){if(e.key==='Enter')addFn()});
    // Reset to defaults
    document.getElementById('qtResetBtn').addEventListener('click',function(){
      if(!confirm('Reset to default quick texts?'))return;
      quickTexts=DEFAULT_QUICK_TEXTS.slice();saveQuickTexts();m.remove();render();
    });
  });

  // === ZONE TOOL ===
  var tbZone=document.getElementById('tbZone');
  if(tbZone)tbZone.addEventListener('click',function(){
    if(isZoneMode(shapeMode)){shapeMode=false}else{shapeMode=lastZoneShape;drawMode=false;eraserMode=false;textMode=false;lineMode=false;selectMode=false;commitStraightLine()}
    selPlayer=null;selTextBox=null;render();
  });
  document.querySelectorAll('[data-zshape]').forEach(function(b){b.addEventListener('click',function(){shapeMode=lastZoneShape=this.getAttribute('data-zshape');render()})});
  document.querySelectorAll('[data-zcolor]').forEach(function(b){b.addEventListener('click',function(){zoneColor=this.getAttribute('data-zcolor');render()})});
  document.querySelectorAll('[data-zset]').forEach(function(b){b.addEventListener('click',function(){
    var zl=getCurLines(cards[activeIdx])[selLine];if(!zl)return;pushUndo();zl.color=zoneColor=this.getAttribute('data-zset');render()})});
  var btnDupZone=document.getElementById('btnDupZone');
  if(btnDupZone)btnDupZone.addEventListener('click',function(){
    var zls=getCurLines(cards[activeIdx]),zl=zls[selLine];if(!zl)return;pushUndo();
    var cp=JSON.parse(JSON.stringify(zl));cp.x1+=16;cp.x2+=16;cp.y1+=16;cp.y2+=16;zls.push(cp);selLine=zls.length-1;render()});
  var btnDelZone=document.getElementById('btnDelZone');
  if(btnDelZone)btnDelZone.addEventListener('click',function(){
    var zls=getCurLines(cards[activeIdx]);if(!zls[selLine])return;pushUndo();zls.splice(selLine,1);selLine=null;render()});

  // === SHAPE TOOL BUTTONS ===
  var tbCircle=document.getElementById('tbCircle');
  if(tbCircle)tbCircle.addEventListener('click',function(){
    if(shapeMode==='circle'){shapeMode=false}else{shapeMode='circle';drawMode=false;eraserMode=false;textMode=false;lineMode=false;commitStraightLine()}
    selPlayer=null;render();
  });
  var tbRect=document.getElementById('tbRect');
  if(tbRect)tbRect.addEventListener('click',function(){
    if(shapeMode==='rect'){shapeMode=false}else{shapeMode='rect';drawMode=false;eraserMode=false;textMode=false;lineMode=false}
    selPlayer=null;render();
  });
  var tbLine=document.getElementById('tbLine');
  if(tbLine)tbLine.addEventListener('click',function(){
    if(lineMode){
      commitStraightLine();
      lineMode=false;
    }else{
      lineMode=true;drawMode=false;eraserMode=false;textMode=false;shapeMode=false;
    }
    selPlayer=null;render();
  });

  // === DBLCLICK on SVG for waypoint removal & text box editing ===
  if(svg)svg.addEventListener('dblclick',function(e){
    // Finish straight line on double-click
    if(lineMode&&currentStraightLine&&currentStraightLine.pts.length>=2){
      // Remove the last point (added by the second click of the double-click)
      if(currentStraightLine.pts.length>2)currentStraightLine.pts.pop();
      commitStraightLine();render();
      e.preventDefault();return;
    }
    var tgt=e.target;
    // Line waypoint removal on double-click
    var lnptDbl=tgt.getAttribute&&tgt.getAttribute('data-lnpt');
    if(lnptDbl){
      var lnpParts=lnptDbl.split('_');
      var lnpLineIdx=parseInt(lnpParts[0]),lnpPtIdx=parseInt(lnpParts[1]);
      var lnpLn=getCurLines(card)[lnpLineIdx];
      if(lnpLn&&lnpLn.pts&&lnpLn.pts.length>2){
        pushUndo();lnpLn.pts.splice(lnpPtIdx,1);render();
      }
      e.preventDefault();return;
    }
    // Waypoint removal
    var wpAttr=tgt.getAttribute&&tgt.getAttribute('data-wp');
    if(wpAttr){
      var parts=wpAttr.split('_');
      var wpIdx=parseInt(parts[parts.length-1]);
      var wpPlayer=parts.slice(0,-1).join('_');
      var wpPts=card.routePts[wpPlayer];
      if(wpPts&&wpPts.length>2&&wpIdx>0){
        wpPts.splice(wpIdx,1);render();
      }
      e.preventDefault();return;
    }
    // Label editing on double-click (inline)
    var dpAttr=tgt.getAttribute&&tgt.getAttribute('data-dp');
    if(dpAttr&&dpAttr.indexOf('t_')===0){
      var lk=dpAttr.substring(2);
      pushUndo();
      if(lk==='play'){
        startInlineEdit('play',card.play||'',function(nv){
          card.play=nv;var pEl=document.getElementById('pI');if(pEl)pEl.value=nv;render();
        });
      }else if(lk==='dd'){
        startInlineEdit('dd',card.dd||'',function(nv){
          card.dd=nv;var dEl=document.getElementById('dI');if(dEl)dEl.value=nv;render();
        });
      }else if(lk==='notes'){
        startInlineEdit('notes',card.notes||'',function(nv){
          card.notes=nv;var nEl=document.getElementById('nI');if(nEl)nEl.value=nv;render();
        });
      }else if(lk==='header'){
        var autoH2='';
        if(appMode==='playdesign'){autoH2=(card._offPreset!=null)?'Preset':'Formation'}
        else{var fn2=(FORMATIONS[card.fk]||{}).name||card.fk;var hn2=HASH_LABELS[card.hash]||card.hash;autoH2=fn2+' · '+hn2}
        startInlineEdit('header',card.headerText||autoH2,function(nv){
          card.headerText=nv;render();
        });
      }else if(lk==='fmhash'){
        selLabel='fmhash';render();
      }else if(lk.indexOf('pn_')===0){
        var pnk2=lk.substring(3);
        startInlineEdit(lk,card.pn[pnk2]||'',function(nv){
          if(nv===''){delete card.pn[pnk2];delete card.lpos[lk];if(card.lsz)delete card.lsz[lk]}
          else{card.pn[pnk2]=nv}
          render();
        });
      }
      e.preventDefault();return;
    }
    // Text box editing (inline) — check data-tb attr OR currently selected text box
    var tbAttr=tgt.getAttribute&&tgt.getAttribute('data-tb');
    var tbIdx=(tbAttr!==null&&tbAttr!==undefined)?parseInt(tbAttr):selTextBox;
    if(tbIdx!==null&&tbIdx!==undefined){
      var dblTBs=getCurTB(card);
      var tb=dblTBs[tbIdx];
      if(tb){
        startInlineEditMulti(String(tbIdx),tb.text,function(nv){
          if(nv===''){getCurTB(card).splice(tbIdx,1);selTextBox=null}
          else{tb.text=nv}
          render();
        });
      }
      e.preventDefault();return;
    }
  });

  // === PLAYER COLOR BUTTONS ===
  var pcBtns=document.querySelectorAll('[data-pc]');
  for(var pcbi=0;pcbi<pcBtns.length;pcbi++){
    pcBtns[pcbi].addEventListener('click',(function(col){return function(){
      if(!selPlayer)return;
      if(!card.cl._pc)card.cl._pc={};
      if(col)card.cl._pc[selPlayer]=col;
      else delete card.cl._pc[selPlayer];
      render();
    }})(pcBtns[pcbi].getAttribute('data-pc')));
  }
  var dcBtns=document.querySelectorAll('[data-dc]');
  for(var dcbi=0;dcbi<dcBtns.length;dcbi++){
    dcBtns[dcbi].addEventListener('click',(function(col){return function(){
      if(!selPlayer)return;
      if(!card.cl._dc)card.cl._dc={};
      if(col)card.cl._dc[selPlayer]=col;
      else delete card.cl._dc[selPlayer];
      render();
    }})(dcBtns[dcbi].getAttribute('data-dc')));
  }
  // === OL/C DEFENDER SHADE BUTTONS ===
  var shBtns=document.querySelectorAll('.shade-btn[data-shade]');
  for(var sbi=0;sbi<shBtns.length;sbi++){
    shBtns[sbi].addEventListener('click',(function(sv){return function(){
      if(!selPlayer)return;
      pushUndo();
      if(!card.olShade)card.olShade={};
      if(sv)card.olShade[selPlayer]=sv;
      else delete card.olShade[selPlayer];
      render();
    }})(shBtns[sbi].getAttribute('data-shade')));
  }

  // === TAG TOGGLE BUTTONS ===
  var tagBtns=document.querySelectorAll('.tag-btn');
  for(var tbi=0;tbi<tagBtns.length;tbi++){
    tagBtns[tbi].addEventListener('click',(function(tag){return function(){
      if(!card.tags)card.tags=[];
      var idx=card.tags.indexOf(tag);
      if(idx>=0)card.tags.splice(idx,1);
      else card.tags.push(tag);
      render();
    }})(tagBtns[tbi].getAttribute('data-tag')));
  }

  // === TAG FILTER BUTTONS ===
  var tfBtns=document.querySelectorAll('.tf-btn');
  for(var tfi=0;tfi<tfBtns.length;tfi++){
    tfBtns[tfi].addEventListener('click',(function(tf){return function(){
      if(tf==='all')activeTagFilter=null;
      else activeTagFilter=(activeTagFilter===tf)?null:tf;
      render();
    }})(tfBtns[tfi].getAttribute('data-tf')));
  }

  // === SCRIPT MODE TOGGLE ===
  var btnScript=document.getElementById('btnScript');
  if(btnScript)btnScript.addEventListener('click',function(){scriptMode=!scriptMode;render()});

  // === SCRIPT: Add current card ===
  var btnAddScript=document.getElementById('btnAddScript');
  if(btnAddScript)btnAddScript.addEventListener('click',function(){
    var periodSel=document.getElementById('scriptPeriod');
    var period=periodSel?periodSel.value:PERIODS[0];
    practiceScript.push({cardId:card.id,period:period});
    saveScript();render();
  });

  // === SCRIPT: Delete items ===
  var sdelBtns=document.querySelectorAll('[data-sdel]');
  for(var sdi=0;sdi<sdelBtns.length;sdi++){
    sdelBtns[sdi].addEventListener('click',(function(idx){return function(e){
      e.stopPropagation();
      practiceScript.splice(idx,1);saveScript();render();
    }})(parseInt(sdelBtns[sdi].getAttribute('data-sdel'))));
  }

  // === SCRIPT: Drag reorder ===
  var sitems=document.querySelectorAll('.script-item');
  for(var sii=0;sii<sitems.length;sii++){
    (function(el,idx){
      el.addEventListener('dragstart',function(e){scriptDragIdx=idx;e.dataTransfer.effectAllowed='move'});
      el.addEventListener('dragover',function(e){e.preventDefault();el.classList.add('drag-over')});
      el.addEventListener('dragleave',function(){el.classList.remove('drag-over')});
      el.addEventListener('drop',function(e){
        e.preventDefault();el.classList.remove('drag-over');
        if(scriptDragIdx!==null&&scriptDragIdx!==idx){
          var item=practiceScript.splice(scriptDragIdx,1)[0];
          practiceScript.splice(idx,0,item);
          scriptDragIdx=null;saveScript();render();
        }
      });
    })(sitems[sii],parseInt(sitems[sii].getAttribute('data-si')));
  }

  // === SCRIPT: Print ===
  var btnPrintScript=document.getElementById('btnPrintScript');
  if(btnPrintScript)btnPrintScript.addEventListener('click',function(){exportScript()});

  // === INSTALL SHEET BUILDER ===
  var btnTendency=document.getElementById('btnTendency');
  if(btnTendency)btnTendency.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';trOpen()});
  var btnCallSheet=document.getElementById('btnCallSheet');
  if(btnCallSheet)btnCallSheet.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';csOpen()});
  var btnPacket=document.getElementById('btnPacket');
  if(btnPacket)btnPacket.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';pkOpen()});
  var btnInstallSheet=document.getElementById('btnInstallSheet');
  if(btnInstallSheet)btnInstallSheet.addEventListener('click',function(){var tm=document.getElementById('toolsMenu');if(tm)tm.style.display='none';jbOpenInstallSheet()});
  // === GRID EXPORT ===
  var gridBtns=document.querySelectorAll('[data-grid-export]');
  for(var gbi=0;gbi<gridBtns.length;gbi++){
    gridBtns[gbi].addEventListener('click',(function(perPage){return function(){
      exportPlayGrid(perPage);
    }})(parseInt(gridBtns[gbi].getAttribute('data-grid-export'))));
  }
  var gridSel=document.getElementById('gridSel');
  if(gridSel)gridSel.addEventListener('change',function(){
    var v=parseInt(this.value);
    if(v)exportPlayGrid(v);
    this.value='';
  });

  // === TEXT BOX: duplicate / delete from right panel ===
  // Line context card — motion head treatment
  document.querySelectorAll('[data-lnmotion]').forEach(function(b){
    b.addEventListener('click',function(){
      var lns=getCurLines(card);
      if(selLine===null||!lns[selLine])return;
      pushUndo();
      var v=this.getAttribute('data-lnmotion');
      if(v){lns[selLine].motion=v;if(lns[selLine].mfrac==null)lns[selLine].mfrac=0.66;}
      else{delete lns[selLine].motion;delete lns[selLine].mfrac;}
      render();
    });
  });
  document.querySelectorAll('[data-lnfrac]').forEach(function(b){
    b.addEventListener('click',function(){
      var lns=getCurLines(card);
      if(selLine===null||!lns[selLine])return;
      pushUndo();
      lns[selLine].mfrac=parseFloat(this.getAttribute('data-lnfrac'));
      render();
    });
  });

  var btnDupTB=document.getElementById('btnDupTB');
  if(btnDupTB)btnDupTB.addEventListener('click',function(){if(selTextBox!==null)duplicateTextBox(selTextBox)});
  var btnDelTB=document.getElementById('btnDelTB');
  if(btnDelTB)btnDelTB.addEventListener('click',function(){
    var delTBs=getCurTB(card);
    if(selTextBox!==null&&delTBs[selTextBox]){
      delTBs.splice(selTextBox,1);selTextBox=null;render();
    }
  });
  // Text box color/size from right panel
  var tbColorSel=document.getElementById('tbColorSel');
  if(tbColorSel)tbColorSel.addEventListener('change',function(){
    var cTBs=getCurTB(card);
    if(selTextBox!==null&&cTBs[selTextBox]){cTBs[selTextBox].color=this.value;render()}
  });
  var tbSizeSel=document.getElementById('tbSizeSel');
  if(tbSizeSel)tbSizeSel.addEventListener('change',function(){
    var sTBs=getCurTB(card);
    if(selTextBox!==null&&sTBs[selTextBox]){sTBs[selTextBox].size=parseInt(this.value);render()}
  });
}

function bindDrag(){
  var svg=document.getElementById('fSvg');
  if(!svg)return;

  svg.onpointermove=function(e){
    // Marquee selection — update preview rectangle
    if(marquee){
      var pt=svgPoint(svg,e);
      marquee.x2=pt.x;marquee.y2=pt.y;
      var mEl=document.getElementById('marqueePreview');
      if(!mEl){
        mEl=document.createElementNS('http://www.w3.org/2000/svg','rect');
        mEl.id='marqueePreview';
        mEl.setAttribute('fill','rgba(74,144,217,0.08)');
        mEl.setAttribute('stroke','#4A90D9');
        mEl.setAttribute('stroke-width','1');
        mEl.setAttribute('stroke-dasharray','4,3');
        mEl.setAttribute('pointer-events','none');
        svg.appendChild(mEl);
      }
      var mx=Math.min(marquee.x1,marquee.x2),my=Math.min(marquee.y1,marquee.y2);
      var mw=Math.abs(marquee.x2-marquee.x1),mh=Math.abs(marquee.y2-marquee.y1);
      mEl.setAttribute('x',mx);mEl.setAttribute('y',my);mEl.setAttribute('width',mw);mEl.setAttribute('height',mh);
      e.preventDefault();return;
    }
    // Straight line rubber-band preview
    if(lineMode&&currentStraightLine&&currentStraightLine.pts.length>=1){
      var pt=svgPoint(svg,e);
      var el=document.getElementById('straightLinePreview');
      if(el){
        var slPts=currentStraightLine.pts;
        var d='M '+slPts[0].x.toFixed(1)+' '+slPts[0].y.toFixed(1);
        for(var si=1;si<slPts.length;si++){d+=' L '+slPts[si].x.toFixed(1)+' '+slPts[si].y.toFixed(1)}
        d+=' L '+pt.x.toFixed(1)+' '+pt.y.toFixed(1);
        el.setAttribute('d',d);
      }
      return;
    }
    // Drawing
    if(currentLine&&drawMode&&!eraserMode){
      var pt=svgPoint(svg,e);
      // Shift = constrain to straight line from start to cursor
      if(e.shiftKey){
        currentLine.pts=[currentLine.pts[0],{x:pt.x,y:pt.y}];
      } else {
        // Throttle: only add point if moved enough
        var last=currentLine.pts[currentLine.pts.length-1];
        var dx=pt.x-last.x,dy=pt.y-last.y;
        if(dx*dx+dy*dy<=4){e.preventDefault();return}
        currentLine.pts.push({x:pt.x,y:pt.y});
      }
      // Live preview: render path directly
      var el=document.getElementById('drawPreview');
      if(!el){
        el=document.createElementNS('http://www.w3.org/2000/svg','path');
        el.id='drawPreview';
        el.setAttribute('fill','none');
        el.setAttribute('stroke-linecap','round');
        el.setAttribute('stroke-linejoin','round');
        svg.appendChild(el);
      }
      var isCurvedPreview=!e.shiftKey&&(currentLine.style==='curved'||currentLine.style==='curvedarrow'||currentLine.style==='curvedblock'||currentLine.style==='curveddot');
      var d;
      if(currentLine.style==='zig'&&currentLine.pts.length>=2){
        d=zigzagD(currentLine.pts);
      } else if(isCurvedPreview&&currentLine.pts.length>=3){
        d=smoothPath(currentLine.pts);
      } else {
        d='M '+currentLine.pts[0].x.toFixed(1)+' '+currentLine.pts[0].y.toFixed(1);
        for(var i=1;i<currentLine.pts.length;i++){
          d+=' L '+currentLine.pts[i].x.toFixed(1)+' '+currentLine.pts[i].y.toFixed(1);
        }
      }
      el.setAttribute('d',d);
      el.setAttribute('stroke',currentLine.color);
      el.setAttribute('stroke-width',currentLine.width);
      if(currentLine.dashed||currentLine.style==='dashed')el.setAttribute('stroke-dasharray','8,5');
      else el.removeAttribute('stroke-dasharray');
      e.preventDefault();
      return;
    }

    // Shape drawing preview
    if(currentShape&&isZoneMode(currentShape.type)){
      var zp=svgPoint(svg,e),zb=zoneBox(currentShape.type,currentShape.x1,currentShape.y1,zp.x,zp.y);
      currentShape.x2=zb.x2;currentShape.y2=zb.y2;
      var zShape={oval:'circle',circle:'circle',square:'rect',tri:'tri'}[currentShape.type.slice(1)];
      var zg=document.getElementById('shapePreview');
      if(!zg){zg=document.createElementNS('http://www.w3.org/2000/svg','g');zg.id='shapePreview';svg.appendChild(zg)}
      zg.innerHTML=zoneSvg({shape:zShape,x1:currentShape.x1,y1:currentShape.y1,x2:currentShape.x2,y2:currentShape.y2,color:currentShape.color});
      e.preventDefault();return;
    }
    if(currentShape){
      var pt2=svgPoint(svg,e);
      currentShape.x2=pt2.x;currentShape.y2=pt2.y;
      var el2=document.getElementById('shapePreview');
      if(!el2){
        el2=document.createElementNS('http://www.w3.org/2000/svg',currentShape.type==='circle'?'ellipse':'rect');
        el2.id='shapePreview';
        el2.setAttribute('fill','none');
        el2.setAttribute('stroke-linecap','round');
        svg.appendChild(el2);
      }
      el2.setAttribute('stroke',currentShape.color);
      el2.setAttribute('stroke-width',currentShape.width);
      if(currentShape.type==='circle'){
        var cx2=(currentShape.x1+currentShape.x2)/2,cy2=(currentShape.y1+currentShape.y2)/2;
        var rx2=Math.abs(currentShape.x2-currentShape.x1)/2,ry2=Math.abs(currentShape.y2-currentShape.y1)/2;
        el2.setAttribute('cx',cx2);el2.setAttribute('cy',cy2);
        el2.setAttribute('rx',rx2);el2.setAttribute('ry',ry2);
      }else{
        var sx=Math.min(currentShape.x1,currentShape.x2),sy=Math.min(currentShape.y1,currentShape.y2);
        var sw=Math.abs(currentShape.x2-currentShape.x1),sh=Math.abs(currentShape.y2-currentShape.y1);
        el2.setAttribute('x',sx);el2.setAttribute('y',sy);
        el2.setAttribute('width',sw);el2.setAttribute('height',sh);
      }
      e.preventDefault();return;
    }

    // Player/label/waypoint/textbox dragging
    if(!dragInfo)return;
    dragInfo.moved=true;
    var pt=svgPoint(svg,e);
    var card=cards[activeIdx];

    // Group drag — move every multiSel item by the same delta
    if(dragInfo.isGroup){
      var gdx=pt.x-dragInfo.lastX,gdy=pt.y-dragInfo.lastY;
      if(gdx===0&&gdy===0)return;
      dragInfo.lastX=pt.x;dragInfo.lastY=pt.y;dragInfo.moved=true;
      // Mixed selections (containing drawn lines/shapes or text boxes) shift every item's data and
      // re-render per move — the same proven pattern as the single line/shape drag. Player-only groups
      // keep the lighter live-element path below for max smoothness.
      var gHasNP=false;
      for(var gnp=0;gnp<multiSel.length;gnp++){var c0=multiSel[gnp].charAt(0);if(c0==='L'||c0==='B'){gHasNP=true;break}}
      if(gHasNP){
        for(var gj=0;gj<multiSel.length;gj++){
          var gk=multiSel[gj],gpfx=gk.charAt(0);
          if(gpfx==='L'){
            var lnG=getCurLines(card)[parseInt(gk.substring(2))];
            if(lnG){if(lnG.shape){lnG.x1+=gdx;lnG.y1+=gdy;lnG.x2+=gdx;lnG.y2+=gdy;}else if(lnG.pts){for(var lq=0;lq<lnG.pts.length;lq++){lnG.pts[lq].x+=gdx;lnG.pts[lq].y+=gdy;}}}
          }else if(gpfx==='B'){
            var tbG=getCurTB(card)[parseInt(gk.substring(2))];
            if(tbG){tbG.x+=gdx;tbG.y+=gdy;}
          }else{
            var pIsDef=gk.indexOf('d_')===0,pKey=gk.replace(/^[od]_/,'');
            var pStore=getCurPosStore(pIsDef),pPool=pIsDef?getCurDefPlayers(card):getCurOffPlayers(card);
            var pCur=(card[pStore]&&card[pStore][pKey])||pPool[pKey];
            if(pCur){
              if(!card[pStore])card[pStore]={};
              card[pStore][pKey]={x:Math.max(20,Math.min(FW-20,pCur.x+gdx)),y:Math.max(5,Math.min(FH-5,pCur.y+gdy))};
              if(card.routePts&&card.routePts[pKey]){for(var pr=0;pr<card.routePts[pKey].length;pr++){card.routePts[pKey][pr].x+=gdx;card.routePts[pKey][pr].y+=gdy;}}
            }
          }
        }
        render();bindDrag();
        return;
      }
      for(var gi=0;gi<multiSel.length;gi++){
        var gDp=multiSel[gi];
        var gIsDef=gDp.indexOf('d_')===0;
        var gKey=gDp.replace(/^[od]_/,'');
        var gStore=getCurPosStore(gIsDef);
        var gPool=gIsDef?getCurDefPlayers(card):getCurOffPlayers(card);
        var gCur=(card[gStore]&&card[gStore][gKey])||gPool[gKey];
        if(!gCur)continue;
        var gnx=Math.max(20,Math.min(FW-20,gCur.x+gdx));
        var gny=Math.max(5,Math.min(FH-5,gCur.y+gdy));
        if(!card[gStore])card[gStore]={};
        card[gStore][gKey]={x:gnx,y:gny};
        // Update SVG elements live for smooth drag
        var gEls=svg.querySelectorAll('[data-dp="'+gDp+'"]');
        for(var gei=0;gei<gEls.length;gei++){
          var gTag=gEls[gei].tagName;
          if(gTag==='circle'||gTag==='ellipse'){gEls[gei].setAttribute('cx',gnx);gEls[gei].setAttribute('cy',gny)}
          else if(gTag==='rect'){
            var gw=parseFloat(gEls[gei].getAttribute('width'))||20;
            var gh=parseFloat(gEls[gei].getAttribute('height'))||20;
            gEls[gei].setAttribute('x',gnx-gw/2);gEls[gei].setAttribute('y',gny-gh/2);
          }
          var gNxt=gEls[gei].nextElementSibling;
          if(gNxt&&gNxt.tagName==='text'&&gNxt.getAttribute('pointer-events')==='none'){
            gNxt.setAttribute('x',gnx);
            gNxt.setAttribute('y',gny+(gIsDef?5:3));
          }
        }
        // Move attached route waypoints with the player
        if(card.routePts&&card.routePts[gKey]){
          for(var grp=0;grp<card.routePts[gKey].length;grp++){
            card.routePts[gKey][grp].x+=gdx;
            card.routePts[gKey][grp].y+=gdy;
          }
        }
      }
      return;
    }

    // Resize drag
    if(dragInfo.isResize){
      var dy=pt.y-dragInfo.startY;
      var newSz=Math.round(Math.max(5,Math.min(40,dragInfo.startSize+dy*0.15)));
      if(dragInfo.isTbResize){
        var rzTBs=getCurTB(card);
        if(rzTBs[dragInfo.idx]){
          rzTBs[dragInfo.idx].size=newSz;
          // Update font-size directly so iPad touch isn't broken by re-render
          var rzEls=svg.querySelectorAll('[data-tb="'+dragInfo.idx+'"]');
          for(var rzi=0;rzi<rzEls.length;rzi++){
            var nxt=rzEls[rzi].nextElementSibling;
            if(rzEls[rzi].getAttribute('data-badge')){rzEls[rzi].setAttribute('r',jbBadgeR(newSz,String(rzTBs[dragInfo.idx].text)).toFixed(1));if(nxt&&nxt.tagName==='text'){nxt.setAttribute('font-size',newSz);nxt.setAttribute('y',(rzTBs[dragInfo.idx].y+newSz*0.36).toFixed(1))}continue}
            if(nxt&&nxt.tagName==='text'){nxt.setAttribute('font-size',newSz)}
          }
        }
      }else{
        if(!card.lsz)card.lsz={};
        card.lsz[dragInfo.key]=newSz;
        // Update label text directly
        var lblDp='t_'+dragInfo.key;
        var lblEls=svg.querySelectorAll('[data-dp="'+lblDp+'"]');
        for(var lei=0;lei<lblEls.length;lei++){
          var nxt2=lblEls[lei].nextElementSibling;
          if(nxt2&&nxt2.tagName==='text'){nxt2.setAttribute('font-size',newSz)}
        }
      }
      return;
    }

    // Line/shape drag-to-move
    if(dragInfo.isLineDrag){
      var dx4=pt.x-dragInfo.startX,dy4=pt.y-dragInfo.startY;
      var ln=getCurLines(card)[dragInfo.lineIdx];
      if(ln){
        if(ln.shape){
          ln.x1+=dx4;ln.y1+=dy4;ln.x2+=dx4;ln.y2+=dy4;
        }else if(ln.pts){
          for(var lpi=0;lpi<ln.pts.length;lpi++){ln.pts[lpi].x+=dx4;ln.pts[lpi].y+=dy4}
        }
        dragInfo.startX=pt.x;dragInfo.startY=pt.y;
        render();bindDrag();
      }
      return;
    }

    var nx=Math.max(20,Math.min(FW-20,pt.x-(dragInfo.offX||0)));
    var ny=Math.max(5,Math.min(FH-5,pt.y-(dragInfo.offY||0)));

    // While shaping a route (dragging a waypoint, a curve, or the green build anchor), hide the
    // floating context card. Near a sideline it can't dodge to the empty side and ends up sitting
    // on top of the line — and if it's under the finger it also steals the drag. render() on
    // pointerup rebuilds and re-places it.
    if(dragInfo.isWaypoint||dragInfo.isCurve||dragInfo.isRouteBuild){
      var _ppHide=document.getElementById('playerPopup');
      if(_ppHide&&_ppHide.style.visibility!=='hidden')_ppHide.style.visibility='hidden';
    }

    // CHLK-style segment build — draw a live dashed preview from the anchor to the current pointer
    if(dragInfo.isRouteBuild){
      dragInfo.moved=true;
      if(jbSnapOn()&&!e.altKey){var rsn=jbSnapPt({x:dragInfo.startX,y:dragInfo.startY},nx,ny);nx=rsn.x;ny=rsn.y}
      var rbBase=(card.routePts&&card.routePts[dragInfo.player])||[{x:dragInfo.startX,y:dragInfo.startY}];
      // Yard tags only show while Snap to yards is on.
      jbSnapOn()&&jbShowMeasure(svg,rbBase.concat([{x:nx,y:ny}]),rbBase.length);
      // Stash the latest position so pointerup can commit it (the preview element is torn down on release).
      dragInfo.lastX=nx;
      dragInfo.lastY=ny;
      var preview=svg.querySelector('#routeBuildPreview');
      if(!preview){
        preview=document.createElementNS('http://www.w3.org/2000/svg','line');
        preview.id='routeBuildPreview';
        preview.setAttribute('stroke','#22c55e');
        preview.setAttribute('stroke-width','2');
        preview.setAttribute('stroke-dasharray','6,4');
        preview.setAttribute('stroke-linecap','round');
        preview.setAttribute('pointer-events','none');
        svg.appendChild(preview);
      }
      preview.setAttribute('x1',dragInfo.startX);
      preview.setAttribute('y1',dragInfo.startY);
      preview.setAttribute('x2',nx);
      preview.setAttribute('y2',ny);
      return;
    }

    // Waypoint drag
    if(dragInfo.isWaypoint){
      var wpPts=card.routePts[dragInfo.player];
      if(wpPts&&wpPts[dragInfo.wpIdx]){
        // Shift-constrain: snap to axis of adjacent waypoint
        if(e.shiftKey&&wpPts.length>1){
          var ref=wpPts[dragInfo.wpIdx>0?dragInfo.wpIdx-1:dragInfo.wpIdx+1];
          if(Math.abs(nx-ref.x)>Math.abs(ny-ref.y)){ny=ref.y}else{nx=ref.x}
        } else if(jbSnapOn()&&!e.altKey&&dragInfo.wpIdx>0){
          var wsn=jbSnapPt(wpPts[dragInfo.wpIdx-1],nx,ny);nx=wsn.x;ny=wsn.y;
        }
        wpPts[dragInfo.wpIdx].x=nx;
        wpPts[dragInfo.wpIdx].y=ny;
        // Update handle position directly
        var wpEl=svg.querySelector('[data-wp="'+dragInfo.player+'_'+dragInfo.wpIdx+'"]');
        if(wpEl){wpEl.setAttribute('cx',nx);wpEl.setAttribute('cy',ny)}
        // Update route path (visible) AND the wider invisible hit-area path so they stay in sync.
        // Use routeSegD so any curved segments keep their bow while a waypoint is dragged.
        var routeEl=svg.querySelector('[data-route="'+dragInfo.player+'"]');
        if(routeEl&&wpPts.length>=2){
          var d=routeSegD(wpPts,card.routeCurves&&card.routeCurves[dragInfo.player]);
          routeEl.setAttribute('d',d);
          var hitEl=svg.querySelector('[data-routehit="'+(selSide==='def'?'d_':'o_')+dragInfo.player+'"]');
          if(hitEl)hitEl.setAttribute('d',d);
        }
        jbSnapOn()&&jbShowMeasure(svg,wpPts,dragInfo.wpIdx);
      }
      return;
    }

    // Curve drag — bow a segment by moving its midpoint handle (the drag pos is the through-point).
    if(dragInfo.isCurve){
      dragInfo.moved=true;
      var cvPts=card.routePts[dragInfo.player];
      if(cvPts&&cvPts[dragInfo.segIdx]&&cvPts[dragInfo.segIdx+1]){
        if(!card.routeCurves)card.routeCurves={};
        if(!card.routeCurves[dragInfo.player])card.routeCurves[dragInfo.player]={};
        card.routeCurves[dragInfo.player][dragInfo.segIdx]=routeSegDecompose(cvPts[dragInfo.segIdx],cvPts[dragInfo.segIdx+1],nx,ny);
        var dcv=routeSegD(cvPts,card.routeCurves[dragInfo.player]);
        var routeElC=svg.querySelector('[data-route="'+dragInfo.player+'"]');
        if(routeElC)routeElC.setAttribute('d',dcv);
        var hitElC=svg.querySelector('[data-routehit="'+(selSide==='def'?'d_':'o_')+dragInfo.player+'"]');
        if(hitElC)hitElC.setAttribute('d',dcv);
        var cvEl=svg.querySelector('[data-wpcurve="'+dragInfo.player+'_'+dragInfo.segIdx+'"]');
        if(cvEl){cvEl.setAttribute('cx',nx.toFixed(1));cvEl.setAttribute('cy',ny.toFixed(1));}
      }
      return;
    }

    // Shape / zone resize: the opposite corner stays put
    if(dragInfo.isShapeHandle){
      var shl=getCurLines(card)[dragInfo.lineIdx],sp=svgPoint(svg,e);
      if(shl){
        var nx2=sp.x,ny2=sp.y;
        if(shl.lock){var b2=zoneBox('zsquare',dragInfo.fx,dragInfo.fy,nx2,ny2);nx2=b2.x2;ny2=b2.y2}
        if(Math.abs(nx2-dragInfo.fx)<8)nx2=dragInfo.fx+(nx2<dragInfo.fx?-8:8);
        if(Math.abs(ny2-dragInfo.fy)<8)ny2=dragInfo.fy+(ny2<dragInfo.fy?-8:8);
        shl.x1=dragInfo.fx;shl.y1=dragInfo.fy;shl.x2=nx2;shl.y2=ny2;dragInfo.moved=true;
        render();bindDrag();
      }
      return;
    }
    // Drawn line endpoint drag
    if(dragInfo.isLinePt){
      var ln=getCurLines(card)[dragInfo.lineIdx];
      if(ln&&ln.pts[dragInfo.ptIdx]){
        var lnRef=dragInfo.ptIdx>0?ln.pts[dragInfo.ptIdx-1]:ln.pts[1];
        if(jbSnapOn()&&!e.altKey&&!e.shiftKey&&ln.pts.length<=12&&lnRef){var lsn=jbSnapPt(lnRef,nx,ny);nx=lsn.x;ny=lsn.y}
        ln.pts[dragInfo.ptIdx].x=nx;
        ln.pts[dragInfo.ptIdx].y=ny;
        // Update handle position
        var hEl=svg.querySelector('[data-lnpt="'+dragInfo.lineIdx+'_'+dragInfo.ptIdx+'"]');
        if(hEl){hEl.setAttribute('cx',nx);hEl.setAttribute('cy',ny)}
        // Update line path
        var lineEls=svg.querySelectorAll('[data-line="'+dragInfo.lineIdx+'"]');
        if(ln.pts.length>=2){
          var d='M '+ln.pts[0].x.toFixed(1)+' '+ln.pts[0].y.toFixed(1);
          for(var li2=1;li2<ln.pts.length;li2++){d+=' L '+ln.pts[li2].x.toFixed(1)+' '+ln.pts[li2].y.toFixed(1)}
          for(var le=0;le<lineEls.length;le++){if(lineEls[le].tagName==='path')lineEls[le].setAttribute('d',d)}
        }
        // Also update the invisible hit area
        var hitEl=svg.querySelector('[data-linesel="'+dragInfo.lineIdx+'"]');
        if(hitEl&&ln.pts.length>=2){
          var d2='M '+ln.pts[0].x.toFixed(1)+' '+ln.pts[0].y.toFixed(1);
          for(var li3=1;li3<ln.pts.length;li3++){d2+=' L '+ln.pts[li3].x.toFixed(1)+' '+ln.pts[li3].y.toFixed(1)}
          hitEl.setAttribute('d',d2);
        }
        if(jbSnapOn()&&ln.pts.length<=12)jbShowMeasure(svg,ln.pts,dragInfo.ptIdx);
      }
      return;
    }

    // Text box drag
    if(dragInfo.isTextBox){
      var tb=getCurTB(card)[dragInfo.idx];
      if(tb){
        tb.x=nx;tb.y=ny;
        var tbEls=svg.querySelectorAll('[data-tb="'+dragInfo.idx+'"]');
        for(var ti=0;ti<tbEls.length;ti++){
          var tag=tbEls[ti].tagName;
          if(tag==='rect'){
            var rw=parseFloat(tbEls[ti].getAttribute('width'))||40;
            var rh=parseFloat(tbEls[ti].getAttribute('height'))||18;
            tbEls[ti].setAttribute('x',nx-rw/2);
            tbEls[ti].setAttribute('y',ny-rh/2-2);
          }
        }
        // Move text sibling
        for(var ti2=0;ti2<tbEls.length;ti2++){
          var nxt=tbEls[ti2].nextElementSibling;
          if(nxt&&nxt.tagName==='text'){nxt.setAttribute('x',nx);nxt.setAttribute('y',ny)}
        }
      }
      return;
    }

    // Label drag
    if(dragInfo.isLabel){
      if(!card.lpos)card.lpos={};
      card.lpos[dragInfo.key]={x:nx,y:ny};
      // Move SVG elements directly for smooth drag
      var tdp='t_'+dragInfo.key;
      var tels=svg.querySelectorAll('[data-dp="'+tdp+'"]');
      for(var ti=0;ti<tels.length;ti++){
        var tag2=tels[ti].tagName;
        if(tag2==='rect'){
          var rw=parseFloat(tels[ti].getAttribute('width'))||100;
          var rh=parseFloat(tels[ti].getAttribute('height'))||18;
          tels[ti].setAttribute('x',nx-rw/2);
          tels[ti].setAttribute('y',ny-rh/2);
        }
      }
      // Move associated text (next sibling after the rect)
      var txts=svg.querySelectorAll('text');
      // Find text elements near the label rect and update them
      for(var xi=0;xi<tels.length;xi++){
        var nxt=tels[xi].nextElementSibling;
        if(nxt&&nxt.tagName==='text'){
          nxt.setAttribute('x',nx);
          nxt.setAttribute('y',ny+3);
        }
      }
      return;
    }

    var anchorKey=(dragInfo.isDef?'d_':'o_')+dragInfo.key;

    // Use correct position store for current mode + perspective
    var posStore=getCurPosStore(dragInfo.isDef);
    var playerPool=dragInfo.isDef?getCurDefPlayers(card):getCurOffPlayers(card);
    if(!card[posStore])card[posStore]={};
    var oldPos=card[posStore][dragInfo.key]||playerPool[dragInfo.key]||{x:nx,y:ny};
    var dx2=nx-oldPos.x,dy2=ny-oldPos.y;

    // Sync waypoints with player position delta. Any player that has a green-dot route (offense
    // OR defense — a coverage/blitz path) should carry it when dragged; the routePts guard below
    // makes this a no-op for players without one.
    if(card.routePts&&card.routePts[dragInfo.key]){
      if(dx2!==0||dy2!==0){
        for(var wi2=0;wi2<card.routePts[dragInfo.key].length;wi2++){
          card.routePts[dragInfo.key][wi2].x+=dx2;
          card.routePts[dragInfo.key][wi2].y+=dy2;
        }
      }
    }

    // Sync anchored drawn lines with player drag
    var ancLines=getCurLines(card);
    if((dx2!==0||dy2!==0)&&ancLines.length){
      for(var ali=0;ali<ancLines.length;ali++){
        if(ancLines[ali].anchor===anchorKey){
          for(var api=0;api<ancLines[ali].pts.length;api++){
            ancLines[ali].pts[api].x+=dx2;
            ancLines[ali].pts[api].y+=dy2;
          }
        }
      }
    }

    // Store directly in screen space (no transforms needed)
    card[posStore][dragInfo.key]={x:nx,y:ny};
    // Mirror the drag into the OTHER view's position store (reflected about ROUTE_FLIP_K) so a
    // player sits at the same spot on the field whether you view it Offense-up or Defense-up —
    // otherwise the two views diverge and a route (single store) can only attach in one of them.
    var _cp=POS_STORE_COUNTERPART[posStore];
    if(_cp){ if(!card[_cp])card[_cp]={}; card[_cp][dragInfo.key]={x:nx,y:ROUTE_FLIP_K-ny}; }

    // Update SVG element positions directly for smooth drag
    var dp=(dragInfo.isDef?'d_':'o_')+dragInfo.key;
    var els=svg.querySelectorAll('[data-dp="'+dp+'"]');
    for(var i=0;i<els.length;i++){
      var tag=els[i].tagName;
      if(tag==='circle'||tag==='ellipse'){els[i].setAttribute('cx',nx);els[i].setAttribute('cy',ny)}
      else if(tag==='rect'){
        var w=parseFloat(els[i].getAttribute('width'))||20;
        var h2=parseFloat(els[i].getAttribute('height'))||20;
        els[i].setAttribute('x',nx-w/2);els[i].setAttribute('y',ny-h2/2);
      }
    }
    // Move associated text label (defense letters, custom OL labels)
    var txtOff=dragInfo.isDef?5:3;
    for(var ei=0;ei<els.length;ei++){
      var nxt=els[ei].nextElementSibling;
      if(nxt&&nxt.tagName==='text'&&nxt.getAttribute('pointer-events')==='none'){
        nxt.setAttribute('x',nx);
        nxt.setAttribute('y',ny+txtOff);
      }
    }
  };

  svg.onpointerup=function(){
    // Commit marquee selection
    if(marquee){
      var x1=Math.min(marquee.x1,marquee.x2),x2=Math.max(marquee.x1,marquee.x2);
      var y1=Math.min(marquee.y1,marquee.y2),y2=Math.max(marquee.y1,marquee.y2);
      marquee=null;
      var mp=document.getElementById('marqueePreview');if(mp)mp.remove();
      // Only treat as marquee if user actually dragged (otherwise treat as a click)
      if((x2-x1)>4||(y2-y1)>4){
        var curCard=cards[activeIdx];
        var oP=getCurOffPlayers(curCard),dP=getCurDefPlayers(curCard);
        var newSel=[];
        function within(pp){return pp.x>=x1&&pp.x<=x2&&pp.y>=y1&&pp.y<=y2}
        Object.keys(oP).forEach(function(k){if(within(oP[k]))newSel.push('o_'+k)});
        Object.keys(dP).forEach(function(k){if(within(dP[k]))newSel.push('d_'+k)});
        // Also lasso drawn lines/shapes and text boxes so the box grabs everything, not just players.
        var lnsM=getCurLines(curCard);
        for(var lmi=0;lmi<lnsM.length;lmi++){
          var lm=lnsM[lmi],hitM=false;
          if(lm.shape){if(within({x:(lm.x1+lm.x2)/2,y:(lm.y1+lm.y2)/2})||within({x:lm.x1,y:lm.y1})||within({x:lm.x2,y:lm.y2}))hitM=true;}
          else if(lm.pts){for(var lpm=0;lpm<lm.pts.length;lpm++){if(within(lm.pts[lpm])){hitM=true;break}}}
          if(hitM)newSel.push('L_'+lmi);
        }
        var tbsM=getCurTB(curCard);
        for(var tmi=0;tmi<tbsM.length;tmi++){if(tbsM[tmi].text&&within({x:tbsM[tmi].x,y:tbsM[tmi].y}))newSel.push('B_'+tmi);}
        // Replace selection (drag without modifier replaces; tap-on-player adds via pointerdown branch)
        multiSel=newSel;
        render();
      }
      return;
    }
    // Commit drawing
    if(currentLine&&drawMode&&!eraserMode){
      if(currentLine.pts.length>=2){
        // Simplify: reduce point count for storage. Marker (free) strokes keep nearly every
        // point so handwriting/annotation stays exactly as drawn.
        var simplified=simplifyLine(currentLine.pts,currentLine.style==='free'?0.4:1.5);
        currentLine.pts=simplified;
        var card=cards[activeIdx];
        pushUndo();
        var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
        var newLine={pts:currentLine.pts,color:currentLine.color,width:currentLine.width,style:currentLine.style,dashed:currentLine.dashed};
        // Motion style: squiggle over the first 60% of the stroke, solid into an arrow —
        // the classic jet-motion look. Tune the split via the line's context card.
        if(currentLine.style==='zig'){newLine.style='arrow';newLine.motion='zig';newLine.mfrac=0.66;}
        var anc=findNearestPlayer(card,currentLine.pts[0].x,currentLine.pts[0].y,18);
        if(anc)newLine.anchor=anc.prefix+anc.key;
        else attachBranch(card,card[lk],newLine);
        card[lk].push(newLine);
      }
      currentLine=null;
      render();
      return;
    }
    // Commit shape
    if(currentShape){
      var dx3=Math.abs(currentShape.x2-currentShape.x1),dy3=Math.abs(currentShape.y2-currentShape.y1);
      if(dx3>5||dy3>5){
        var card=cards[activeIdx];
        pushUndo();
        var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
        if(isZoneMode(currentShape.type)){
          card[lk].push({shape:{oval:'circle',circle:'circle',square:'rect',tri:'tri'}[currentShape.type.slice(1)],zone:1,lock:(currentShape.type==='zcircle'||currentShape.type==='zsquare')?1:0,x1:currentShape.x1,y1:currentShape.y1,x2:currentShape.x2,y2:currentShape.y2,color:currentShape.color});
          selLine=card[lk].length-1;
        } else
        card[lk].push({shape:currentShape.type,x1:currentShape.x1,y1:currentShape.y1,x2:currentShape.x2,y2:currentShape.y2,color:currentShape.color,width:currentShape.width});
      }
      currentShape=null;
      var sp=document.getElementById('shapePreview');
      if(sp)sp.remove();
      render();
      return;
    }
    // A dragged line re-attaches to the line/route its start now sits on (or detaches if pulled away).
    if(dragInfo&&(dragInfo.isLineDrag||(dragInfo.isLinePt&&dragInfo.ptIdx===0))){
      try{
        var _bc=cards[activeIdx],_bl=_bc[getCurLinesKey()]||[],_bln=_bl[dragInfo.lineIdx];
        if(_bln&&!_bln.shape&&_bln.pts&&!_bln.anchor)attachBranch(_bc,_bl,_bln,_bln.branchOf?14:8);
      }catch(_){}
    }
    if(dragInfo){
      var wasMoved=dragInfo.moved;
      var shouldEdit=dragInfo.editOnRelease&&!wasMoved;
      var editIdx=dragInfo.idx;
      // Tap-without-move on a multi-selected player in select mode — toggle them out
      var tapToggleDp=dragInfo.tapToggleDp;
      if(tapToggleDp&&!wasMoved){
        var tIdx=multiSel.indexOf(tapToggleDp);
        if(tIdx>=0)multiSel.splice(tIdx,1);
      }
      // CHLK-style route build — commit the new segment endpoint
      if(dragInfo.isRouteBuild){
        var card=cards[activeIdx];
        var rbPlayer=dragInfo.player;
        // Tear down preview line
        var rbPrev=svg.querySelector('#routeBuildPreview');if(rbPrev)rbPrev.remove();
        // Append the new endpoint to the player's routePts (if the user actually dragged)
        if(wasMoved && dragInfo.lastX!==undefined && dragInfo.lastY!==undefined && card.routePts && card.routePts[rbPlayer]){
          pushUndo();
          card.routePts[rbPlayer].push({x:dragInfo.lastX,y:dragInfo.lastY});
          // Open the Line tab in the popup so style/width/end options are immediately reachable
          popupCat='line';
        }
        dragInfo=null;
        render();
        return;
      }
      dragInfo=null;
      if(shouldEdit){
        var card2=cards[activeIdx];
        var editTb3=getCurTB(card2)[editIdx];
        if(editTb3){
          startInlineEditMulti(String(editIdx),editTb3.text,function(nv){
            if(nv===''){getCurTB(cards[activeIdx]).splice(editIdx,1);selTextBox=null}
            else{editTb3.text=nv}
            render();bindDrag();
          });
        }
        return;
      }
      // Always render on pointerup — selection state set in pointerdown needs to be reflected
      // (we no longer render() in pointerdown because it broke touch drag on iPad)
      render();
    }
  };

  svg.onpointerleave=function(){
    // Commit drawing on leave
    if(currentLine&&drawMode){
      if(currentLine.pts.length>=2){
        var simplified=simplifyLine(currentLine.pts,currentLine.style==='free'?0.4:1.5);
        currentLine.pts=simplified;
        var card=cards[activeIdx];
        pushUndo();
        var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
        var newLine2={pts:currentLine.pts,color:currentLine.color,width:currentLine.width,style:currentLine.style,dashed:currentLine.dashed};
        if(currentLine.style==='zig'){newLine2.style='arrow';newLine2.motion='zig';newLine2.mfrac=0.66;}
        var anc2=findNearestPlayer(card,currentLine.pts[0].x,currentLine.pts[0].y,18);
        if(anc2)newLine2.anchor=anc2.prefix+anc2.key;
        else attachBranch(card,card[lk],newLine2);
        card[lk].push(newLine2);
      }
      currentLine=null;
      render();
      return;
    }
    if(dragInfo){dragInfo=null;render()}
  };

  svg.onpointercancel=function(e){
    // iPad fires pointercancel on system interruptions — palm rejection, edge / Control-Center swipes,
    // Pencil double-tap, or the screen dimming/sleeping mid-touch. Without handling it, currentLine /
    // dragInfo stay stuck and the canvas stops reading touches. Release any capture, discard the
    // in-progress interaction, and re-render to rebind clean handlers.
    try{if(e&&e.pointerId!==undefined&&svg.releasePointerCapture)svg.releasePointerCapture(e.pointerId)}catch(_){}
    _svgCapPid=null;
    var dirty=!!(currentLine||dragInfo||marquee);
    currentLine=null;dragInfo=null;marquee=null;
    var mp=document.getElementById('marqueePreview');if(mp)mp.remove();
    var rbp=document.getElementById('routeBuildPreview');if(rbp)rbp.remove();
    if(dirty)render();
  };

  // One-time: when the iPad wakes / the app returns to the foreground, clear any stuck pointer state
  // and re-render so the canvas reads touches again (covers "screen timed out and won't read touch").
  if(!window.__jbfVisBound){
    window.__jbfVisBound=true;
    document.addEventListener('visibilitychange',function(){
      if(document.visibilityState==='visible'){
        currentLine=null;dragInfo=null;marquee=null;
        try{render()}catch(_){}
      }
    });
  }

  // One-time safety net: a window-level pointerup that runs AFTER the canvas's own pointerup. On a
  // normal gesture the canvas handler has already committed and cleared, so this is a no-op. But if a
  // gesture's pointerup never reached the canvas (the SVG was re-rendered mid-drag, or the finger/
  // Pencil lifted off-canvas), this clears the leftover drag/marquee/draw state so the canvas isn't
  // wedged for the next press. The deferral lets the real handler win first.
  if(!window.__jbfPtrSafety){
    window.__jbfPtrSafety=true;
    var ptrSafetyClear=function(){
      setTimeout(function(){
        if(dragInfo||marquee||currentLine){
          dragInfo=null;marquee=null;currentLine=null;
          var mpS=document.getElementById('marqueePreview');if(mpS)mpS.remove();
          var rbS=document.getElementById('routeBuildPreview');if(rbS)rbS.remove();
        }
      },0);
    };
    window.addEventListener('pointerup',ptrSafetyClear,true);
    window.addEventListener('pointercancel',ptrSafetyClear,true);
  }

  // Legacy touch handlers removed — pointer events handle iPad/Pencil drawing now and respect pointerType
  // (finger touches are filtered out of draw mode by the pointerdown handler above)
}

// Line simplification (Ramer-Douglas-Peucker)
function simplifyLine(pts,tol){
  if(pts.length<=2)return pts;
  var maxDist=0,maxIdx=0;
  var first=pts[0],last=pts[pts.length-1];
  for(var i=1;i<pts.length-1;i++){
    var d=perpDist(pts[i],first,last);
    if(d>maxDist){maxDist=d;maxIdx=i}
  }
  if(maxDist>tol){
    var left=simplifyLine(pts.slice(0,maxIdx+1),tol);
    var right=simplifyLine(pts.slice(maxIdx),tol);
    return left.slice(0,left.length-1).concat(right);
  }
  return[first,last];
}
function perpDist(p,a,b){
  var dx=b.x-a.x,dy=b.y-a.y;
  var len=Math.sqrt(dx*dx+dy*dy);
  if(len===0)return Math.sqrt((p.x-a.x)*(p.x-a.x)+(p.y-a.y)*(p.y-a.y));
  return Math.abs(dy*p.x-dx*p.y+b.x*a.y-b.y*a.x)/len;
}

// Catmull-Rom spline to SVG cubic bezier path
function smoothPath(pts){
  if(pts.length<2)return '';
  if(pts.length===2)return 'M '+pts[0].x.toFixed(1)+' '+pts[0].y.toFixed(1)+' L '+pts[1].x.toFixed(1)+' '+pts[1].y.toFixed(1);
  var d='M '+pts[0].x.toFixed(1)+' '+pts[0].y.toFixed(1);
  for(var i=0;i<pts.length-1;i++){
    var p0=pts[i===0?0:i-1];
    var p1=pts[i];
    var p2=pts[i+1];
    var p3=pts[i+2===pts.length?i+1:i+2];
    // Catmull-Rom to cubic bezier control points (alpha=0.5 tension)
    var cp1x=p1.x+(p2.x-p0.x)/6;
    var cp1y=p1.y+(p2.y-p0.y)/6;
    var cp2x=p2.x-(p3.x-p1.x)/6;
    var cp2y=p2.y-(p3.y-p1.y)/6;
    d+=' C '+cp1x.toFixed(1)+' '+cp1y.toFixed(1)+', '+cp2x.toFixed(1)+' '+cp2y.toFixed(1)+', '+p2.x.toFixed(1)+' '+p2.y.toFixed(1);
  }
  return d;
}

// ===== PER-SEGMENT ROUTE CURVES =====
// A route segment (pts[j] -> pts[j+1]) can be bowed into a quadratic curve by dragging its
// midpoint handle. The bow is stored in card.routeCurves[player][j] as {a,b} — the drag
// offset from the segment midpoint, expressed in the segment's own frame as fractions of its
// length (a = tangential, b = perpendicular). Storing it relative to the segment means the
// curve rotates/scales naturally when either endpoint moves.

// The curve passes through this point at t=0.5 (the "through-point" where the handle sits).
function routeSegMid(p0,p1,c){
  var mx=(p0.x+p1.x)/2,my=(p0.y+p1.y)/2;
  if(!c)return{x:mx,y:my};
  var vx=p1.x-p0.x,vy=p1.y-p0.y;var L=Math.sqrt(vx*vx+vy*vy)||1;
  var ux=vx/L,uy=vy/L,nx=-uy,ny=ux;
  return{x:mx+ux*c.a*L+nx*c.b*L, y:my+uy*c.a*L+ny*c.b*L};
}
// Decompose a desired through-point M (drag position) into {a,b} for the given segment.
function routeSegDecompose(p0,p1,Mx,My){
  var mx=(p0.x+p1.x)/2,my=(p0.y+p1.y)/2;
  var vx=p1.x-p0.x,vy=p1.y-p0.y;var L=Math.sqrt(vx*vx+vy*vy)||1;
  var ux=vx/L,uy=vy/L,nx=-uy,ny=ux;
  var ox=Mx-mx,oy=My-my;
  return{a:(ox*ux+oy*uy)/L, b:(ox*nx+oy*ny)/L};
}
// Build an SVG path for a polyline, drawing curved segments as quadratics where a curve exists.
// curves is an optional map {segIdx:{a,b}}. With no curves it returns the original straight path.
// endOverride (optional): draw the LAST segment to this point instead of pts[last] — used to pull
// the stroke back under an arrow/bar cap. The curve control is still derived from the real points,
// so the bow shape is preserved; only the very end is trimmed.
function routeSegD(pts,curves,endOverride){
  if(!pts||pts.length<2)return '';
  var d='M '+pts[0].x.toFixed(1)+' '+pts[0].y.toFixed(1);
  for(var i=1;i<pts.length;i++){
    var c=curves&&curves[i-1];
    var ept=(endOverride&&i===pts.length-1)?endOverride:pts[i];
    if(c){
      var p0=pts[i-1],p1=pts[i];
      var M=routeSegMid(p0,p1,c);
      var Cx=2*M.x-(p0.x+p1.x)/2, Cy=2*M.y-(p0.y+p1.y)/2;
      d+=' Q '+Cx.toFixed(1)+' '+Cy.toFixed(1)+' '+ept.x.toFixed(1)+' '+ept.y.toFixed(1);
    } else {
      d+=' L '+ept.x.toFixed(1)+' '+ept.y.toFixed(1);
    }
  }
  return d;
}

function commitStraightLine(){
  if(!currentStraightLine||currentStraightLine.pts.length<2)  {currentStraightLine=null;return}
  var card=cards[activeIdx];
  pushUndo();
  var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
  var newLine={pts:currentStraightLine.pts,color:currentStraightLine.color,width:currentStraightLine.width,style:currentStraightLine.style};
  var anc=findNearestPlayer(card,currentStraightLine.pts[0].x,currentStraightLine.pts[0].y,18);
  if(anc)newLine.anchor=anc.prefix+anc.key;
  else attachBranch(card,card[lk],newLine);
  card[lk].push(newLine);
  selLine=card[lk].length-1;
  currentStraightLine=null;
  var el=document.getElementById('straightLinePreview');if(el)el.remove();
}

function bindDraw(){
  // Draw bindings are handled in bindDrag now
}

// Find nearest player to a point, returns {key, prefix, dist} or null
function findNearestPlayer(card,px,py,maxDist){
  var best=null,bestD=maxDist||20;
  var oP=appMode==='playdesign'?getPDOffPlayers(card):getOffPlayers(card);
  var dP=appMode==='playdesign'?getPDDefPlayers(card):getDefPlayers(card);
  var check=function(players,prefix){
    var keys=Object.keys(players);
    for(var i=0;i<keys.length;i++){
      var p=players[keys[i]];
      var d=Math.sqrt((p.x-px)*(p.x-px)+(p.y-py)*(p.y-py));
      if(d<bestD){bestD=d;best={key:keys[i],prefix:prefix}}
    }
  };
  check(oP,'o_');check(dP,'d_');
  return best;
}

function findPlayerEl(el){
  for(var i=0;i<6;i++){
    if(!el)return null;
    if(el.getAttribute&&el.getAttribute('data-dp'))return el;
    el=el.parentNode;
  }
  return null;
}

function svgPoint(svg,e){
  var pt=svg.createSVGPoint();
  pt.x=e.clientX;pt.y=e.clientY;
  var ctm=svg.getScreenCTM().inverse();
  return pt.matrixTransform(ctm);
}

// ===== PINCH ZOOM / PAN =====
// Two-finger touch pinch (iPad) + trackpad ctrl-wheel zoom + wheel pan when zoomed.
// Zoom is a live viewBox change only. All engine pointer math flows through
// svgPoint()/getScreenCTM(), which reflect the viewBox — so drawing, drags, waypoint
// editing, and the context-card placement all keep working at any zoom level.
// Capture-phase listeners sit on .field-wrap (the svg's parent): single-finger events
// pass through untouched; the moment a second touch lands we cancel the engine's
// in-flight interaction and swallow everything until a finger lifts.
function bindPinchZoom(){
  var fw=document.querySelector('.field-wrap');
  var svg=document.getElementById('fSvg');
  if(!fw||!svg||fw._pinchBound)return;
  fw._pinchBound=true;
  function curVB(){return fieldVB||{x:0,y:0,w:FW,h:FH};}
  function setVB(vb){
    var minW=FW/5; // 5x max zoom
    if(vb.w>=FW){fieldVB=null;} // pinched out past fit — snap back to full card
    else{
      if(vb.w<minW){vb.h=vb.h*(minW/vb.w);vb.w=minW;}
      if(vb.x<0)vb.x=0; if(vb.y<0)vb.y=0;
      if(vb.x+vb.w>FW)vb.x=FW-vb.w; if(vb.y+vb.h>FH)vb.y=FH-vb.h;
      fieldVB=vb;
    }
    var v=curVB();
    svg.setAttribute('viewBox',v.x.toFixed(1)+' '+v.y.toFixed(1)+' '+v.w.toFixed(1)+' '+v.h.toFixed(1));
  }
  var tp={}; // active touch points by pointerId
  var pinchPrev=null; // {d,cx,cy} from the previous move
  function twoDown(){return Object.keys(tp).length===2;}
  fw.addEventListener('pointerdown',function(e){
    if(e.pointerType!=='touch')return;
    tp[e.pointerId]={x:e.clientX,y:e.clientY};
    if(twoDown()){
      // Second finger: the gesture takes over. Cancel the engine's first-finger
      // interaction (it already handles pointercancel from the iPad lockup fixes).
      var ids=Object.keys(tp);
      var firstId=parseInt(ids[0]===String(e.pointerId)?ids[1]:ids[0],10);
      try{
        var synthPc=new PointerEvent('pointercancel',{pointerId:firstId,bubbles:true});
        synthPc._pinchSynth=true; // so our own pinchDrop listener below ignores it
        svg.dispatchEvent(synthPc);
      }catch(_){}
      pinchPrev=null;
      e.stopPropagation();e.preventDefault();
    }
  },true);
  fw.addEventListener('pointermove',function(e){
    if(e.pointerType!=='touch'||!tp[e.pointerId])return;
    tp[e.pointerId]={x:e.clientX,y:e.clientY};
    if(!twoDown())return;
    e.stopPropagation();e.preventDefault();
    var ids=Object.keys(tp);
    var a=tp[ids[0]],b=tp[ids[1]];
    var d=Math.sqrt((a.x-b.x)*(a.x-b.x)+(a.y-b.y)*(a.y-b.y))||1;
    var cx=(a.x+b.x)/2, cy=(a.y+b.y)/2;
    if(pinchPrev){
      var vb=curVB();
      var r=svg.getBoundingClientRect();
      var scale=pinchPrev.d/d;
      var newW=vb.w*scale, newH=vb.h*scale;
      // Anchor the svg point under the finger centroid, then pan by the centroid delta.
      var fx=(cx-r.left)/r.width, fy=(cy-r.top)/r.height;
      var sx=vb.x+fx*vb.w, sy=vb.y+fy*vb.h;
      var nx=sx-fx*newW-(cx-pinchPrev.cx)/r.width*newW;
      var ny=sy-fy*newH-(cy-pinchPrev.cy)/r.height*newH;
      setVB({x:nx,y:ny,w:newW,h:newH});
    }
    pinchPrev={d:d,cx:cx,cy:cy};
  },true);
  function pinchDrop(e){
    if(e._pinchSynth)return; // our own cancel of the engine's finger — not a lifted finger
    if(tp[e.pointerId]!==undefined){delete tp[e.pointerId];pinchPrev=null;}
  }
  fw.addEventListener('pointerup',pinchDrop,true);
  fw.addEventListener('pointercancel',pinchDrop,true);
  fw.addEventListener('wheel',function(e){
    if(e.ctrlKey||e.metaKey){
      // Trackpad pinch / ctrl+scroll: zoom anchored at the cursor
      e.preventDefault();
      var vb=curVB();
      var r=svg.getBoundingClientRect();
      var scale=Math.exp(e.deltaY*0.01);
      var newW=vb.w*scale,newH=vb.h*scale;
      var fx=(e.clientX-r.left)/r.width, fy=(e.clientY-r.top)/r.height;
      setVB({x:vb.x+fx*vb.w-fx*newW,y:vb.y+fy*vb.h-fy*newH,w:newW,h:newH});
    } else if(fieldVB){
      // Plain scroll pans when zoomed in
      e.preventDefault();
      var vb2=curVB();
      var r2=svg.getBoundingClientRect();
      setVB({x:vb2.x+e.deltaX*vb2.w/r2.width,y:vb2.y+e.deltaY*vb2.h/r2.height,w:vb2.w,h:vb2.h});
    }
  },{passive:false});
}

function upSB(){
  // Live-update the active play's name in the tab bar, library list, and topbar title
  var cc=cards[activeIdx];
  var liveName='#'+(activeIdx+1)+' '+(cc.play||'Unnamed');
  var cis=document.querySelectorAll('[data-ci]');
  for(var i=0;i<cis.length;i++){
    if(parseInt(cis[i].getAttribute('data-ci'))===activeIdx){
      var nm=cis[i].querySelector('.pt-name')||cis[i].querySelector('.lp-name');
      if(nm)nm.textContent=liveName;
    }
  }
  var v2tl=document.getElementById('v2Title');
  if(v2tl)v2tl.textContent=cc.play||'Untitled';
}

// ===== EXPORT FUNCTIONS =====
// Which view a card was built in: the side that has its drawings, text and moved players; if both or
// neither do, the view it was last edited in; otherwise the current view.
function jbCardView(card){
  var pd=appMode==='playdesign',n=function(o){return o?(Array.isArray(o)?o.length:Object.keys(o).length):0};
  var kA=pd?['linesPd','pdTextBoxes','pdOpos','pdDpos']:['lines','textBoxes','opos','dpos'];
  var kB=pd?['linesOffPd','pdTextBoxesOff','pdOposOff','pdDposOff']:['linesOff','textBoxesOff','oposOff','dposOff'];
  var a=0,b=0;kA.forEach(function(k){a+=n(card[k])});kB.forEach(function(k){b+=n(card[k])});
  if(a>0&&b===0)return 'def';
  if(b>0&&a===0)return 'off';
  if(card.lastView)return card.lastView;
  if(a!==b)return a>b?'def':'off';
  return viewPerspective;
}
function buildFullSVG(card,forPlayDesign){
  // The card on screen draws in the view you are looking at; every other card (print all, install
  // sheets, grids, shares) draws in the view it was built in.
  if(card===cards[activeIdx])return buildFullSVGInner(card,forPlayDesign);
  var keep=viewPerspective;viewPerspective=jbCardView(card);
  try{return buildFullSVGInner(card,forPlayDesign)}finally{viewPerspective=keep}
}
function buildFullSVGInner(card,forPlayDesign){
  var isPD=forPlayDesign||false;
  var prevMode=appMode;
  _bpCardOverride=card; // per-card styles must come from THIS card, not the on-screen one
  if(isPD)appMode='playdesign'; else appMode='scout';
  syncRouteSpace(card); // reconcile this card's routes to the export view (self-correcting)
  // Notes section removed — Play Designer exports now match the scout card height (no extra 180px band).
  var totalH=FH;
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+FW+' '+totalH+'" width="'+FW*2+'" height="'+totalH*2+'">';
  _jbPxField=buildField(card);svg += _jbPxField;svg += buildZones(getCurLines(card));
  // Same four layouts as the on-screen field (render()), so an export matches the card in the view it
  // is drawn in: players, routes, drawings and text all come from that view.
  var rOff=getCurOffPlayers(card),rDef=getCurDefPlayers(card);
  if(isPD&&viewPerspective==='def'){
    svg += buildPlayers(rOff,{},null,'o_',false,card.cl,null,false);
    svg += buildPlayers(rDef,card.asgn,null,'d_',true,card.cl,card.routePts,true,true,card.pn);
  } else if(isPD){
    svg += buildPlayers(rDef,{},null,'d_',true,card.cl,null,false);
    svg += buildPlayers(rOff,card.asgn,null,'o_',false,card.cl,card.routePts,true,false,card.pn);
  } else if(viewPerspective==='off'){
    svg += buildPlayers(rOff,card.asgn,null,'o_',false,card.cl,card.routePts,true,true);
    svg += buildPlayers(rDef,card.asgn,null,'d_',true,card.cl,card.routePts,true,true);
  } else {
    svg += buildPlayers(rDef,card.asgn,null,'d_',true,card.cl,card.routePts,true,true);
    svg += buildPlayers(rOff,card.asgn,null,'o_',false,card.cl,card.routePts);
  }
  svg += buildDrawnLines(getCurLines(card));
  svg += buildTextLabels(card);
  svg += buildTextBoxes(card);
  svg += '</svg>';
  appMode=prevMode;
  _bpCardOverride=null;
  return svg;
}

function svgToCanvas(svgStr, w, h){
  return new Promise(function(resolve){
    var blob = new Blob([svgStr], {type:'image/svg+xml;charset=utf-8'});
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function(){
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,w,h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = function(){
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

// ===== NATIVE SHARE SHEET (iPad/iOS: AirDrop / Messages / Mail) — graceful fallback everywhere =====
// Share a URL via the OS share sheet. Resolves false if unsupported or the user/OS declines, so the
// caller can fall back to copy-link. Never throws.
function shareLinkNative(url,title,text){
  if(!navigator.share)return Promise.resolve(false);
  return navigator.share({title:title||'Juice Box Football',text:text||'',url:url})
    .then(function(){return true}).catch(function(){return false});
}
// Share a canvas as a PNG file via the OS share sheet (so a coach can AirDrop/Message/Mail the actual
// card image). Resolves false when file-sharing isn't supported (e.g. desktop) so the caller downloads.
// The phone/iPad share sheet is only used on touch devices. Desktop Chrome on Windows, ChromeOS and
// macOS also has navigator.share, but there a coach clicking "PNG" expects a file in Downloads.
function jbUseShareSheet(){try{return !!navigator.share&&!!navigator.canShare&&window.matchMedia('(pointer:coarse)').matches}catch(_){return false}}
// Download a canvas as a PNG with a visible result either way.
function jbDownloadCanvas(canvas,name){
  return new Promise(function(done){
    var fail=function(e){showToast('Couldn\'t save the PNG'+(e&&e.name==='SecurityError'?' (the film frame blocks it; try another clip)':'. Try again or use PDF.'));done(false)};
    try{canvas.toBlob(function(blob){
      if(!blob){fail();return}
      var u=URL.createObjectURL(blob),a=document.createElement('a');a.download=name;a.href=u;document.body.appendChild(a);a.click();a.remove();
      setTimeout(function(){URL.revokeObjectURL(u)},4000);showToast('Saved '+name+' to your Downloads');done(true);try{jbObMark('export')}catch(_){}
    },'image/png')}catch(e){fail(e)}
  });
}
function sharePngFileNative(canvas,name,title){
  return new Promise(function(resolve){
    if(!jbUseShareSheet()||!canvas.toBlob){resolve(false);return}
    try{
      canvas.toBlob(function(blob){
        if(!blob){resolve(false);return}
        var file=new File([blob],name,{type:'image/png'});
        if(!navigator.canShare({files:[file]})){resolve(false);return}
        navigator.share({files:[file],title:title||name}).then(function(){resolve(true)}).catch(function(){resolve(false)});
      },'image/png');
    }catch(_){resolve(false)}
  });
}

// Where a Playbook picture came from, saved with it so the call can offer "Open in editor".
// Card ids are only unique inside one file, so the file name, mode and play name go along.
function jbCardSrc(card){return {id:card.id,file:gameTitle,mode:appMode==='playdesign'?'pd':'sc',play:String(card.play||'')}}
// Open that card in the editor. Looks in the file it came from first; if the file was renamed, a card
// with the same id and play name in another file. Returns false when the card is gone.
function jbOpenCardSrc(src){
  if(!src||typeof src.id!=='number')return false;
  jbSyncActive();
  var key=src.mode==='pd'?'playDesigns':'cards',hit=null;
  var look=function(test){for(var gi=0;gi<games.length&&!hit;gi++){var L=games[gi][key]||[];for(var ci=0;ci<L.length;ci++){if(L[ci]&&L[ci].id===src.id&&test(games[gi],L[ci])){hit={g:gi,c:ci};break}}}};
  look(function(g){return g.name===src.file});
  if(!hit&&src.play)look(function(g,c){return String(c.play||'')===src.play});
  if(!hit)return false;
  var mode=src.mode==='pd'?'playdesign':'scout';
  if(appMode!==mode)switchMode(mode);
  if(hit.g!==activeGameIdx)switchGame(hit.g);
  activeIdx=hit.c;selPlayer=null;selLabel=null;selLine=null;selTextBox=null;exitSelectMode();render();
  return true;
}
window.jbOpenCardSrc=jbOpenCardSrc;
// The card itself (same picture as PNG export) onto a call in the Playbook. It goes on the side the
// Playbook was last on; the form lets the coach switch sides.
async function cardToPlaybook(){
  if(!window.JBPlaybook||!window.JBPlaybook.addSheet){alert('The Playbook is not available.');return}
  var card=cards[activeIdx];if(!card)return;
  var canvas=await svgToCanvas(buildFullSVG(card,appMode==='playdesign'),FW*2,FH*2);
  if(!canvas){alert('Could not make the picture of this card');return}
  var w=1400,h=Math.round(canvas.height*w/canvas.width),sm=document.createElement('canvas');sm.width=w;sm.height=h;
  var x=sm.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(canvas,0,0,w,h);
  var blob=await new Promise(function(ok){sm.toBlob(ok,'image/jpeg',.88)});
  // Prefill what the card already knows, for each side. A run/pass tag means it's an offensive play;
  // otherwise the form opens on the last side used and the coach can switch (fields follow the side).
  var offT={'Run':'Run','Pass':'Pass','Screen':'Screen','RPO':'RPO','Play Action':'Play action','Boot':'Play action','Gadget':'Trick'};
  var tg=(card.tags||[]).filter(function(t){return offT[t]})[0];
  var fN=card.fk&&card.fk!=='none'?((FORMATIONS[card.fk]||{}).name||''):'';
  var dN=card.dfk&&card.dfk!=='none'?((DEF_FRONTS[card.dfk]||{}).name||''):'';
  var alt={off:{front:fN,coverage:(card.play||'').trim(),type:tg?offT[tg]:''},def:{front:dN,coverage:'',type:''}};
  window.JBPlaybook.addSheet({blob:blob,name:(card.play||'').trim(),label:'card',side:tg?'off':undefined,alt:alt,src:jbCardSrc(card)});
  try{jbObMark('pb')}catch(_){}
}
async function exportPNG(){
  // Export current card as PNG
  var card = cards[activeIdx];
  var isPD=appMode==='playdesign';
  var svgStr = buildFullSVG(card,isPD);
  var canvas = await svgToCanvas(svgStr, FW*2, FH*2);
  if(!canvas){alert('Export failed');return}
  var name = (card.play||'card_'+(activeIdx+1)).replace(/[^a-zA-Z0-9]/g,'_')+'.png';
  // On iPad/iOS, hand the image straight to the native share sheet (AirDrop / Messages / Mail /
  // Save to Files all live there). Everywhere else this returns false and we download as before.
  if(await sharePngFileNative(canvas,name,card.play||'Scout card'))return;
  await jbDownloadCanvas(canvas,name);
}

async function exportPDF(){
  try{showToast('Building PDF'+(cards.length>1?' ('+cards.length+' cards)':'')+'…')}catch(_){}
  var isPD=appMode==='playdesign';
  var pw = FW*2, ph = FH*2;
  var canvases = [];
  for(var ci=0;ci<cards.length;ci++){
    var svgStr = buildFullSVG(cards[ci],isPD);
    var canvas = await svgToCanvas(svgStr, pw, ph);
    if(canvas) canvases.push({canvas:canvas, card:cards[ci], idx:ci});
  }
  if(canvases.length===0){alert('No cards to export');return}

  // Build a simple multi-image PDF manually
  // Using a minimal PDF builder
  var images = [];
  for(var i=0;i<canvases.length;i++){
    images.push(canvases[i].canvas.toDataURL('image/jpeg',0.92));
  }

  // Minimal PDF generator
  var pdf = buildPDFFromImages(images, pw, ph);
  var blob = new Blob([pdf], {type:'application/pdf'});
  var link = document.createElement('a');
  link.download = (gameTitle||'scout_cards').replace(/[^a-zA-Z0-9]/g,'_')+'.pdf';
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(function(){URL.revokeObjectURL(link.href)},5000);
  showToast('Saved '+link.download+' to your Downloads');try{jbObMark('export')}catch(_){}
}

// Minimal PDF builder (JPEG images, one per page, landscape)
function buildPDFFromImages(jpegDataUrls, imgW, imgH){
  // Page size: scale to fit landscape letter (792x612 pts) or use image aspect
  var pageW = 792, pageH = Math.round(pageW * imgH / imgW);
  var objs = [];
  var objOffsets = [];
  var xrefOffset;

  function addObj(content){
    var n = objs.length + 1;
    objs.push(n + ' 0 obj\n' + content + '\nendobj\n');
    return n;
  }

  // 1: Catalog
  addObj('<< /Type /Catalog /Pages 2 0 R >>');

  // Placeholder for Pages (will be obj 2)
  var pagesContent = ''; // filled later
  addObj('PLACEHOLDER');

  // Build pages and image objects
  var pageRefs = [];
  for(var i=0;i<jpegDataUrls.length;i++){
    var raw = atob(jpegDataUrls[i].split(',')[1]);
    var bytes = new Uint8Array(raw.length);
    for(var b=0;b<raw.length;b++) bytes[b] = raw.charCodeAt(b);

    // Image XObject
    var imgObjNum = addObj(
      '<< /Type /XObject /Subtype /Image /Width '+imgW+' /Height '+imgH+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\n'+
      'stream\n'
    );
    objs[imgObjNum-1] = imgObjNum + ' 0 obj\n' +
      '<< /Type /XObject /Subtype /Image /Width '+imgW+' /Height '+imgH+
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\n'+
      'stream\n' + raw + '\nendstream\nendobj\n';

    // Content stream
    var streamContent = 'q '+pageW+' 0 0 '+pageH+' 0 0 cm /Img'+i+' Do Q';
    var contentNum = addObj(
      '<< /Length '+streamContent.length+' >>\nstream\n'+streamContent+'\nendstream'
    );

    // Page
    var pageNum = addObj(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pageW+' '+pageH+']'+
      ' /Contents '+contentNum+' 0 R'+
      ' /Resources << /XObject << /Img'+i+' '+imgObjNum+' 0 R >> >> >>'
    );
    pageRefs.push(pageNum + ' 0 R');
  }

  // Fix Pages object
  objs[1] = '2 0 obj\n<< /Type /Pages /Kids ['+pageRefs.join(' ')+'] /Count '+pageRefs.length+' >>\nendobj\n';

  // Build PDF file
  var out = '%PDF-1.4\n';
  for(var i=0;i<objs.length;i++){
    objOffsets.push(out.length);
    out += objs[i];
  }
  xrefOffset = out.length;
  out += 'xref\n0 '+(objs.length+1)+'\n';
  out += '0000000000 65535 f \n';
  for(var i=0;i<objs.length;i++){
    out += ('0000000000'+objOffsets[i]).slice(-10)+' 00000 n \n';
  }
  out += 'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\n';
  out += 'startxref\n'+xrefOffset+'\n%%EOF';

  // Convert to binary
  var binArr = new Uint8Array(out.length);
  for(var i=0;i<out.length;i++) binArr[i] = out.charCodeAt(i) & 0xff;

  // Now we need to properly embed the JPEG binary data
  // The simple string approach above won't work for binary JPEG data
  // Let's use a different approach - build as ArrayBuffer segments

  // Actually, for simplicity and reliability, let's just export as individual PNGs in a zip
  // or do a simpler approach: open a print window

  return binArr;
}

// Uploaded team logo -> PNG data URL no bigger than 400px, kept with the branding settings.
function shrinkLogo(file){
  return new Promise(function(ok,no){
    var r=new FileReader();
    r.onload=function(){
      var im=new Image();
      im.onload=function(){
        var w=im.naturalWidth||im.width||400,h=im.naturalHeight||im.height||400,k=Math.min(1,400/Math.max(w,h));
        var c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
        c.getContext('2d').drawImage(im,0,0,c.width,c.height);
        try{ok(c.toDataURL('image/png'))}catch(e){no(e)}
      };
      im.onerror=no;im.src=r.result;
    };
    r.onerror=no;r.readAsDataURL(file);
  });
}
// ===== PLAY SHEET EXPORT =====
// One portrait page per card, laid out like a coach's playbook slide: the card on top (cropped to
// what is drawn on it), a title bar on top, and two note
// boxes underneath (fronts / coverage by default; both titles editable). Saved on the card as
// sheetTitle, sheetField ('L' | 'R' | 'N'), frontTitle, frontNotes, covTitle, coverageNotes.
// Text rule for the boxes: a line that starts with a term and a dash ("-Read- #2 attached…",
// "Mix - #2 detached…") shows the term in red; *stars* make any other words red.
var PS_W=1000,PS_H=1333,PS_BAR=84;            // design units; the page is 7.5in x 10in (3:4)
var PS_PX=2;                        // output pixels per design unit (2000 x 2666)
var PS_TOP_ASPECT=1000/530;         // preferred shape of the field area (wide, like a cropped card)
var PS_RED='#e8312a';
var PS_TEMPLATES=[
  {k:'def',name:'Defense',front:'FRONTS: ADJUSTMENTS/STUNTS',cov:'COVERAGE DETAILS:',
   ph1:'-Safeties - Will make all of the coverage calls\n-Rip/Liz - to set the front over to the strength',
   ph2:'-Read- #2 attached to the formation\n-Mix -#2 detached from the formation'},
  {k:'pass',name:'Offense pass',front:'PROTECTION & ROUTES:',cov:'QB READS & COACHING POINTS:',
   ph1:'-Line- Big on big, back checks the Will\n-Z- Dig at 12, settle in the window vs zone\n-H- Seam, bend away from the safety',
   ph2:'-Pre-snap- Find the post safety\n-Read- Seam to dig to Y hitch\n-vs Cover 0- Throw hot to the hitch'},
  {k:'run',name:'Offense run',front:'BLOCKING RULES:',cov:'BACKFIELD & READS:',
   ph1:'-PST- Base the 3 technique\n-PSG/C- Combo to the backside LB\n-Y- Reach the end man on the line',
   ph2:'-RB- Aim at the outside hip of the guard, one cut\n-QB- Read the backside end, pull if he crashes'}
];
function psTemplateFor(front,cov){for(var i=0;i<PS_TEMPLATES.length;i++){var t=PS_TEMPLATES[i];if(t.front===front&&t.cov===cov)return t}return null}
// ----- Team branding on the sheet: logo in the title box, team color on the frames and box
// titles, team name along the bottom. Uses Tools > Branding. Off with the toggle in the editor.
var psBrandCache=null;
function psHasBrand(){return !!(teamBranding&&(teamBranding.logoData||teamBranding.logoUrl||teamBranding.teamName))}
function psBrandOn(){try{return localStorage.getItem('jbSheetBrand')!=='0'}catch(_){return true}}
function psInk(hex){ // team color, unless it is too light to read on white
  var m=/^#?([0-9a-f]{6})$/i.exec(String(hex||''));if(!m)return '#000';
  var n=parseInt(m[1],16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255;
  var L=function(c){return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4)};
  return (0.2126*L(r)+0.7152*L(g)+0.0722*L(b))>0.45?'#000':'#'+m[1];
}
function psLoadLogo(){
  var src=teamBranding.logoData||teamBranding.logoUrl;
  if(!src)return Promise.resolve({img:null,problem:''});
  return new Promise(function(ok){
    var im=new Image(),fromLink=!teamBranding.logoData;
    if(fromLink)im.crossOrigin='anonymous';
    im.onload=function(){
      try{var t=document.createElement('canvas');t.width=t.height=4;var x=t.getContext('2d');x.drawImage(im,0,0,4,4);t.toDataURL()}
      catch(_){ok({img:null,problem:'link'});return}
      ok({img:im,problem:''});
    };
    im.onerror=function(){ok({img:null,problem:fromLink?'link':'file'})};
    im.src=src;
  });
}
// Juice Box logo for the title bar when the team has no logo (or branding is off).
var psJuicePromise=null;
function psJuiceLogo(){
  if(!psJuicePromise)psJuicePromise=new Promise(function(ok){
    var im=new Image();im.onload=function(){ok(im)};im.onerror=function(){ok(null)};im.src='jb-icon-white-256.png';
  });
  return psJuicePromise;
}
async function psBrand(){
  var juice=await psJuiceLogo(),r=await psBrandTeam();r.juice=juice;return r;
}
async function psBrandTeam(){
  if(!psHasBrand())return {on:false,has:false};
  if(!psBrandCache){var lg=await psLoadLogo();psBrandCache={img:lg.img,problem:lg.problem}}
  return {on:psBrandOn(),has:true,ink:psInk(teamBranding.primaryColor),name:teamBranding.teamName||'',img:psBrandCache.img,problem:psBrandCache.problem};
}
// ===== Brand picker shared by the Play sheet, Install sheet and Teaching card =====
// Each tool remembers its own choice (Team brand / Juice Box / Custom). The custom logo, color and
// name are shared, so a logo uploaded once shows up in every tool. Saved on this device.
var _jbCustomImg=null,_jbCustomSrc='';
function jbCustomBrand(){
  var d={color:'#8b5cf6',logo:'',name:''};
  try{var p=JSON.parse(localStorage.getItem('jbCustomBrand')||'null');
    if(!p){var o=JSON.parse(localStorage.getItem('jbTcBrand')||'null');if(o)p={color:o.color,logo:o.logo}}
    if(p){d.color=p.color||d.color;d.logo=p.logo||'';d.name=p.name||''}}catch(_){}
  return d;
}
function jbSaveCustomBrand(p){try{localStorage.setItem('jbCustomBrand',JSON.stringify(p))}catch(_){/* too big for storage: kept for this session only */_jbCustomMem=p}}
var _jbCustomMem=null;
function jbBrandMode(tool){
  var m=null;
  try{m=localStorage.getItem('jbBrandMode_'+tool);
    if(!m&&tool==='sheet'&&localStorage.getItem('jbSheetBrand')==='0')m='juice';
    if(!m&&tool==='tc'){var o=JSON.parse(localStorage.getItem('jbTcBrand')||'null');if(o&&o.mode)m=o.mode}}catch(_){}
  if(m!=='team'&&m!=='juice'&&m!=='custom')m=psHasBrand()?'team':'juice';
  return m;
}
function jbSetBrandMode(tool,m){try{localStorage.setItem('jbBrandMode_'+tool,m)}catch(_){}}
function jbLoadImg(src){return new Promise(function(ok){var im=new Image();im.onload=function(){ok(im)};im.onerror=function(){ok(null)};im.src=src})}
// Resolved brand for a tool. Same shape as psBrand() plus color (raw hex), src (logo URL for HTML) and mode.
// Logos that would disappear on the team-color bar get a backing plate automatically. The logo's own
// pixels are compared with the bar color: if most of the visible logo is too close to it (a navy logo
// on a navy bar, a white logo on a pale bar), the logo is set on a rounded white or dark plate. Logos
// that already fill their frame (a full badge or photo) are left alone. Every sheet, card and export
// gets the result because they all read the brand from jbBrandFor().
var _jbPlateCache={};
function jbLum(r,g,b){var f=function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)}
function jbLogoPlate(img,color){
  try{var w0=img.naturalWidth||img.width,h0=img.naturalHeight||img.height;if(!w0||!h0)return null;
    var k=jbPxColor(color);if(!k)return null;var n=parseInt(k.hex,16),bl=jbLum(n>>16,(n>>8)&255,n&255);
    var S=64,sc=Math.min(S/w0,S/h0),w=Math.max(1,Math.round(w0*sc)),h=Math.max(1,Math.round(h0*sc)),c=document.createElement('canvas');c.width=w;c.height=h;
    var x=c.getContext('2d');x.drawImage(img,0,0,w,h);var d=x.getImageData(0,0,w,h).data,tot=0,low=0,sum=0,opq=0;
    for(var i=0;i<d.length;i+=4){var al=d[i+3]/255;if(al<.5)continue;opq++;var l=jbLum(d[i],d[i+1],d[i+2]),cr=(Math.max(l,bl)+.05)/(Math.min(l,bl)+.05);tot++;sum+=l;if(cr<1.9)low++}
    if(!tot)return null;
    if(opq/(w*h)>.93)return null;           // fills its frame: it brings its own background
    if(low/tot<.45)return null;             // enough of the logo already stands out on the bar
    var avg=sum/tot,plate=avg>.6?'#161614':'#ffffff';
    var pl=jbPxColor(plate),pn=parseInt(pl.hex,16),pL=jbLum(pn>>16,(pn>>8)&255,pn&255);
    if((Math.max(pL,bl)+.05)/(Math.min(pL,bl)+.05)<1.3)plate=plate==='#ffffff'?'#f2f1ed':'#2a2a28';
    var P=Math.max(w0,h0),pad=Math.round(P*.12),o=document.createElement('canvas');o.width=w0+pad*2;o.height=h0+pad*2;var y=o.getContext('2d'),r=Math.round(Math.min(o.width,o.height)*.16);
    y.fillStyle=plate;y.beginPath();y.moveTo(r,0);y.arcTo(o.width,0,o.width,o.height,r);y.arcTo(o.width,o.height,0,o.height,r);y.arcTo(0,o.height,0,0,r);y.arcTo(0,0,o.width,0,r);y.closePath();y.fill();
    y.drawImage(img,pad,pad,w0,h0);return o;
  }catch(e){return null}                   // a logo linked from another site can't be read; leave it as is
}
async function jbBrandFor(tool){
  var b=await jbBrandFor0(tool);
  if(b&&b.on&&b.img&&b.color){var src0=b.src||'',hs=0;for(var hi=0;hi<src0.length;hi+=(src0.length>20000?7:1))hs=(hs*31+src0.charCodeAt(hi))|0;var key=hs+'|'+src0.length+'|'+b.color;
    // the bar is drawn in the team color, or in b.ink (black) when the team color is too light for the play sheet
    if(!(key in _jbPlateCache)){var pc=jbLogoPlate(b.img,b.color)||(b.ink&&b.ink.toLowerCase()!==String(b.color).toLowerCase()?jbLogoPlate(b.img,b.ink):null);_jbPlateCache[key]=pc?{c:pc,u:pc.toDataURL('image/png')}:null}
    var hit=_jbPlateCache[key];if(hit){b=Object.assign({},b,{img:hit.c,src:hit.u,plated:true})}}
  return b;
}
async function jbBrandFor0(tool){
  var mode=jbBrandMode(tool),juice=await psJuiceLogo();
  if(mode==='custom'){
    var p=_jbCustomMem||jbCustomBrand();
    if(p.logo&&_jbCustomSrc!==p.logo){_jbCustomSrc=p.logo;_jbCustomImg=await jbLoadImg(p.logo)}
    return {mode:'custom',on:true,has:true,ink:psInk(p.color),color:p.color,img:p.logo?_jbCustomImg:null,src:p.logo||'',name:p.name||'',juice:juice,problem:''};
  }
  if(mode==='team'&&psHasBrand()){
    var b=await psBrandTeam();b.on=true;b.mode='team';b.color=teamBranding.primaryColor||'#8b5cf6';b.src=teamBranding.logoData||teamBranding.logoUrl||'';b.juice=juice;return b;
  }
  return {mode:mode,on:false,has:false,juice:juice,color:'#8b5cf6',src:'jb-icon-white-256.png',name:'Juice Box Football',problem:''};
}
function jbBrandPickerHTML(tool){
  var m=jbBrandMode(tool),p=_jbCustomMem||jbCustomBrand();
  var h='<div class="jb-bp" data-bp="'+tool+'"><div class="jb-bp-seg" role="group" aria-label="Branding">';
  [['team','Team brand'],['juice','Juice Box'],['custom','Custom']].forEach(function(o){
    h+='<button type="button" data-bpm="'+o[0]+'" class="'+(m===o[0]?'on':'')+'" aria-pressed="'+(m===o[0]?'true':'false')+'">'+o[1]+'</button>'});
  h+='</div><div class="jb-bp-custom"'+(m==='custom'?'':' hidden')+'>';
  h+='<input type="file" class="jb-bp-file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="display:none"/>';
  h+='<button type="button" class="jb-bp-pick">'+(p.logo?'Change logo':'Upload logo')+'</button>';
  h+='<img class="jb-bp-prev" alt="Custom logo" '+(p.logo?'src="'+p.logo+'"':'hidden')+'/>';
  h+='<label class="jb-bp-color">Color <input type="color" value="'+esc(p.color)+'"/></label>';
  h+='<input type="text" class="jb-bp-name" maxlength="40" placeholder="Name (optional)" value="'+esc(p.name)+'"/>';
  h+='</div><p class="jb-bp-note"'+(m==='team'&&!psHasBrand()?'':' hidden')+'>No team brand yet. Set one in Account &rarr; Team branding, or use Custom.</p></div>';
  return h;
}
function jbBindBrandPicker(root,tool,onChange){
  var el=root.querySelector('.jb-bp[data-bp="'+tool+'"]');if(!el)return;
  var t=0,soon=function(){clearTimeout(t);t=setTimeout(onChange,120)};
  var cur=function(){return _jbCustomMem||jbCustomBrand()};
  var setMode=function(m){jbSetBrandMode(tool,m);
    el.querySelectorAll('[data-bpm]').forEach(function(x){var on=x.getAttribute('data-bpm')===m;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false')});
    el.querySelector('.jb-bp-custom').hidden=m!=='custom';el.querySelector('.jb-bp-note').hidden=!(m==='team'&&!psHasBrand())};
  el.querySelectorAll('[data-bpm]').forEach(function(b){b.addEventListener('click',function(e){e.stopPropagation();
    var m=b.getAttribute('data-bpm');setMode(m);if(m==='custom'&&!cur().logo)el.querySelector('.jb-bp-file').click();onChange()})});
  el.querySelector('.jb-bp-pick').addEventListener('click',function(e){e.stopPropagation();el.querySelector('.jb-bp-file').click()});
  el.querySelector('.jb-bp-file').addEventListener('change',function(){
    var f=this.files&&this.files[0];if(!f)return;
    tcShrinkLogo(f,function(url){if(!url)return;var p=cur();p.logo=url;jbSaveCustomBrand(p);setMode('custom');
      var pv=el.querySelector('.jb-bp-prev');pv.src=url;pv.hidden=false;el.querySelector('.jb-bp-pick').textContent='Change logo';onChange()});
  });
  el.querySelector('.jb-bp-color input').addEventListener('input',function(e){e.stopPropagation();var p=cur();p.color=this.value;jbSaveCustomBrand(p);soon()});
  el.querySelector('.jb-bp-name').addEventListener('input',function(e){e.stopPropagation();var p=cur();p.name=this.value;jbSaveCustomBrand(p);soon()});
}
function psDefaultTitles(){
  var d={front:'FRONTS: ADJUSTMENTS/STUNTS',cov:'COVERAGE DETAILS:'};
  try{var s=JSON.parse(localStorage.getItem('jbSheetTitles')||'null');if(s&&s.front)d.front=s.front;if(s&&s.cov)d.cov=s.cov}catch(_){}
  return d;
}
function psFieldDefault(card){return card.hash==='L'?'R':card.hash==='R'?'L':'N'}
// The sheet layouts, grouped by what the page is for. Names lead with how many plays fit.
var PS_LAYOUTS=[['One play',[['notes','1 play + notes','Two note boxes'],['concept','1 play + tables','Concept rules']]],
  ['Plays with assignments',[['stack','2 plays + rules','By position'],['grid','4 plays + rules','By position']]],
  ['Drawings only',[['two','2 plays','Stacked'],['four','4 plays','By formation'],['six','6 plays','Package']]]];
function psLayIcon(k){var r=function(x,y,w,h,f){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1.5"'+(f?' class="f"':'')+'/>'},l=function(x,y,w){return '<line x1="'+x+'" y1="'+y+'" x2="'+(x+w)+'" y2="'+y+'"/>'},s='';
  if(k==='notes')s=r(3,3,30,17,1)+r(3,23,14,14)+r(19,23,14,14);
  else if(k==='concept')s=r(3,3,30,15,1)+r(3,21,9,16)+r(14,21,9,16)+r(25,21,8,16);
  else if(k==='stack')s=r(3,3,15,16,1)+r(3,21,15,16,1)+r(20,3,13,34)+l(22,10,9)+l(22,16,9)+l(22,22,9)+l(22,28,9);
  else if(k==='grid')s=r(3,3,14,9,1)+r(19,3,14,9,1)+r(3,14,14,9,1)+r(19,14,14,9,1)+r(3,25,30,12)+l(6,29,24)+l(6,33,24);
  else if(k==='two')s=r(3,3,30,16,1)+r(3,21,30,16,1);
  else if(k==='four')s=r(2,7,15,12,1)+r(19,7,15,12,1)+r(2,21,15,12,1)+r(19,21,15,12,1);
  else s=r(2,7,9.5,12,1)+r(13.2,7,9.5,12,1)+r(24.5,7,9.5,12,1)+r(2,21,9.5,12,1)+r(13.2,21,9.5,12,1)+r(24.5,21,9.5,12,1);
  return '<svg viewBox="0 0 36 40" aria-hidden="true">'+s+'</svg>'}
function psSheet(card){
  var t=psDefaultTitles();
  return {
    title:card.sheetTitle!=null?card.sheetTitle:String(card.play||'').toUpperCase(),
    field:card.sheetField||psFieldDefault(card),
    frontTitle:card.frontTitle||t.front,frontNotes:card.frontNotes||'',
    covTitle:card.covTitle||t.cov,coverageNotes:card.coverageNotes||'',
    layout:card.sheetLayout||'notes',
    plays:card.sheetPlays&&card.sheetPlays.length?card.sheetPlays.map(function(p){var old=p.tag==null&&card.sheetLayout==='stack';return {id:p.id,cap:old?'':(p.cap||''),tag:p.tag!=null?p.tag:(old?p.cap||'':''),z:p.z||1,x:p.x==null?.5:p.x,y:p.y==null?.5:p.y}}):[{id:card.id,cap:'',tag:'',z:1,x:.5,y:.5}],
    capOn:card.sheetCapOn!=null?!!card.sheetCapOn:(card.sheetLayout||'notes')!=='stack',
    only:card.sheetOnly||'',player:!!card.sheetPlayer,
    zoom:card.sheetZoom?{z:card.sheetZoom.z||1,x:card.sheetZoom.x==null?.5:card.sheetZoom.x,y:card.sheetZoom.y==null?.5:card.sheetZoom.y}:{z:1,x:.5,y:.5},
    heads:{pos:(card.sheetHeads&&card.sheetHeads.pos!=null)?card.sheetHeads.pos:'POS',a:(card.sheetHeads&&card.sheetHeads.a!=null)?card.sheetHeads.a:'RULES AND ASSIGNMENT',n:(card.sheetHeads&&card.sheetHeads.n!=null)?card.sheetHeads.n:'NOTES',t:(card.sheetHeads&&card.sheetHeads.t!=null)?card.sheetHeads.t:'TECHNIQUE'},
    col3:!!card.sheetCol3,cx:psCxNorm(card.sheetCx),
    rows:card.sheetRows&&card.sheetRows.length?card.sheetRows.map(function(r){return {pos:r.pos||'',a:r.a||'',n:r.n||'',t:r.t||''}}):psCovRules(psRowPreset(psDefaultRowKind(card)),card),
    pkg:{head:card.sheetPkgHead!=null?card.sheetPkgHead:'COACHING POINTS',sec:card.sheetPkgSec!=null?card.sheetPkgSec:''},
    side:card.sheetSide?{title:card.sheetSide.title==='WR RULES'?'NOTES':(card.sheetSide.title||''),text:card.sheetSide.text||''}:{title:'NOTES',text:''}
  };
}
// ----- Assignment layouts: plays across the top, a position-by-position rules table below.
var PS_ROW_PRESETS={
  run:['PST','PSG','C','BSG','BST','TE','WR','WR','RB','QB'],
  pass:['LINE','X','Z','Y','H','RB','QB'],
  def:['DE','DT','NT','DE','SAM','MIKE','WILL','CB','CB','SS','FS']
};
// A coverage drawn from the Coverage buttons fills each defensive row's rule on a fresh sheet.
function psCovRules(rows,card){var R=card&&card.covRules;if(!R)return rows;
  rows.forEach(function(r){var p=(r.pos||'').toUpperCase(),grp=/^(SS|FS|S|BS)$/.test(p)?'S':/^(SAM|MIKE|WILL|M|W|J|B|LB|\$)$/.test(p)?'LB':/^(CB|C)$/.test(p)?'CB':/^(DE|DT|NT|E|T|N)$/.test(p)?'DL':'';
    var t=R[p]||(grp==='S'&&R.S)||(grp==='LB'&&R.LB)||(grp==='CB'&&R.CB)||(grp==='DL'&&R.DE)||R.ALL||'';
    if(!t&&grp==='S')t=R.FS||R.SS||'';if(!t&&grp==='LB')t=R.MIKE||R.WILL||R.SAM||'';if(t&&!r.a)r.a=t});return rows}
// "Print for" groups on the rules table (matched on the POS cell) for position-group copies.
var PS_GROUPS=[['','All positions',null],['ol','Offensive line',/^(L|LINE|OL|PST|PSG|C|BSG|BST|LT|LG|RG|RT|T|G|OT|OG)$/i],
  ['skill','Receivers and tight ends',/^(X|Y|Z|H|F|A|WR\d*|TE|SL|SLOT|R)$/i],['backs','Backs (RB, QB)',/^(RB|QB|FB|TB|HB|B)$/i],
  ['dl','Defensive line',/^(DE|DT|NT|E|T|N|DL|[0-9]T|TECH)$/i],['lb','Linebackers',/^(SAM|MIKE|WILL|M|W|S|J|JACK|B|BUCK|LB|OLB|ILB|\$|STAR|SPUR|APEX)$/i],
  ['db','Secondary',/^(CB|C|SS|FS|BS|NB|DB|NICKEL|SAFETY|CORNER|FC|BC)$/i]];
function psRowPreset(kind){return (PS_ROW_PRESETS[kind]||PS_ROW_PRESETS.run).map(function(p){return {pos:p,a:'',n:''}})}
function psDefaultRowKind(card){
  if(card.frontTitle||card.covTitle){var t0=psTemplateFor(card.frontTitle||'',card.covTitle||'');if(t0)return t0.k}
  var tg=card.tags||[];
  if(viewPerspective==='off'||tg.length){if(tg.some(function(x){return /^(Pass|Play Action|Boot|Screen)$/.test(x)}))return 'pass';if(tg.some(function(x){return /^(Run|RPO)$/.test(x)}))return 'run'}
  var t=psTemplateFor(psDefaultTitles().front,psDefaultTitles().cov);return t?t.k:(viewPerspective==='off'?'run':'def')}
function psLayoutSlots(layout){return layout==='concept'?1:layout==='six'?6:layout==='grid'||layout==='four'?4:layout==='stack'||layout==='two'?2:1}
function psCardById(id){for(var i=0;i<cards.length;i++)if(cards[i].id===id)return cards[i];return null}
// Field pictures for the plays on an assignment sheet (same crop as the normal sheet).
async function psFieldsFor(sh,cache){
  var out=[];
  for(var i=0;i<sh.plays.length&&i<psLayoutSlots(sh.layout);i++){
    var c=psCardById(sh.plays[i].id);if(!c){out.push(null);continue}
    if(cache&&cache[c.id]){out.push(cache[c.id]);continue}
    var f=await psFieldImage(c);if(cache)cache[c.id]=f;out.push(f);
  }
  return out;
}
// Draw a play picture into a box, fit to the box at zoom 1; zs.z zooms, zs.x/zs.y is the point kept
// in the middle. Returns where it landed so the editor can drag it.
var _psHits=null;
function psDrawZoomed(ctx,img,x,y,w,h,zs,pad){
  pad=pad||0;var cw=img.width,ch=img.height,base=Math.min((w-2*pad)/cw,(h-2*pad)/ch),z=(zs&&zs.z)||1,k=base*z,dw=cw*k,dh=ch*k;
  var fx=zs&&zs.x!=null?zs.x:.5,fy=zs&&zs.y!=null?zs.y:.5,dx=x+w/2-fx*dw,dy=y+h/2-fy*dh;
  // Bigger than the box: no gap at an edge. Smaller: it can sit anywhere inside the box.
  if(dw>=w)dx=Math.min(x,Math.max(x+w-dw,dx));else dx=Math.max(x,Math.min(x+w-dw,dx));
  if(dh>=h)dy=Math.min(y,Math.max(y+h-dh,dy));else dy=Math.max(y,Math.min(y+h-dh,dy));
  if(zs){zs.x=(x+w/2-dx)/dw;zs.y=(y+h/2-dy)/dh}
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(img,dx,dy,dw,dh);ctx.restore();
  return {dw:dw,dh:dh};
}
function psHit(kind,i,x,y,w,h,extra){if(!_psHits)return;var r={kind:kind,i:i,x:x,y:y+PS_BAR,w:w,h:h};if(extra)Object.assign(r,extra);_psHits.push(r)}
function psFitCell(ctx,text,w,h,max,min,bold){
  for(var sz=max;sz>=min;sz--){var lay=psLayout(ctx,text,w,sz,1.15);if(lay.height<=h)return {lay:lay,size:sz}}
  return {lay:psLayout(ctx,text,w,min,1.15),size:min,over:true};
}
// Draws the plays and the rules table under the title bar. Coordinates are below the bar.
function psDrawAssign(ctx,fields,sh,B,ink,footH){
  var H0=PS_H-PS_BAR-footH,m=12,W=PS_W-2*m,frame=B?ink:'#111';
  // Only the slots with a play are drawn, so 3 plays make a 2x2 with one open corner and 1 play fills the space.
  var items=[];sh.plays.slice(0,psLayoutSlots(sh.layout)).forEach(function(p,i){var c=p&&p.id!=null?psCardById(p.id):null;if(c)items.push({p:p,c:c,f:fields[i],slot:i})});
  if(!items.length)items=[{p:null,c:null,f:null}];
  var n=items.length,daH=Math.round(H0*0.5),y=m;
  ctx.lineWidth=3;ctx.strokeStyle=frame;
  function drawField(f,x,yy,w,h,it){
    ctx.fillStyle='#fff';ctx.fillRect(x,yy,w,h);
    if(f&&f.canvas){var r=psDrawZoomed(ctx,f.canvas,x+2,yy+2,w-4,h-4,it&&it.p,4);if(it&&it.p)psHit('play',it.slot,x,yy,w,h,{dw:r.dw,dh:r.dh})}
    else{ctx.fillStyle='#9a9a96';ctx.font=psFont(16,false);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Pick a play',x+w/2,yy+h/2);ctx.textAlign='left'}
    ctx.strokeRect(x,yy,w,h);
  }
  var capOf=function(it){var p=it.p,c=it.c;return (p&&p.cap)||(c?[c.play,c.dd].filter(Boolean).join(' · '):'')};
  var capOn=sh.capOn!==false,capH=capOn?34:0;
  function drawCell(it,cx,cy,cw,ch){
    drawField(it.f,cx,cy,cw,ch-capH,it);
    if(capOn){ctx.fillStyle='#d9d9d6';ctx.fillRect(cx,cy+ch-capH,cw,capH);ctx.strokeRect(cx,cy+ch-capH,cw,capH);
      if(it.c){psHit('cap',it.slot,cx,cy+ch-capH,cw,capH);var cap=capOf(it);
        if(cap)psRunLine(ctx,cap,cx+cw/2,cy+ch-capH/2+1,cw-20,{max:20,min:11,align:'center'})}}
    if(it.c){var tag=it.p&&it.p.tag||'',tw=Math.max(90,(tag?psRunLine(ctx,tag,0,0,cw-40,{max:18,min:11},true).width:0)+28);
      psHit('tag',it.slot,cx,cy,tw+6,36);
      if(tag){ctx.fillStyle=B&&B.color?B.color:'#8b5cf6';ctx.globalAlpha=.35;ctx.fillRect(cx+2,cy+2,tw,32);ctx.globalAlpha=1;
        psRunLine(ctx,tag,cx+14,cy+19,cw-40,{max:18,min:11})}}
  }
  if(sh.layout==='grid'){
    var cols=n===1?1:2,rows=n<=2?1:2,cw=W/cols,chH=(daH-m)/rows;
    for(var i=0;i<n;i++)drawCell(items[i],m+(i%cols)*cw,y+Math.floor(i/cols)*chH,cw,chH);
  }else{
    var rh=(daH-m)/n;
    for(var j=0;j<n;j++)drawCell(items[j],m,y+j*rh,W,rh);
  }
  // Rules table
  var ty=y+daH,th=H0-ty-m,headH=38,posW=96,side=sh.layout==='stack',hideN=!!sh.player,c3=sh.layout==='grid'&&!!sh.col3,noteW=hideN?0:(side?300:c3?Math.round((W-posW)/3):270),techW=c3?(hideN?Math.round((W-posW)/2):noteW):0,asgW=W-posW-noteW-techW;
  var allRows=sh.rows.length?sh.rows:[{pos:'',a:'',n:''}],grp=PS_GROUPS.filter(function(g){return g[0]===sh.only})[0];
  var rowIx=[];allRows.forEach(function(r,i){if(!grp||!grp[2]||grp[2].test((r.pos||'').trim()))rowIx.push(i)});if(!rowIx.length)rowIx=allRows.map(function(_,i){return i});
  var rows=rowIx.map(function(i){return allRows[i]}),rH=Math.min(c3?96:54,(th-headH)/rows.length);
  ctx.fillStyle=frame;ctx.fillRect(m,ty,W,headH);
  ctx.fillStyle='#fff';ctx.font=psFont(21,true);ctx.textBaseline='middle';ctx.textAlign='center';
  var hd=sh.heads||{pos:'POS',a:'RULES AND ASSIGNMENT',n:'NOTES',t:'TECHNIQUE'},headAt=function(t,x,w){psRunLine(ctx,t,x+w/2,ty+headH/2+1,w-14,{max:21,min:10,bold:true,color:'#fff',align:'center'})};
  if(hd.pos)headAt(hd.pos,m,posW);
  if(hd.a)headAt(hd.a,m+posW,asgW);
  if(c3){if(hd.t)headAt(hd.t,m+posW+asgW,techW);psHit('head',3,m+posW+asgW,ty,techW,headH)}
  psHit('head',0,m,ty,posW,headH);psHit('head',1,m+posW,ty,asgW,headH);if(!hideN)psHit('head',2,m+posW+asgW+techW,ty,noteW,headH);
  // Player copy: the Notes column and the side box are the coach's, so neither is drawn (or put in the PDF text).
  var sideTitle=hideN?'':side?(sh.side.title||''):hd.n;
  if(sideTitle)headAt(sideTitle,m+posW+asgW+techW,noteW);
  ctx.textAlign='left';
  ctx.fillStyle='#fff';ctx.fillRect(m+posW-1,ty,2,headH);if(c3)ctx.fillRect(m+posW+asgW-1,ty,2,headH);if(!hideN)ctx.fillRect(m+posW+asgW+techW-1,ty,2,headH);
  var ry=ty+headH,noN=side||hideN;
  rows.forEach(function(r,i){
    var yy=ry+i*rH,shade=i%2?'#e3e4e6':'#cfd1d5',oi=rowIx[i];
    psHit('pos',oi,m,yy,posW,rH);psHit('a',oi,m+posW,yy,asgW,rH);if(c3)psHit('t',oi,m+posW+asgW,yy,techW,rH);if(!noN)psHit('n',oi,m+posW+asgW+techW,yy,noteW,rH);
    ctx.fillStyle=shade;ctx.fillRect(m,yy,posW+asgW+techW+(noN?0:noteW),rH);
    ctx.fillStyle='#fff';ctx.fillRect(m,yy+rH-2,posW+asgW+techW+(noN?0:noteW),2);ctx.fillRect(m+posW-1,yy,2,rH);if(c3)ctx.fillRect(m+posW+asgW-1,yy,2,rH);if(!noN)ctx.fillRect(m+posW+asgW+techW-1,yy,2,rH);
    if(r.pos)psRunLine(ctx,r.pos,m+posW/2,yy+rH/2,posW-12,{max:21,min:10,bold:true,align:'center'});
    if(r.a){var fa=psFitCell(ctx,r.a,asgW-20,rH-8,18,10);psDrawLines(ctx,fa.lay,m+posW+10,yy+(rH-fa.lay.height)/2-1,fa.size,1.15)}
    if(c3&&r.t){var ft3=psFitCell(ctx,r.t,techW-20,rH-8,17,10);psDrawLines(ctx,ft3.lay,m+posW+asgW+10,yy+(rH-ft3.lay.height)/2-1,ft3.size,1.15)}
    if(!noN&&r.n){var fn=psFitCell(ctx,r.n,noteW-20,rH-8,17,10);psDrawLines(ctx,fn.lay,m+posW+asgW+techW+10,yy+(rH-fn.lay.height)/2-1,fn.size,1.15)}
  });
  if(side&&!hideN){
    var sx=m+posW+asgW+6,sw=noteW-6,sh2=rows.length*rH;psHit('side',0,sx,ry,sw,sh2);
    ctx.fillStyle='#cfd1d5';ctx.fillRect(sx,ry,sw,sh2);ctx.lineWidth=2;ctx.strokeStyle=frame;ctx.strokeRect(sx,ry,sw,sh2);
    if(sh.side.text){var steps=[18,17,16,15,14,13,12,11,10],lay=null,sz=10;for(var q=0;q<steps.length;q++){lay=psLayout(ctx,sh.side.text,sw-24,steps[q],1.3);sz=steps[q];if(lay.height<=sh2-20)break}
      psDrawLines(ctx,lay,sx+12,ry+8,sz,1.3)}
  }
}
// Concept sheet: a description and three facts across the top, one large play, a table with a
// column per player (route notes), and two titled boxes underneath (protection, quarterback).
function psCxNorm(c){
  c=c||{};var kv=Array.isArray(c.kv)?c.kv:[],cols=Array.isArray(c.cols)?c.cols:[],rows=Array.isArray(c.rows)?c.rows:[],dk=['BUCKET','PROB DEF.','BEATER DEF.'],dr=['DEPTH','NOTE','PRESSURE',''];
  return {desc:String(c.desc||''),corner:c.corner!=null?String(c.corner):'ROUTE NOTES',
    kv:[0,1,2].map(function(i){var p=kv[i]||[];return [p[0]!=null?String(p[0]):dk[i],String(p[1]||'')]}),
    cols:[0,1,2,3,4].map(function(i){return String(cols[i]||'')}),
    rows:[0,1,2,3].map(function(i){var r=rows[i]||{};return {h:r.h!=null?String(r.h):dr[i],c:[0,1,2,3,4].map(function(j){return String((r.c||[])[j]||'')})}})};
}
function psCxForm(cx){
  var h='<label class="ps-f"><span>Description</span><textarea id="psCxDesc" rows="2" placeholder="Boundary 3 receiver spacing concept with a 2 receiver concept to the field">'+esc(cx.desc)+'</textarea></label>';
  h+='<div class="ps-f"><span>Facts (top right)</span>'+cx.kv.map(function(p,i){return '<div class="ps-arow"><input class="ps-asg" data-cxk="'+i+'" value="'+esc(p[0])+'" aria-label="Fact '+(i+1)+' label"/><input class="ps-asg" data-cxv="'+i+'" value="'+esc(p[1])+'" placeholder="Value" aria-label="Fact '+(i+1)+' value"/></div>'}).join('')+'</div>';
  h+='<div class="ps-f"><span>Table (blank columns and rows are left off)</span><div class="ps-cxgrid"><input id="psCxCorner" value="'+esc(cx.corner)+'" aria-label="Table corner title"/>'+
    cx.cols.map(function(c,j){return '<input data-cxc="'+j+'" value="'+esc(c)+'" placeholder="'+['X','H','Y','Z','RB'][j]+'" aria-label="Column '+(j+1)+' title"/>'}).join('')+
    cx.rows.map(function(r,i){return '<input class="ps-cxh" data-cxr="'+i+'" value="'+esc(r.h)+'" placeholder="Row" aria-label="Row '+(i+1)+' title"/>'+r.c.map(function(v,j){return '<input data-cxcell="'+i+','+j+'" value="'+esc(v)+'" aria-label="Row '+(i+1)+', column '+(j+1)+'"/>'}).join('')}).join('')+'</div></div>';
  return h+'<p class="ps-hint">Every box on this sheet takes bold, colour and size. The two boxes below print under the table (for example protection notes and quarterback notes). Drag the play in the preview to move it; scroll or pinch on it to zoom.</p>';
}
function psCxRead(ov,asg){
  if(asg.layout!=='concept'||!asg.cx)return;var q=function(s){return ov.querySelector(s)},d=q('#psCxDesc');if(!d)return;
  asg.cx.desc=d.value;asg.cx.corner=q('#psCxCorner').value;
  asg.cx.kv.forEach(function(p,i){p[0]=q('[data-cxk="'+i+'"]').value;p[1]=q('[data-cxv="'+i+'"]').value});
  asg.cx.cols=asg.cx.cols.map(function(_,j){return q('[data-cxc="'+j+'"]').value});
  asg.cx.rows.forEach(function(r,i){r.h=q('[data-cxr="'+i+'"]').value;r.c=r.c.map(function(_,j){return q('[data-cxcell="'+i+','+j+'"]').value})});
}
function psDrawConcept(ctx,fields,sh,B,ink,footH){
  var H0=PS_H-PS_BAR-footH,m=12,W=PS_W-2*m,frame=B?ink:'#111',cx=sh.cx||psCxNorm(null),y=m;
  // one line of text centred in a cell, shrunk to fit
  function cell(t,x,yy,w,h,bold,col,max){if(String(t||'').trim())psRunLine(ctx,t,x+w/2,yy+h/2+1,w-12,{max:max||20,min:9,bold:bold,color:col||'#111',align:'center'});ctx.textAlign='left'}
  function box(x,yy,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,yy,w,h);ctx.strokeRect(x,yy,w,h)}
  ctx.lineWidth=2.5;ctx.strokeStyle=frame;
  // description + facts
  var kvW=Math.round(W*.38),dW=W-kvW-m,bandH=120,kh=bandH/3,kl=Math.round(kvW*.42);
  box(m,y,dW,bandH,'#fff');psHit('cxdesc',0,m,y,dW,bandH);
  if(cx.desc){var fd=psFitCell(ctx,cx.desc,dW-24,bandH-14,22,11);psDrawLines(ctx,fd.lay,m+12,y+(bandH-fd.lay.height)/2-1,fd.size,1.15)}
  cx.kv.forEach(function(p,i){var x=m+dW+m,yy=y+i*kh;box(x,yy,kl,kh,'#d9d9d6');box(x+kl,yy,kvW-kl,kh,'#fff');cell(p[0],x,yy,kl,kh,true,null,19);cell(p[1],x+kl,yy,kvW-kl,kh,true,null,20)});
  y+=bandH+m;
  // the play
  var fh=Math.round(H0*.40),p=sh.plays[0]||null,c=p&&p.id!=null?psCardById(p.id):null,f=fields[0];
  ctx.fillStyle='#fff';ctx.fillRect(m,y,W,fh);
  if(c&&f&&f.canvas){var r=psDrawZoomed(ctx,f.canvas,m+2,y+2,W-4,fh-4,p,4);psHit('play',0,m,y,W,fh,{dw:r.dw,dh:r.dh})}
  else{ctx.fillStyle='#9a9a96';ctx.font=psFont(18,false);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Pick a play',PS_W/2,y+fh/2);ctx.textAlign='left'}
  ctx.strokeRect(m,y,W,fh);y+=fh+m;
  // table: only the columns and rows that have something in them (a blank sheet shows 4 x 3)
  var cols=[];cx.cols.forEach(function(t,j){if(t.trim()||cx.rows.some(function(r){return r.c[j].trim()}))cols.push(j)});if(!cols.length)cols=[0,1,2,3];
  var rows=cx.rows.filter(function(r){return r.h.trim()||r.c.some(function(v){return v.trim()})});if(!rows.length)rows=cx.rows.slice(0,3);
  var hH=40,rH=38,lw=170,cw=(W-lw)/cols.length;
  box(m,y,lw,hH,frame);cell(cx.corner,m,y,lw,hH,true,'#fff',20);
  cols.forEach(function(j,k){box(m+lw+k*cw,y,cw,hH,'#d9d9d6');cell(cx.cols[j],m+lw+k*cw,y,cw,hH,true,null,20)});
  rows.forEach(function(rw,i){var yy=y+hH+i*rH;box(m,yy,lw,rH,'#fff');cell(rw.h,m,yy,lw,rH,true,null,19);
    cols.forEach(function(j,k){box(m+lw+k*cw,yy,cw,rH,'#fff');cell(rw.c[j],m+lw+k*cw,yy,cw,rH,false,null,17)})});
  y+=hH+rows.length*rH+m;
  // two titled boxes
  var gw=(W-m)/2,bh=H0-y-m,tH=40,pad=14;
  [[sh.frontTitle,m,'ft','fn'],[sh.covTitle,m+gw+m,'ct','cn']].forEach(function(q){
    box(q[1],y,gw,bh,'#fff');box(q[1],y,gw,tH,frame);cell(q[0],q[1],y,gw,tH,true,'#fff',22);psHit(q[2],0,q[1],y,gw,tH);psHit(q[3],0,q[1],y+tH,gw,bh-tH)});
  var fit=psFitText(ctx,sh.frontNotes,sh.coverageNotes,gw-2*pad,bh-tH-pad);
  psDrawLines(ctx,fit.a,m+pad,y+tH+2,fit.size,fit.lh);psDrawLines(ctx,fit.b,m+gw+m+pad,y+tH+2,fit.size,fit.lh);
  return fit;
}
// Two plays, full page: one over the other, each under its own "PLAY: name" bar.
function psTwoName(p){var c=p&&p.id!=null?psCardById(p.id):null;return (p&&p.cap)||(c?'PLAY: '+(c.play||''):'')}
function psDrawTwo(ctx,fields,sh,footH,drawBar){
  var H0=PS_H-PS_BAR-footH,fh=(H0-PS_BAR)/2;
  for(var i=0;i<2;i++){
    var p=sh.plays[i]||null,c=p&&p.id!=null?psCardById(p.id):null,f=fields[i],y=i?fh+PS_BAR:0;
    if(i){drawBar(fh,psTwoName(p));psHit('cap',1,0,fh,PS_W,PS_BAR)}
    ctx.fillStyle='#fff';ctx.fillRect(0,y,PS_W,fh);
    if(c&&f&&f.canvas){var r=psDrawZoomed(ctx,f.canvas,6,y+6,PS_W-12,fh-12,p,0);psHit('play',i,6,y+6,PS_W-12,fh-12,{dw:r.dw,dh:r.dh})}
    else{ctx.fillStyle='#9a9a96';ctx.font=psFont(18,false);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Pick a play',PS_W/2,y+fh/2);ctx.textAlign='left'}
  }
}
// Package sheet: coaching points in two columns across the top, then up to six plays in a 3x2 grid,
// each with its name top-left and its number top-right. Landscape, like the four-formation layout.
function psSixName(p,c){return (p&&p.cap)||(c&&c.play)||''}
function psDrawSix(ctx,fields,sh,B,ink,footH){
  var H0=PS_H-PS_BAR-footH,bar=B&&B.ink&&B.ink!=='#000'?B.ink:'#262626',frame=B?ink:'#111',bandH=48,m=14,pk=sh.pkg||{head:'COACHING POINTS',sec:''};
  function band(t,y){ctx.fillStyle='#fff';ctx.fillRect(0,y,PS_W,bandH);ctx.globalAlpha=.86;ctx.fillStyle=bar;ctx.fillRect(0,y+2,PS_W,bandH-2);ctx.globalAlpha=1;
    if(t)psRunLine(ctx,t,PS_W/2,y+bandH/2+2,PS_W-60,{max:26,min:14,bold:true,italic:true,color:'#fff',align:'center'})}
  var y=0;band(pk.head||'',y);psHit('pkg',0,0,y,PS_W,bandH);y+=bandH;
  var ptsH=Math.round(H0*.25),colW=(PS_W-3*36)/2;
  ctx.fillStyle='#e3e3e3';ctx.fillRect(0,y,PS_W,ptsH);
  psHit('fn',0,0,y,PS_W/2,ptsH);psHit('cn',0,PS_W/2,y,PS_W/2,ptsH);
  var fit=psFitText(ctx,sh.frontNotes,sh.coverageNotes,colW,ptsH-24);
  psDrawLines(ctx,fit.a,36,y+6,fit.size,fit.lh);psDrawLines(ctx,fit.b,36*2+colW,y+6,fit.size,fit.lh);
  y+=ptsH+4;
  if(pk.sec){band(pk.sec,y);psHit('pkg',1,0,y,PS_W,bandH);y+=bandH}
  var gy=y+m,gap=12,cw=(PS_W-2*m-2*gap)/3,ch=(H0-gy-m-gap)/2,nameH=38;
  for(var i=0;i<6;i++){
    var p=sh.plays[i]||null,c=p&&p.id!=null?psCardById(p.id):null,f=fields[i],x=m+(i%3)*(cw+gap),yy=gy+Math.floor(i/3)*(ch+gap);
    ctx.fillStyle='#fff';ctx.fillRect(x,yy,cw,ch);
    if(c&&f&&f.canvas){var r=psDrawZoomed(ctx,f.canvas,x+4,yy+nameH,cw-8,ch-nameH-4,p,0);psHit('play',i,x+4,yy+nameH,cw-8,ch-nameH-4,{dw:r.dw,dh:r.dh})}
    else{ctx.fillStyle='#9a9a96';ctx.font=psFont(16,false);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Pick a play',x+cw/2,yy+ch/2+10);ctx.textAlign='left'}
    ctx.lineWidth=3;ctx.strokeStyle=frame;ctx.strokeRect(x,yy,cw,ch);
    psHit('cap',i,x,yy,cw-40,nameH);
    var nm=c?psSixName(p,c):'';
    if(nm)psRunLine(ctx,nm,x+12,yy+nameH/2+3,cw-64,{max:19,min:11,bold:true,color:frame,upper:true});
    ctx.font=psFont(21,true);ctx.fillStyle=PS_RED;ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillText(String(i+1),x+cw-12,yy+nameH/2+3);ctx.textAlign='left';
  }
  return fit;
}
// Four plays, full page: one call drawn against four formations, each quadrant labeled top-left.
function psFourLabel(p,c){if(p&&p.tag)return p.tag;var f=c&&FORMATIONS[c.fk];return f&&c.fk!=='none'?String(f.name).toUpperCase():''}
function psDrawFour(ctx,fields,sh,B,ink,footH){
  var H0=PS_H-PS_BAR-footH,cw=PS_W/2,ch=H0/2,labH=46,frame=B?ink:'#111';
  for(var i=0;i<4;i++){
    var p=sh.plays[i]||null,c=p&&p.id!=null?psCardById(p.id):null,f=fields[i],x=(i%2)*cw,y=Math.floor(i/2)*ch;
    ctx.fillStyle='#fff';ctx.fillRect(x,y,cw,ch);
    if(c&&f&&f.canvas){var r=psDrawZoomed(ctx,f.canvas,x+8,y+labH,cw-16,ch-labH-8,p,0);psHit('play',i,x+8,y+labH,cw-16,ch-labH-8,{dw:r.dw,dh:r.dh})}
    else{ctx.fillStyle='#9a9a96';ctx.font=psFont(18,false);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('Pick a play',x+cw/2,y+ch/2);ctx.textAlign='left'}
    var lab=c?psFourLabel(p,c):'';psHit('tag',i,x,y,cw,labH);
    if(lab)psRunLine(ctx,lab,x+16,y+labH/2+3,cw-32,{max:26,min:13,bold:true});
  }
  ctx.fillStyle=frame;ctx.fillRect(cw-2,0,4,H0);ctx.fillRect(0,ch-2,PS_W,4);
}
// The card drawn without its header, with everything except the field inside one group so its
// bounding box can be measured for the crop.
function psCardSVG(card,viewBox,w,h){
  var prevMode=appMode;_bpCardOverride=card;appMode='scout';
  syncRouteSpace(card);
  // No header (the title box replaces it) and no card notes line (the two boxes replace it).
  var c=Object.assign({},card,{showHeader:false,notes:''});
  var svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+viewBox+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet">';
  svg+=buildField(c);svg+=buildZones(getCurLines(c));
  svg+='<g id="psContent">';
  // Same order and view as the field on screen, so a Defense-view card exports offense-on-top.
  var rOff=getCurOffPlayers(c),rDef=getCurDefPlayers(c);
  if(viewPerspective==='off'){
    svg+=buildPlayers(rOff,c.asgn,null,'o_',false,c.cl,c.routePts,true,true);
    svg+=buildPlayers(rDef,c.asgn,null,'d_',true,c.cl,c.routePts,true,true);
  }else{
    svg+=buildPlayers(rDef,c.asgn,null,'d_',true,c.cl,c.routePts,true,true);
    svg+=buildPlayers(rOff,c.asgn,null,'o_',false,c.cl,c.routePts);
  }
  svg+=buildDrawnLines(getCurLines(c));
  svg+=buildTextLabels(c);svg+=buildTextBoxes(c);
  svg+='</g></svg>';
  appMode=prevMode;_bpCardOverride=null;
  return svg;
}
function psContentBox(card){
  var host=document.createElement('div');
  host.style.cssText='position:fixed;left:-20000px;top:0;width:'+FW+'px;height:'+FH+'px;visibility:hidden';
  host.innerHTML=psCardSVG(card,'0 0 '+FW+' '+FH,FW,FH);
  document.body.appendChild(host);
  var b=null;try{var g=host.querySelector('#psContent');if(g){var r=g.getBBox();if(r.width>0&&r.height>0)b={x:r.x,y:r.y,w:r.width,h:r.height}}}catch(_){}
  host.remove();
  return b||{x:0,y:0,w:FW,h:FH};
}
// Pick the crop: the drawing plus a margin, widened to the preferred shape and kept on the field.
function psCrop(card){
  var b=psContentBox(card),pad=22,roof=0; // tight to the drawing
  var x0=Math.max(0,b.x-pad),y0=Math.max(0,b.y-pad-roof),x1=Math.min(FW,b.x+b.w+pad),y1=Math.min(FH,b.y+b.h+pad);
  var w=x1-x0,h=y1-y0,cx=(x0+x1)/2,cy=(y0+y1)/2;
  if(w/h<PS_TOP_ASPECT)w=Math.min(FW,h*PS_TOP_ASPECT);
  if(w/h>PS_TOP_ASPECT)h=Math.min(FH,w/PS_TOP_ASPECT);
  var x=Math.min(Math.max(0,cx-w/2),FW-w),y=Math.min(Math.max(0,cy-h/2),FH-h);
  return {x:x,y:y,w:w,h:h};
}
async function psFieldImage(card){
  var cr=psCrop(card);
  var topH=Math.round(Math.min(700,Math.max(420,PS_W*cr.h/cr.w)));
  var pw=PS_W*PS_PX,ph=topH*PS_PX;
  var canvas=await svgToCanvas(psCardSVG(card,cr.x+' '+cr.y+' '+cr.w+' '+cr.h,pw,ph),pw,ph);
  return {canvas:canvas,topH:topH};
}
// "-Term- text" / "Term - text" -> term in red; *words* -> red anywhere.
// Styled text is stored as plain text with marks, so it saves and prints anywhere:
//   **bold**   *red*   and, for anything else,  ⟦b,i,u,c=1d4ed8,s=125⟧words⟦/⟧
// (b bold, i italic, u underline, c colour, s size in percent). The formatted boxes write these;
// coaches never type them. A run's style is false (plain), true (red), 'b' (bold) or an object.
function psInlineRuns(text){
  var out=[],re=/\u27e6([^\u27e7]*)\u27e7([^\u27e6]*)\u27e6\/\u27e7/g,last=0,m;
  var stars=function(t){
    var bold=t.split('**');if(bold.length<3)bold=[t.replace(/\*\*/g,'')];
    bold.forEach(function(bp,bi){
      if(bi%2===1){if(bp)out.push([bp.replace(/\*/g,''),'b']);return}
      var parts=bp.split('*');
      if(parts.length<3){out.push([bp.replace(/\*/g,''),false]);return}
      parts.forEach(function(p,i){if(p)out.push([p,i%2===1])});
    });
  };
  while((m=re.exec(text))){
    if(m.index>last)stars(text.slice(last,m.index));
    var st={};m[1].split(',').forEach(function(k){k=k.trim().toLowerCase();if(k==='b'||k==='i'||k==='u')st[k]=1;else if(/^c=[0-9a-f]{6}$/i.test(k))st.c='#'+k.slice(2).toLowerCase();else if(/^s=\d{2,3}$/.test(k))st.s=Math.max(.5,Math.min(3,+k.slice(2)/100))});
    if(m[2])out.push([m[2],st]);last=re.lastIndex;
  }
  if(last<text.length)stars(text.slice(last));
  return out.filter(function(r){return r[0]!==''}).map(function(r){r[0]=r[0].replace(/[\u27e6\u27e7]/g,'');return r});
}
function psRunSt(f){return f===true?{c:PS_RED}:f==='b'?{b:1}:(f&&typeof f==='object')?f:{}}
function psRunFont(size,f){var st=psRunSt(f);return (st.i?'italic ':'')+psFont(size*(st.s||1),!!st.b)}
// The words only, with every style mark taken out (file names, PDF titles, defaults).
function psPlain(t){return psInlineRuns(String(t==null?'':t)).map(function(r){return r[0]}).join('')}
// One styled line (title, caption, label, table cell): shrinks to fit w, then draws left / centre / right
// around x with the baseline at the middle of y. o: {max,min,bold,italic,color,align,upper}. A run's own
// colour, bold, italic, underline and size sit on top of the field's defaults. Returns {size,width}.
function psRunLine(ctx,text,x,y,w,o,measureOnly){
  o=o||{};var runs=psInlineRuns(String(text||''));if(o.upper)runs.forEach(function(r){r[0]=r[0].toUpperCase()});
  var font=function(sz,st){return ((o.italic||st.i)?'italic ':'')+psFont(sz*(st.s||1),!!(o.bold||st.b))};
  var width=function(sz){var t=0;runs.forEach(function(r){ctx.font=font(sz,psRunSt(r[1]));t+=ctx.measureText(r[0]).width});return t};
  var size=o.max||20,min=o.min||9,tw=width(size);while(tw>w&&size>min){size--;tw=width(size)}
  if(measureOnly||!runs.length)return {size:size,width:tw};
  var xx=o.align==='center'?x-tw/2:o.align==='right'?x-tw:x;ctx.textAlign='left';ctx.textBaseline='middle';
  runs.forEach(function(r){var st=psRunSt(r[1]);ctx.font=font(size,st);ctx.fillStyle=st.c||o.color||'#111';ctx.fillText(r[0],xx,y);var rw=ctx.measureText(r[0]).width;
    if(st.u)ctx.fillRect(xx,y+size*(st.s||1)*.5,rw,Math.max(1,size*(st.s||1)*.07));xx+=rw});
  return {size:size,width:tw};
}
function psSegments(line){
  // A dash with a space on either side ends the term first, so hyphenated terms like Pre-snap stay
  // whole; with no spaced dash nearby, the first dash ends it (-Lock Hammer-Safety matches...).
  var segs=[],m=line.match(/^(\s*-)(\S.{0,31}?)(\s+[-\u2013]\s*|[-\u2013]\s+)(\S.*)$/)||
    line.match(/^(\s*-)(\S[^-\u2013\n]{0,31}?)([-\u2013])(\S.*)$/)||
    line.match(/^(\s*(?:[-\u2013\u2022]\s+)?)([^-\u2013\s].{0,31}?)(\s+[-\u2013]\s+)(.*)$/);
  // A lead term the coach made bold (**MAN** - ...) prints bold, not red; stars never print.
  if(m&&/\u27e6/.test(m[1]+m[2]))m=null;
  if(m){var lb=/^\*\*(.+)\*\*$/.exec(m[2]);segs.push([m[1],false],[(lb?lb[1]:m[2]).replace(/\*/g,''),lb?'b':true],[m[3],false],[m[4],false])}else segs.push([line,false]);
  var out=[];
  segs.forEach(function(s){if(s[1]){out.push(s);return}psInlineRuns(s[0]).forEach(function(r){out.push(r)})});
  return out.filter(function(s){return s[0]!==''});
}
// ===== FORMATTED TEXT BOXES =====
// The sheet's two text boxes show bold as bold and red as red while you type. The text is still stored
// as plain text with **bold** and *red* marks (psSegments reads them), kept in a visually hidden
// textarea so everything that reads or sets #psFN / #psCN keeps working.
var PS_RT_COLORS=[['','Black'],[PS_RED,'Red'],['#1d4ed8','Blue'],['#15803d','Green'],['#c2410c','Orange'],['#7c3aed','Purple']];
var PS_RT_SIZES=[.8,1,1.25,1.5,2];
function psRtHtml(text,lit){
  return String(text||'').replace(/\r/g,'').split('\n').map(function(line){
    if(!line)return '<div><br></div>';
    return '<div>'+(lit?csRuns(line):psInlineRuns(line)).map(function(r){var st=psRunSt(r[1]),css='';
      if(st.b)css+='font-weight:700;';if(st.i)css+='font-style:italic;';if(st.u)css+='text-decoration:underline;';if(st.c)css+='color:'+st.c+';';if(st.s&&st.s!==1)css+='font-size:'+st.s+'em;';
      return css?'<span style="'+css+'">'+esc(r[0])+'</span>':esc(r[0])}).join('')+'</div>';
  }).join('');
}
function psRtText(ed){
  var lines=[[]],fresh=true,lit=ed.hasAttribute('data-nostar'); // fresh: the current line has nothing on it yet
  var base=getComputedStyle(ed),basePx=parseFloat(base.fontSize)||13,baseBold=(parseInt(base.fontWeight,10)||400)>=600;
  var rgb=function(c){var m=/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c||'');return m?[+m[1],+m[2],+m[3]]:null},b0=rgb(base.color)||[0,0,0];
  var hex=function(v){return v.map(function(q){return ('0'+q.toString(16)).slice(-2)}).join('')};
  (function walk(n){
    for(var c=n.firstChild;c;c=c.nextSibling){
      if(c.nodeType===3){var t=c.nodeValue.replace(/\u00a0/g,' ').replace(/\n/g,' ');if(!t)continue;
        var el=c.parentNode,cs=getComputedStyle(el),w=parseInt(cs.fontWeight,10)||(cs.fontWeight==='bold'?700:400),col=rgb(cs.color),u=false;
        for(var p=el;p&&p!==ed;p=p.parentNode){if(/underline/.test(getComputedStyle(p).textDecorationLine||'')){u=true;break}}
        var ratio=(parseFloat(cs.fontSize)||basePx)/basePx,sz=1;PS_RT_SIZES.forEach(function(q){if(Math.abs(q-ratio)<Math.abs(sz-ratio))sz=q});
        var st={};if(w>=600&&!baseBold)st.b=1;if(cs.fontStyle==='italic')st.i=1;if(u)st.u=1;if(sz!==1)st.s=sz;
        if(col&&Math.abs(col[0]-b0[0])+Math.abs(col[1]-b0[1])+Math.abs(col[2]-b0[2])>40)st.c=hex(col);
        lines[lines.length-1].push({t:t,k:JSON.stringify(st),st:st});fresh=false}
      else if(c.nodeType===1){
        if(c.tagName==='BR'){if(c.parentNode.childNodes.length>1||c.parentNode===ed){lines.push([]);fresh=true}continue}
        var block=/^(DIV|P|LI)$/.test(c.tagName);
        if(block&&!fresh){lines.push([]);fresh=true}
        walk(c);
        if(block){lines.push([]);fresh=true}
      }
    }
  })(ed);
  if(lines.length>1&&!lines[lines.length-1].length)lines.pop();
  var red=PS_RED.slice(1).toLowerCase();
  return lines.map(function(runs){
    var merged=[];runs.forEach(function(r){var l=merged[merged.length-1];if(l&&l.k===r.k)l.t+=r.t;else merged.push({k:r.k,st:r.st,t:r.t})});
    return merged.map(function(m){
      var keys=Object.keys(m.st),clean=m.t.replace(lit?/[\u27e6\u27e7]/g:/[*\u27e6\u27e7]/g,'');
      if(!keys.length||!m.t.trim())return clean;
      var lead=/^\s*/.exec(clean)[0],tail=/\s*$/.exec(clean)[0],core=clean.slice(lead.length,clean.length-tail.length);
      if(!lit&&keys.length===1&&m.st.b)return lead+'**'+core+'**'+tail;
      if(!lit&&keys.length===1&&m.st.c===red)return lead+'*'+core+'*'+tail;
      var tag=[];if(m.st.b)tag.push('b');if(m.st.i)tag.push('i');if(m.st.u)tag.push('u');if(m.st.c)tag.push('c='+m.st.c);if(m.st.s)tag.push('s='+Math.round(m.st.s*100));
      return lead+'\u27e6'+tag.join(',')+'\u27e7'+core+'\u27e6/\u27e7'+tail}).join('');
  }).join('\n');
}
function psRtBarHtml(){
  return '<div class="ps-rt-bar"><button type="button" data-rt="b" title="Bold (Cmd+B)" aria-label="Bold"><b>B</b></button>'+
    '<button type="button" data-rt="i" title="Italic (Cmd+I)" aria-label="Italic"><i>I</i></button><button type="button" data-rt="u" title="Underline (Cmd+U)" aria-label="Underline"><u>U</u></button>'+
    '<span class="ps-rt-sep"></span>'+PS_RT_COLORS.map(function(c){return '<button type="button" class="ps-rt-sw" data-rt="c" data-c="'+c[0]+'" title="'+c[1]+'" aria-label="'+c[1]+' text"><span style="background:'+(c[0]||'#111')+'"></span></button>'}).join('')+
    '<span class="ps-rt-sep"></span><button type="button" data-rt="s-" title="Smaller" aria-label="Smaller text">A&minus;</button><button type="button" data-rt="s+" title="Bigger" aria-label="Bigger text">A+</button>'+
    '<span class="ps-rt-sep"></span><button type="button" data-rt="x" title="Back to plain text" aria-label="Plain">Plain</button></div>';
}
function psRtBox(id,label,ph,value){
  return '<div class="ps-rt">'+psRtBarHtml()+
    '<div class="ps-rt-ed" id="'+id+'ed" contenteditable="true" role="textbox" aria-multiline="true" aria-label="'+esc(label)+'" data-ph="'+esc(ph)+'"></div>'+
    '<textarea id="'+id+'" class="ps-rt-src" tabindex="-1" aria-hidden="true">'+esc(value)+'</textarea></div>';
}
// Apply one toolbar button to the selection in a box.
function psRtCmd(ed,b){
  var k=b.getAttribute('data-rt');ed.focus();
    try{document.execCommand('styleWithCSS',false,true)}catch(_){}
    if(k==='b')document.execCommand('bold');else if(k==='i')document.execCommand('italic');else if(k==='u')document.execCommand('underline');
    else if(k==='c')document.execCommand('foreColor',false,b.getAttribute('data-c')||getComputedStyle(ed).color);
    else if(k==='s-'||k==='s+'){
      var sel=window.getSelection(),nd=sel&&sel.anchorNode,el=nd&&(nd.nodeType===3?nd.parentNode:nd),basePx=parseFloat(getComputedStyle(ed).fontSize)||13;
      var ratio=el&&ed.contains(el)?(parseFloat(getComputedStyle(el).fontSize)||basePx)/basePx:1,ix=1;PS_RT_SIZES.forEach(function(q,i){if(Math.abs(q-ratio)<Math.abs(PS_RT_SIZES[ix]-ratio))ix=i});
      ix=Math.max(0,Math.min(PS_RT_SIZES.length-1,ix+(k==='s+'?1:-1)));
      document.execCommand('fontSize',false,'7');
      // Sizes are stored relative to the box (em), never in pixels: on the sheet the box's own size changes
      // as text shrinks to fit, and a pixel size would then read back as a bigger and bigger step.
      ed.querySelectorAll('font[size="7"],span').forEach(function(n){if(n.tagName==='FONT'||/xxx-large/.test(n.style.fontSize)){n.removeAttribute('size');
        var parentPx=parseFloat(getComputedStyle(n.parentNode).fontSize)||basePx;n.style.fontSize=(Math.round(PS_RT_SIZES[ix]*basePx/parentPx*1000)/1000)+'em';
        n.querySelectorAll('[style*="font-size"]').forEach(function(q){q.style.fontSize=''})}});
    }
    else document.execCommand('removeFormat');
  if(ed._rtPush)ed._rtPush();
}
// Tie one formatted box (and its toolbar) to the textarea that holds the marked text. Several boxes can
// share a textarea (the one in the form and the one opened on the sheet); each redraws when another edits.
function psRtAttach(ed,bar,ta){
  var show=function(){ed.innerHTML=ta.value?psRtHtml(ta.value,ed.hasAttribute('data-nostar')):''};
  var push=function(){var v=psRtText(ed);if(!v.trim()&&ed.innerHTML&&!ed.textContent)ed.innerHTML='';if(v===ta.value)return;ta.value=v;ta._from=ed;ta.dispatchEvent(new Event('input',{bubbles:true}));ta._from=null};
  var onTa=function(){if(ta._from!==ed)show()};
  show();ta.addEventListener('input',onTa);
  ed.addEventListener('input',function(e){e.stopPropagation();push()});
  ed.addEventListener('paste',function(e){e.preventDefault();var t=(e.clipboardData||window.clipboardData).getData('text/plain');document.execCommand('insertText',false,t)});
  ed._rtPush=push;
  if(bar){bar.addEventListener('mousedown',function(e){e.preventDefault()}); // keep the selection
    bar.addEventListener('click',function(e){var b=e.target.closest('[data-rt]');if(b)psRtCmd(ed,b)})}
  return function(){ta.removeEventListener('input',onTa)};
}
// Every text field on the sheet's form gets the same styling. The original input stays in the page as
// the value (visually hidden), with a one-line formatted box beside it and a toolbar that shows on focus.
var PS_RT_FIELDS='#psTitle,#psFT,#psCT,#psHead0,#psHead1,#psHead2,#psHead3,#psPkgHead,#psPkgSec,#psSideT,#psSideX,#psCxDesc,#psCxCorner,[data-pscap],[data-pstag],[data-psr],[data-cxk],[data-cxv],[data-cxc],[data-cxr],[data-cxcell]';
function psRtFields(root){
  // The form's boxes show the styling; the toolbar lives on the sheet (click the text there). Cmd/Ctrl+B, I, U
  // still work in these boxes.
  root.querySelectorAll(PS_RT_FIELDS).forEach(function(inp){
    if(inp._rt||inp.closest('.ps-rt'))return;
    var wrap=document.createElement('span');wrap.className='ps-rt1'+(inp.tagName==='TEXTAREA'?' ps-rt1-area':'')+(inp.classList.contains('ps-pos')?' ps-rt1-pos':'');
    inp.parentNode.insertBefore(wrap,inp);
    wrap.innerHTML='<div class="ps-rt-ed" contenteditable="true" role="textbox" aria-label="'+esc(inp.getAttribute('aria-label')||(inp.closest('label')&&inp.closest('label').querySelector('span')?inp.closest('label').querySelector('span').textContent:'Text'))+'" data-ph="'+esc(inp.getAttribute('placeholder')||'')+'"></div>';
    wrap.appendChild(inp);inp.classList.add('ps-rt-src');inp.tabIndex=-1;inp.setAttribute('aria-hidden','true');
    var ed=wrap.querySelector('.ps-rt-ed'),one=inp.tagName!=='TEXTAREA';
    psRtAttach(ed,null,inp);inp._rt=ed;inp._rtv=inp.value;
    if(one)ed.addEventListener('keydown',function(e){if(e.key==='Enter')e.preventDefault()});
    // a label would send clicks to the hidden input; send them to the box
    var lab=inp.closest('label');if(lab)lab.addEventListener('click',function(e){if(!wrap.contains(e.target)){e.preventDefault();ed.focus()}});
  });
}
// Fields the code filled in directly (a template, a new default) are redrawn in their boxes.
function psRtSync(root){
  root.querySelectorAll('.ps-rt-src').forEach(function(inp){var ed=inp._rt;if(!ed||document.activeElement===ed)return;
    if(inp._rtv!==inp.value&&psRtText(ed)!==inp.value)ed.innerHTML=inp.value?psRtHtml(inp.value):'';inp._rtv=inp.value});
}
function psRtBind(root){
  root.querySelectorAll('.ps-rt').forEach(function(box){psRtAttach(box.querySelector('.ps-rt-ed'),box.querySelector('.ps-rt-bar'),box.querySelector('textarea'))});
}
function psFont(size,bold){return (bold?'bold ':'')+size+'px Calibri, Carlito, "Segoe UI", Arial, sans-serif'}
// Lay text out inside a width. Returns lines of [text,red] runs and how tall they are.
function psLayout(ctx,text,width,size,lh){
  ctx.font=psFont(size,false);
  var lines=[],paraGap=size*0.4;
  String(text||'').replace(/\r/g,'').split('\n').forEach(function(raw){
    if(!raw.trim()){lines.push({runs:[],gap:true});return}
    var words=[];
    psSegments(raw).forEach(function(s){s[0].split(/(\s+)/).forEach(function(w){if(w!=='')words.push([w,s[1]])})});
    var cur=[],curW=0;
    words.forEach(function(w){
      ctx.font=psRunFont(size,w[1]);var ww=ctx.measureText(w[0]).width;
      if(curW+ww>width&&cur.length&&!/^\s+$/.test(w[0])){lines.push({runs:cur});cur=[];curW=0}
      if(!cur.length&&/^\s+$/.test(w[0]))return;
      if(ww>width){ // a single very long word: break it
        var chunk='';for(var i=0;i<w[0].length;i++){var t=chunk+w[0][i];if(ctx.measureText(t).width>width&&chunk){cur.push([chunk,w[1]]);lines.push({runs:cur});cur=[];chunk=w[0][i]}else chunk=t}
        cur.push([chunk,w[1]]);curW=ctx.measureText(chunk).width;return;
      }
      cur.push(w);curW+=ww;
    });
    lines.push({runs:cur});
  });
  // a line is as tall as its largest run
  var h=0;lines.forEach(function(l){if(l.gap){h+=paraGap;return}l.sc=1;l.runs.forEach(function(r){var q=psRunSt(r[1]).s||1;if(q>l.sc)l.sc=q});h+=size*lh*l.sc});
  return {lines:lines,height:h};
}
function psDrawLines(ctx,lay,x,y,size,lh){
  ctx.font=psFont(size,false);ctx.textBaseline='alphabetic';
  lay.lines.forEach(function(l){
    if(l.gap){y+=size*0.4;return}
    var xx=x;y+=size*lh*(l.sc||1);
    l.runs.forEach(function(r){var st=psRunSt(r[1]),by=y-size*(lh-1)/2-size*0.22;ctx.font=psRunFont(size,r[1]);ctx.fillStyle=st.c||'#000';ctx.fillText(r[0],xx,by);var rw=ctx.measureText(r[0]).width;
      if(st.u)ctx.fillRect(xx,by+size*(st.s||1)*.12,rw,Math.max(1,size*(st.s||1)*.07));xx+=rw});
  });
}
function psFitText(ctx,a,b,width,height){
  // Same size in both boxes so the page reads as one; start roomy like a slide, shrink to fit.
  var steps=[[21,1.9],[20,1.8],[19,1.7],[18,1.6],[17,1.55],[16,1.5],[15,1.45],[14,1.4],[13,1.35],[12,1.3],[11,1.25],[10,1.2]];
  for(var i=0;i<steps.length;i++){
    var s=steps[i],la=psLayout(ctx,a,width,s[0],s[1]),lb=psLayout(ctx,b,width,s[0],s[1]);
    if(la.height<=height&&lb.height<=height)return {size:s[0],lh:s[1],a:la,b:lb,over:false};
  }
  var s=steps[steps.length-1];return {size:s[0],lh:s[1],a:psLayout(ctx,a,width,s[0],s[1]),b:psLayout(ctx,b,width,s[0],s[1]),over:true};
}
function psDrawSheet(canvas,field,sh,scale,brand){
  var ctx=canvas.getContext('2d');
  var B=brand&&brand.on?brand:null,ink=B?B.ink:'#000';
  // The four-play layout is a landscape page (10in x 7.5in); every other layout is portrait.
  if(sh.layout==='four'||sh.layout==='six'){PS_W=1333;PS_H=1000}else{PS_W=1000;PS_H=1333}
  canvas._pw=PS_W;canvas._ph=PS_H;
  canvas.width=Math.round(PS_W*scale);canvas.height=Math.round(PS_H*scale);
  ctx.setTransform(scale,0,0,scale,0,0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,PS_W,PS_H);
  var topH=field&&!Array.isArray(field)?field.topH:530;
  // Title bar across the top: title on the left, logo on the right (team logo when branding is on)
  var logo=B&&B.img?B.img:null,juice=brand&&brand.juice?brand.juice:null;
  var two=sh.layout==='two';
  function drawBar(y,title){
    ctx.fillStyle=B&&B.ink&&B.ink!=='#000'?B.ink:'#262626';ctx.fillRect(0,y,PS_W,PS_BAR);
    var lh=PS_BAR-22,lw=0,lx;
    if(logo){lw=Math.min(220,logo.width*lh/Math.max(1,logo.height));lx=PS_W-24-lw;ctx.drawImage(logo,lx,y+(PS_BAR-lh)/2,lw,lh)}
    else if(juice){var ih=PS_BAR-16;lw=ih*.5/.84;lx=PS_W-26-lw;ctx.drawImage(juice,0.25*256,0.045*256,0.5*256,0.84*256,lx,y+(PS_BAR-ih)/2,lw,ih)}
    if(title&&title.trim())psRunLine(ctx,title,40,y+PS_BAR/2+1,PS_W-40-(lw?lw+48:24),{max:40,min:20,bold:true,color:'#fff'});
    ctx.textAlign='left';
  }
  // Two plays, full page: each play gets its own bar, so the top bar carries play 1's name.
  drawBar(0,two?psTwoName(sh.plays[0]):sh.title);
  if(_psHits)_psHits.push({kind:two?'cap':'title',i:0,x:0,y:0,w:PS_W,h:PS_BAR});
  ctx.translate(0,PS_BAR); // everything below sits under the bar
  if(sh.layout&&sh.layout!=='notes'){
    var aFoot=B&&B.name?30:0;
    if(sh.layout==='concept')psDrawConcept(ctx,Array.isArray(field)?field:[field],sh,B,ink,aFoot);
    else if(two)psDrawTwo(ctx,Array.isArray(field)?field:[field],sh,aFoot,drawBar);else if(sh.layout==='six')psDrawSix(ctx,Array.isArray(field)?field:[field],sh,B,ink,aFoot);else if(sh.layout==='four')psDrawFour(ctx,Array.isArray(field)?field:[field],sh,B,ink,aFoot);else psDrawAssign(ctx,Array.isArray(field)?field:[field],sh,B,ink,aFoot);
    if(aFoot){ctx.fillStyle=ink;ctx.font=psFont(15,true);ctx.textAlign='center';ctx.textBaseline='middle';try{ctx.letterSpacing='3px'}catch(_){}
      ctx.fillText(B.name.toUpperCase(),PS_W/2,PS_H-PS_BAR-aFoot/2-1);try{ctx.letterSpacing='0px'}catch(_){}ctx.textAlign='left'}
    return {size:14,over:false};
  }
  if(Array.isArray(field))field=field[0];
  if(field&&field.canvas){var nz=sh.zoom||{z:1,x:.5,y:.5};
    if(nz.z===1&&nz.x===.5&&nz.y===.5)ctx.drawImage(field.canvas,0,0,PS_W,topH);
    else{ctx.fillStyle='#fff';ctx.fillRect(0,0,PS_W,topH);var nr=psDrawZoomed(ctx,field.canvas,0,0,PS_W,topH,nz,0);psHit('play',-1,0,0,PS_W,topH,{dw:nr.dw,dh:nr.dh})}
    if(nz.z===1)psHit('play',-1,0,0,PS_W,topH,{dw:PS_W,dh:topH})}
  // Two note boxes
  var footH=B&&B.name?30:0;
  var gy=topH+4,gx=3,gw=(PS_W-6-3)/2,gh=PS_H-PS_BAR-gy-3-footH,pad=14,headH=58;
  ctx.lineWidth=5;ctx.strokeStyle=ink;
  ctx.strokeRect(gx,gy,gw,gh);ctx.strokeRect(gx+gw+3,gy,gw,gh);
  psHit('ft',0,gx,gy,gw,headH);psHit('fn',0,gx,gy+headH,gw,gh-headH);psHit('ct',0,gx+gw+3,gy,gw,headH);psHit('cn',0,gx+gw+3,gy+headH,gw,gh-headH);
  [[sh.frontTitle,gx],[sh.covTitle,gx+gw+3]].forEach(function(p){
    if(!p[0])return;
    var cx=p[1]+gw/2,bt=psRunLine(ctx,p[0],cx,gy+headH-26,gw-2*pad,{max:28,min:16,bold:true,color:ink,align:'center'});
    ctx.fillStyle=ink;ctx.fillRect(cx-bt.width/2,gy+headH-12,bt.width,2.4);ctx.textAlign='left';
  });
  var fit=psFitText(ctx,sh.frontNotes,sh.coverageNotes,gw-2*pad,gh-headH-pad);
  psDrawLines(ctx,fit.a,gx+pad,gy+headH-4,fit.size,fit.lh);
  psDrawLines(ctx,fit.b,gx+gw+3+pad,gy+headH-4,fit.size,fit.lh);
  if(footH){
    ctx.fillStyle=ink;ctx.font=psFont(15,true);ctx.textAlign='center';ctx.textBaseline='middle';
    try{ctx.letterSpacing='3px'}catch(_){}
    ctx.fillText(B.name.toUpperCase(),PS_W/2,PS_H-PS_BAR-footH/2-1);
    try{ctx.letterSpacing='0px'}catch(_){}
    ctx.textAlign='left';
  }
  return fit;
}
async function psRenderPage(card,brand){
  var sh=psSheet(card),c=document.createElement('canvas');
  var f=sh.layout!=='notes'?await psFieldsFor(sh,null):await psFieldImage(card);
  // Record every piece of text drawn so the PDF can carry a real (selectable, searchable) text layer.
  var texts=[],ctx=c.getContext('2d'),ft=ctx.fillText;
  ctx.fillText=function(t,x,y){try{var m=ctx.getTransform(),px=m.a*x+m.c*y+m.e,py=m.b*x+m.d*y+m.f,sz=(parseFloat((/(\d+(?:\.\d+)?)px/.exec(ctx.font)||[])[1])||16)*Math.abs(m.d||1),w=ctx.measureText(t).width*Math.abs(m.a||1);
    if(String(t).trim())texts.push({t:String(t),x:px,y:py,s:sz,w:w,al:ctx.textAlign,bl:ctx.textBaseline})}catch(_){}return ft.apply(ctx,arguments)};
  psDrawSheet(c,f,sh,PS_PX,brand);ctx.fillText=ft;c._texts=texts;c._title=psPlain(sh.title)||card.play||'Play sheet';return c;
}
// Minimal PDF: one JPEG per page, 7.5 x 10 in (540 x 720 pt). Built as bytes so the images stay binary.
// Latin-1 bytes for PDF strings (Helvetica, WinAnsi); curly quotes and dashes become plain ones.
function psPdfStr(t){t=String(t).replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,'-').replace(/\u2026/g,'...');
  var o='';for(var i=0;i<t.length;i++){var c=t.charCodeAt(i);if(c===40||c===41||c===92)o+='\\'+t[i];else if(c<32)o+=' ';else if(c>255)o+='?';else o+=t[i]}return o}
function psTextLayer(j){
  // Invisible text (render mode 3) laid over the picture at the same spots, in points.
  var PW=j.pw||540,PH=j.ph||720,sc=PW/j.w,out='BT 3 Tr ';
  (j.texts||[]).forEach(function(q){var sz=Math.max(4,q.s*sc),w=q.w*sc,x=q.x*sc,yb=q.bl==='middle'?q.y+q.s*.35:q.bl==='top'?q.y+q.s*.8:q.bl==='bottom'?q.y-q.s*.2:q.y;
    if(q.al==='center')x-=w/2;else if(q.al==='right'||q.al==='end')x-=w;
    var est=Math.max(1,String(q.t).length*sz*.5),hz=Math.max(30,Math.min(300,Math.round(100*w/est)));
    out+='/F1 '+sz.toFixed(1)+' Tf '+hz+' Tz 1 0 0 1 '+x.toFixed(1)+' '+(PH-yb*sc).toFixed(1)+' Tm ('+psPdfStr(q.t)+') Tj '});
  return out+'ET';
}
function psPDF(jpegs){
  var enc=new TextEncoder(),parts=[],len=0,offs=[];
  function add(x){var b=typeof x==='string'?(/[^\x00-\x7f]/.test(x)?Uint8Array.from(x,function(ch){return ch.charCodeAt(0)&255}):enc.encode(x)):x;parts.push(b);len+=b.length}
  function obj(n,body){offs[n]=len;add(n+' 0 obj\n');body.forEach(add);add('\nendobj\n')}
  add('%PDF-1.4\n%âãÏÓ\n');
  var n=jpegs.length,kids=[];
  for(var i=0;i<n;i++)kids.push((3+i*3)+' 0 R');
  var fontN=3+n*3,infoN=fontN+1;
  obj(1,['<< /Type /Catalog /Pages 2 0 R /Lang (en-US) >>']);
  obj(2,['<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+n+' >>']);
  jpegs.forEach(function(j,i){
    var PW=j.pw||540,PH=j.ph||720,p=3+i*3,im=p+1,ct=p+2,cs='q '+PW+' 0 0 '+PH+' 0 0 cm /Im Do Q\n'+psTextLayer(j);
    obj(p,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+PW+' '+PH+'] /Resources << /XObject << /Im '+im+' 0 R >> /Font << /F1 '+fontN+' 0 R >> >> /Contents '+ct+' 0 R >>']);
    obj(im,['<< /Type /XObject /Subtype /Image /Width '+j.w+' /Height '+j.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+j.bytes.length+' >>\nstream\n',j.bytes,'\nendstream']);
    obj(ct,['<< /Length '+cs.length+' >>\nstream\n'+cs+'\nendstream']);
  });
  obj(fontN,['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
  obj(infoN,['<< /Title ('+psPdfStr((jpegs[0]&&jpegs[0].title)||'Play sheet')+') /Creator (Juice Box Football) >>']);
  var total=infoN+1,xref=len;
  add('xref\n0 '+total+'\n0000000000 65535 f \n');
  for(var k=1;k<total;k++)add(('0000000000'+offs[k]).slice(-10)+' 00000 n \n');
  add('trailer\n<< /Size '+total+' /Root 1 0 R /Info '+infoN+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
function psJpeg(canvas){
  var raw=atob(canvas.toDataURL('image/jpeg',0.9).split(',')[1]),b=new Uint8Array(raw.length);
  for(var i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);
  var land=canvas.width>canvas.height;
  return {bytes:b,w:canvas.width,h:canvas.height,pw:land?720:540,ph:land?540:720,texts:canvas._texts||[],title:canvas._title||''};
}
function psFileName(s){return (String(psPlain(s)||'play_sheet').replace(/[^a-zA-Z0-9]+/g,'_').replace(/^_|_$/g,'')||'play_sheet')}
function psDownload(blob,name){
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},4000);
  try{showToast('Saved '+name+' to your Downloads');jbObMark(/sheet|play_sheets/i.test(name)?'sheet':'export');jbObMark('export')}catch(_){}
}
async function psExport(kind,msgEl){
  var say=function(t){if(msgEl)msgEl.textContent=t};
  try{
    if(kind==='png'){
      var card=cards[activeIdx],c=await psRenderPage(card,await jbBrandFor('sheet')),name=psFileName(psPlain(psSheet(card).title)||card.play)+'.png';
      if(await sharePngFileNative(c,name,card.play||'Play sheet')){say('');return}
      c.toBlob(function(b){psDownload(b,name)},'image/png');say('');return;
    }
    var list=kind==='all'?cards.slice():[cards[activeIdx]],pages=[],brand=await jbBrandFor('sheet');
    for(var i=0;i<list.length;i++){say('Building page '+(i+1)+' of '+list.length+'…');pages.push(psJpeg(await psRenderPage(list[i],brand)))}
    var nm=kind==='all'?psFileName(gameTitle)+'_play_sheets.pdf':psFileName(psSheet(list[0]).title||list[0].play)+'.pdf';
    psDownload(psPDF(pages),nm);say('');
  }catch(e){console.error(e);say('Export failed: '+(e.message||e))}
}
// Send the sheet to the Playbook: the side and play type come from the template (Defense / Offense
// pass / Offense run) and the name from the title. Front and coverage are picked in the Playbook.
async function psToPlaybook(card,msgEl,closeEditor){
  var say=function(t){if(msgEl)msgEl.textContent=t};
  if(!window.JBPlaybook||!window.JBPlaybook.addSheet){say('The Playbook is not available.');return}
  try{
    say('Getting the sheet ready…');
    var sh=psSheet(card),t=psTemplateFor(sh.frontTitle,sh.covTitle),side=t?(t.k==='def'?'def':'off'):(viewPerspective==='off'?'off':'def');
    var page=await psRenderPage(card,await jbBrandFor('sheet'));
    var w=1400,h=Math.round(page.height*w/page.width),sm=document.createElement('canvas');sm.width=w;sm.height=h;
    var x=sm.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(page,0,0,w,h);
    var blob=await new Promise(function(ok){sm.toBlob(ok,'image/jpeg',.85)});
    var name=(psPlain(sh.title)||card.play||'').trim(),front='',coverage=''; // the coach picks these in the Playbook
    say('');closeEditor();
    window.JBPlaybook.addSheet({blob:blob,side:side,name:name,front:front,coverage:coverage,type:t?(t.k==='pass'?'Pass':t.k==='run'?'Run':''):'',src:jbCardSrc(card)});
  }catch(e){console.error(e);say('Could not add it: '+(e.message||e))}
}
async function openPlaySheet(){
  try{jbObMark('sheet')}catch(_){}
  var card=cards[activeIdx];if(!card)return;
  var old=document.getElementById('psOv');if(old)old.remove();
  var sh=psSheet(card);
  var ov=document.createElement('div');ov.id='psOv';ov.className='ps-ov';
  ov.innerHTML='<div class="ps-dlg" role="dialog" aria-modal="true" aria-label="Play sheet">'+
    '<div class="ps-head"><h2>Play sheet</h2><button class="ps-btn" data-ps="close">Close</button></div>'+
    '<div class="ps-body"><div class="ps-form">'+
      '<div class="ps-f"><span>Template</span><div class="ps-seg" id="psTpl">'+
        PS_TEMPLATES.slice().sort(function(a,b){return (/^def/i.test(a.name)?1:0)-(/^def/i.test(b.name)?1:0)}).map(function(t){return '<button data-v="'+t.k+'">'+t.name+'</button>'}).join('')+'</div></div>'+
      '<div class="ps-f"><span>Layout</span><div class="ps-lay" id="psLay">'+
        PS_LAYOUTS.map(function(g){return '<div class="ps-lay-g"><em>'+g[0]+'</em><div class="ps-lay-r" style="grid-template-columns:repeat('+g[1].length+',minmax(0,1fr))">'+g[1].map(function(o){return '<button type="button" data-v="'+o[0]+'" class="'+(sh.layout===o[0]?'on':'')+'" aria-pressed="'+(sh.layout===o[0])+'" title="'+o[2]+'">'+psLayIcon(o[0])+'<b>'+o[1]+'</b><small>'+o[2]+'</small></button>'}).join('')+'</div></div>'}).join('')+'</div><button type="button" class="ps-mini ps-fitbtn" data-psfitall="1" title="Set every play back to 100% zoom, centered in its box">Fit all plays</button></div>'+
      '<div class="ps-row"><label class="ps-f ps-grow"><span>Title</span><input id="psTitle" value="'+esc(sh.title)+'" placeholder="BASE 4"/></label>'+
      '</div>'+
      '<div id="psAsgF"></div><div id="psNotesF">'+
      '<div class="ps-f ps-no6 ps-nz"><span>Play</span><div class="ps-zoom"><span>Zoom</span><input type="range" id="psNZ" min="50" max="300" step="5" value="'+Math.round(sh.zoom.z*100)+'" aria-label="Zoom the play"/><b id="psNZv">'+Math.round(sh.zoom.z*100)+'%</b><button class="ps-mini" id="psNZr">Reset</button></div><p class="ps-hint" style="margin:4px 0 0">Drag the play in the preview to move it; scroll or pinch to zoom.</p></div>'+
      '<label class="ps-f ps-no6"><span>Left box title</span><input id="psFT" value="'+esc(sh.frontTitle)+'"/></label>'+
      '<div class="ps-f"><span>Left box</span>'+psRtBox('psFN','Left box','-Safeties - Will make all of the coverage calls\n-Rip/Liz - to set the front over to the strength',sh.frontNotes)+'</div>'+
      '<label class="ps-f ps-no6"><span>Right box title</span><input id="psCT" value="'+esc(sh.covTitle)+'"/></label>'+
      '<div class="ps-f"><span>Right box</span>'+psRtBox('psCN','Right box','-Read- #2 attached to the formation\n-Mix -#2 detached from the formation',sh.coverageNotes)+'</div>'+
      '</div>'+
      '<div class="ps-brand" id="psBrandRow"></div>'+
      '<p class="ps-hint">One line per point. Start a line with a term and a dash (<b>-Read- #2 attached&hellip;</b> or <b>Mix - #2 detached&hellip;</b>) and the term prints in red. Highlight words and tap <b>B</b> for bold or <b>Red</b> for red. Text shrinks to fit the boxes.</p>'+
    '</div><div class="ps-prev"><div class="ps-stage" id="psStage"><canvas id="psCanvas"></canvas></div><div class="ps-fitnote" id="psFit"></div></div></div>'+
    '<div class="ps-foot"><span class="ps-msg" id="psMsg"></span>'+
      '<button class="ps-btn" data-ps="png">PNG</button>'+
      (cards.length>1?'<button class="ps-btn" data-ps="all">PDF &middot; all '+cards.length+' cards</button>':'')+
      '<button class="ps-btn" data-ps="playbook" title="Put this sheet on a call in your Playbook">+ Add to Playbook</button>'+
      '<button class="ps-btn ps-primary" data-ps="pdf">Download PDF</button></div>'+
  '</div>';
  document.body.appendChild(ov);psRtBind(ov);psRtFields(ov);
  var field=null,cv=ov.querySelector('#psCanvas'),fcache={},fields=[];
  // Assignment layouts: which plays go across the top, the rules rows, and the side box.
  var asg={layout:sh.layout,plays:sh.plays,rows:sh.rows,side:sh.side,zoom:sh.zoom,heads:sh.heads,pkg:sh.pkg,col3:!!sh.col3,cx:sh.cx,capOn:sh.capOn,only:sh.only||'',player:!!sh.player,capSet:card.sheetCapOn!=null},hitsLast=[];
  function asgHTML(){
    inlClose();
    var on=asg.layout!=='notes',slots=psLayoutSlots(asg.layout),six=asg.layout==='six',two=asg.layout==='two',cxL=asg.layout==='concept';
    ov.querySelector('#psNotesF').hidden=on&&!six&&!cxL;ov.classList.toggle('ps-six',six);ov.classList.toggle('ps-cx',cxL);ov.classList.toggle('ps-two',two);var box=ov.querySelector('#psAsgF');box.hidden=!on;if(!on){box.innerHTML='';return}
    while(asg.plays.length<slots)asg.plays.push({id:null,cap:'',tag:'',z:1,x:.5,y:.5});
    var opts=function(sel){return '<option value="">&mdash; none &mdash;</option>'+cards.map(function(c,i){return '<option value="'+c.id+'"'+(c.id===sel?' selected':'')+'>'+esc((c.play||'Card '+(i+1))+(c.dd?' · '+c.dd:''))+'</option>'}).join('')};
    var four=asg.layout==='four';
    var h=(six?'<div class="ps-row"><label class="ps-f ps-grow"><span>Points heading</span><input id="psPkgHead" value="'+esc(asg.pkg.head)+'" placeholder="COACHING POINTS"/></label><label class="ps-f ps-grow"><span>Section title</span><input id="psPkgSec" value="'+esc(asg.pkg.sec)+'" placeholder="3RD AND LONG"/></label></div>':'')+
      '<div class="ps-f"><span>'+(cxL?'Play':two?'Plays (2, top and bottom)':six?'Plays (up to 6)':four?'Plays (one per formation, up to 4)':'Plays ('+(asg.layout==='grid'?'up to 4':'up to 2')+')')+'</span>';
    for(var i=0;i<slots;i++){var p=asg.plays[i];
      var pc=p.id!=null?psCardById(p.id):null,capV=p.cap||(pc?[pc.play,pc.dd].filter(Boolean).join(' · '):'');
      h+='<div class="ps-slotw"><div class="ps-slot"><span class="ps-sn">'+(i+1)+'</span><select data-psplay="'+i+'" aria-label="Play '+(i+1)+'">'+opts(p.id)+'</select>'+
        '<button class="ps-mini ps-mv" data-psmv="'+i+'_-1"'+(i?'':' disabled')+' aria-label="Move play '+(i+1)+' earlier">&#x2191;</button><button class="ps-mini ps-mv" data-psmv="'+i+'_1"'+(i<slots-1?'':' disabled')+' aria-label="Move play '+(i+1)+' later">&#x2193;</button></div>'+
        (cxL?'':two?'<div class="ps-slot ps-slot2"><input data-pscap="'+i+'" value="'+esc(psTwoName(p))+'" placeholder="PLAY: Load Mug Dog vs 2x2" aria-label="Bar title for play '+(i+1)+'"/></div>':six?'<div class="ps-slot ps-slot2"><input data-pscap="'+i+'" value="'+esc(psSixName(p,pc))+'" placeholder="Play name" aria-label="Name for play '+(i+1)+'"/></div>':'<div class="ps-slot ps-slot2"><input data-pstag="'+i+'" value="'+esc(p.tag||'')+'" placeholder="'+(four?esc(psFourLabel(null,pc)||'Label, e.g. DOUBLES'):'Corner tag, e.g. Even')+'" aria-label="'+(four?'Label':'Corner tag')+' for play '+(i+1)+'"/>'+
        (asg.capOn&&!four?'<input data-pscap="'+i+'" value="'+esc(capV)+'" placeholder="Caption" aria-label="Caption for play '+(i+1)+'"/>':'')+'</div>')+
        (p.id!=null?'<div class="ps-zoom"><span>Zoom</span><input type="range" min="50" max="300" step="5" value="'+Math.round((p.z||1)*100)+'" data-pszoom="'+i+'" aria-label="Zoom play '+(i+1)+'"/><b data-pszv="'+i+'">'+Math.round((p.z||1)*100)+'%</b><button class="ps-mini" data-pszr="'+i+'">Reset</button></div>':'')+'</div>'}
    if(cxL){h+='</div>'+psCxForm(asg.cx);box.innerHTML=h;psRtFields(box);return}
    if(two){h+='<p class="ps-hint">Each play prints under its own bar. Type over the bar title to change it (the Title above is only used for the file name). Drag a play in the preview to move it; scroll or pinch on it to zoom.</p></div>';box.innerHTML=h;psRtFields(box);return}
    if(six){h+='<p class="ps-hint">The two boxes below are the coaching points, left and right. Highlight words and tap B or Red to style them. Plays are numbered 1 to 6 across, then down. The page prints landscape. Drag a play in the preview to move it; scroll or pinch on it to zoom.</p></div>';box.innerHTML=h;psRtFields(box);return}
    if(four){h+='<p class="ps-hint">Each corner is labeled with the card\'s formation. Type a label to change it. The page prints landscape. Drag a play in the preview to move it; scroll or pinch on it to zoom.</p></div>';box.innerHTML=h;psRtFields(box);return}
    h+='<label class="ps-chk"><input type="checkbox" id="psCapOn"'+(asg.capOn?' checked':'')+'/> Caption bar under each play</label>';
    if(asg.layout==='grid')h+='<label class="ps-chk"><input type="checkbox" id="psCol3"'+(asg.col3?' checked':'')+'/> Three text columns (rules, technique, coaching point)</label>';
    var c3=asg.layout==='grid'&&asg.col3;
    h+='<div class="ps-f"><span>Print for</span><div class="ps-row" style="gap:8px;align-items:center"><select id="psOnly" aria-label="Which positions to print">'+
      PS_GROUPS.map(function(g){return '<option value="'+g[0]+'"'+(asg.only===g[0]?' selected':'')+'>'+g[1]+'</option>'}).join('')+'</select>'+
      '<label class="ps-chk" style="margin:0"><input type="checkbox" id="psPlayer"'+(asg.player?' checked':'')+'/> Player copy (hide '+(asg.layout==='stack'?'the side box':'the Notes column')+')</label></div></div>';
    h+='<div class="ps-pcnote" id="psPlayerNote" role="status"'+(asg.player?'':' hidden')+'>Player copy is on. '+(asg.layout==='stack'?'The side box':'The Notes column')+' is left out of the preview, the PDF and the PNG.</div>';
    h+='<p class="ps-hint">Drag a play in the preview to move it anywhere in its box; scroll or pinch on it to zoom. Tap any words on the preview to edit them.</p>';
    h+='</div><div class="ps-f"><span>Column titles</span><div class="ps-heads"><input id="psHead0" value="'+esc(asg.heads.pos)+'" aria-label="Position column title"/><input id="psHead1" value="'+esc(asg.heads.a)+'" aria-label="Rules column title"/>'+(c3?'<input id="psHead3" value="'+esc(asg.heads.t)+'" aria-label="Technique column title"/>':'')+
      (asg.layout==='grid'?'<input id="psHead2" value="'+esc(asg.heads.n)+'" aria-label="Notes column title"/>':'')+'</div></div>';
    h+='<div class="ps-f"><span>Rules by position</span><div class="ps-rowsets">Start from: <button class="ps-mini" data-psrows="run">Run</button><button class="ps-mini" data-psrows="pass">Pass</button><button class="ps-mini" data-psrows="def">Defense</button></div>';
    asg.rows.forEach(function(r,i){
      h+='<div class="ps-arow"><input class="ps-pos" data-psr="'+i+'" data-k="pos" value="'+esc(r.pos)+'" maxlength="6" aria-label="Position '+(i+1)+'"/><input class="ps-asg" data-psr="'+i+'" data-k="a" value="'+esc(r.a)+'" placeholder="Rule / assignment" aria-label="Assignment for row '+(i+1)+'"/>'+(c3?'<input class="ps-asg" data-psr="'+i+'" data-k="t" value="'+esc(r.t||'')+'" placeholder="Technique" aria-label="Technique for row '+(i+1)+'"/>':'')+
        (asg.layout==='grid'?'<input class="ps-note" data-psr="'+i+'" data-k="n" value="'+esc(r.n)+'" placeholder="Notes" aria-label="Notes for row '+(i+1)+'"/>':'')+
        '<button class="ps-mini ps-rm" data-psrm="'+i+'" aria-label="Remove row '+(i+1)+'">&#x2715;</button></div>'});
    h+='<button class="ps-mini" data-psadd="1">+ Add row</button></div>';
    if(asg.layout==='stack')h+='<label class="ps-f"><span>Side box title</span><input id="psSideT" value="'+esc(asg.side.title)+'" placeholder="NOTES"/></label><label class="ps-f"><span>Side box</span><textarea id="psSideX" rows="5" placeholder="-X/Z- Stalk the corner&#10;-H- Crack the force player">'+esc(asg.side.text)+'</textarea></label>';
    box.innerHTML=h;psRtFields(box);
  }
  function asgRead(){
    if(asg.layout==='notes')return;
    var ph=ov.querySelector('#psPkgHead'),psc=ov.querySelector('#psPkgSec');if(ph)asg.pkg.head=ph.value;if(psc)asg.pkg.sec=psc.value;
    ov.querySelectorAll('[data-pscap]').forEach(function(el){var p=asg.plays[+el.getAttribute('data-pscap')],pc=p.id!=null?psCardById(p.id):null,auto=pc?(asg.layout==='two'?'PLAY: '+(pc.play||''):asg.layout==='six'?(pc.play||''):[pc.play,pc.dd].filter(Boolean).join(' · ')):'';p.cap=el.value===auto?'':el.value});
    ov.querySelectorAll('[data-pstag]').forEach(function(el){asg.plays[+el.getAttribute('data-pstag')].tag=el.value});
    var co=ov.querySelector('#psCapOn');if(co&&co.checked!==asg.capOn){asg.capOn=co.checked;asg.capSet=true}
    var po=ov.querySelector('#psOnly');if(po)asg.only=po.value;var pl=ov.querySelector('#psPlayer');if(pl)asg.player=pl.checked;
    var h0=ov.querySelector('#psHead0'),h1=ov.querySelector('#psHead1'),h2=ov.querySelector('#psHead2');if(h0)asg.heads.pos=h0.value;if(h1)asg.heads.a=h1.value;if(h2)asg.heads.n=h2.value;var h3=ov.querySelector('#psHead3');if(h3)asg.heads.t=h3.value;psCxRead(ov,asg);
    ov.querySelectorAll('[data-psr]').forEach(function(el){var r=asg.rows[+el.getAttribute('data-psr')];if(r)r[el.getAttribute('data-k')]=el.value});
    var st=ov.querySelector('#psSideT'),sx=ov.querySelector('#psSideX');if(st)asg.side.title=st.value;if(sx)asg.side.text=sx.value;
  }
  async function loadFields(){fields=await psFieldsFor(cur(),fcache);paint()}
  function close(){ov.remove();document.removeEventListener('keydown',onKey,true)}
  function cur(){return {title:ov.querySelector('#psTitle').value,field:(ov.querySelector('#psField .on')||{}).getAttribute?ov.querySelector('#psField .on').getAttribute('data-v'):'N',
    frontTitle:ov.querySelector('#psFT').value,frontNotes:ov.querySelector('#psFN').value,covTitle:ov.querySelector('#psCT').value,coverageNotes:ov.querySelector('#psCN').value,
    layout:asg.layout,plays:asg.plays.slice(0,psLayoutSlots(asg.layout)),rows:asg.rows,side:asg.side,zoom:asg.zoom,heads:asg.heads,pkg:asg.pkg,col3:asg.col3,cx:asg.cx,capOn:asg.capOn,only:asg.only,player:asg.player}}
  function store(){
    asgRead();
    var s=cur();card.sheetTitle=s.title;card.sheetField=s.field;card.frontTitle=s.frontTitle;card.frontNotes=s.frontNotes;card.covTitle=s.covTitle;card.coverageNotes=s.coverageNotes;
    if(asg.layout==='notes')delete card.sheetLayout;else card.sheetLayout=asg.layout;
    card.sheetPlays=asg.plays.filter(function(p){return p.id!=null||p.cap||p.tag}).map(function(p){return {id:p.id,cap:p.cap,tag:p.tag||'',z:p.z||1,x:p.x,y:p.y}});if(asg.capSet)card.sheetCapOn=asg.capOn;
    card.sheetZoom={z:asg.zoom.z,x:asg.zoom.x,y:asg.zoom.y};card.sheetHeads={pos:asg.heads.pos,a:asg.heads.a,n:asg.heads.n,t:asg.heads.t};card.sheetCol3=!!asg.col3;if(asg.layout==='concept')card.sheetCx=asg.cx;
    card.sheetOnly=asg.only||'';card.sheetPlayer=!!asg.player;
    if(asg.layout==='six'){card.sheetPkgHead=asg.pkg.head;card.sheetPkgSec=asg.pkg.sec}
    card.sheetRows=asg.rows.map(function(r){return {pos:r.pos,a:r.a,n:r.n,t:r.t||''}});card.sheetSide={title:asg.side.title,text:asg.side.text};
    try{localStorage.setItem('jbSheetTitles',JSON.stringify({front:s.frontTitle,cov:s.covTitle}))}catch(_){}
    autoSave();
  }
  var brand={on:false,has:false};
  function tplSync(){
    var t=psTemplateFor(ov.querySelector('#psFT').value,ov.querySelector('#psCT').value);
    ov.querySelectorAll('#psTpl button').forEach(function(b){b.classList.toggle('on',!!t&&b.getAttribute('data-v')===t.k)});
    var ph=t||PS_TEMPLATES[0];ov.querySelector('#psFNed').setAttribute('data-ph',ph.ph1);ov.querySelector('#psCNed').setAttribute('data-ph',ph.ph2);
  }
  function brandRow(){
    var r=ov.querySelector('#psBrandRow');
    if(!r.querySelector('.jb-bp')){r.innerHTML='<div class="ps-f"><span>Branding</span>'+jbBrandPickerHTML('sheet')+'</div><div id="psBrandWarn"></div>';
      jbBindBrandPicker(r,'sheet',async function(){brand=await jbBrandFor('sheet');brandRow();paint()})}
    r.querySelector('#psBrandWarn').innerHTML=brand.mode!=='team'?'':
      (brand.problem==='link'?'<span class="ps-warn">Your logo is a web link, which can\'t be put into downloads. Upload the logo file in <button class="ps-link" data-ps="branding">Account &rarr; Team branding</button>.</span>':
       brand.problem==='file'?'<span class="ps-warn">Your uploaded logo could not be read. Upload it again in Account &rarr; Team branding.</span>':'');
  }
  var raf=0;
  function paint(){cancelAnimationFrame(raf);raf=requestAnimationFrame(function(){
    _psHits=[];var fit=psDrawSheet(cv,asg.layout!=='notes'?fields:field,cur(),1,brand);hitsLast=_psHits;_psHits=null;lastFit=fit;inlPlace();psRtSync(ov);
    var nzv=ov.querySelector('#psNZ');if(nzv){nzv.value=Math.round(asg.zoom.z*100);ov.querySelector('#psNZv').textContent=nzv.value+'%'}
    asg.plays.forEach(function(p,i){var zi=ov.querySelector('[data-pszoom="'+i+'"]');if(zi){zi.value=Math.round((p.z||1)*100);ov.querySelector('[data-pszv="'+i+'"]').textContent=zi.value+'%'}});
    // Print-size check: the page prints at 7.5in wide, so design units -> points is 72*7.5/PS_W
    var pt=fit.size?Math.round(fit.size*72*7.5/PS_W*10)/10:0;
    ov.querySelector('#psFit').textContent=fit.over?'Too much text to fit. Trim it a little or it will run past the boxes.':(pt&&pt<8?'Notes print at about '+pt+' pt, which is hard to read at letter size. Trim some text.':(fit.size<14?'Text shrunk to fit (prints at about '+pt+' pt).':''));
  })}
  ov.addEventListener('input',function(e){
    var zi=e.target.closest&&e.target.closest('[data-pszoom]');if(zi){var p=asg.plays[+zi.getAttribute('data-pszoom')];if(p)p.z=zi.value/100}
    if(e.target.id==='psNZ')asg.zoom.z=e.target.value/100;
    store();tplSync();var pn=ov.querySelector('#psPlayerNote');if(pn)pn.hidden=!asg.player;paint()});
  // Preview: drag a play to move it, scroll / pinch to zoom it, tap words to jump to their box.
  function hitAt(e){var r=cv.getBoundingClientRect();if(!r.width)return null;var PW=cv._pw||PS_W,PH=cv._ph||PS_H,px=(e.clientX-r.left)*PW/r.width,py=(e.clientY-r.top)*PH/r.height;
    for(var i=hitsLast.length-1;i>=0;i--){var h=hitsLast[i];if(px>=h.x&&px<=h.x+h.w&&py>=h.y&&py<=h.y+h.h)return {h:h,k:PW/r.width}}return null}
  function zsOf(h){return h.i<0?asg.zoom:asg.plays[h.i]}
  var pdrag=null;
  cv.style.touchAction='none';
  // Edit on the sheet: tapping any text on the preview opens an editor right on top of it. It writes
  // into the same field the form uses, so the form, the preview and the saved sheet stay in step.
  var inl=null,lastFit=null;
  function inlClose(){if(!inl)return;var x=inl;inl=null;try{if(x.off)x.off()}catch(_){}x.el.remove()}
  function inlPlace(){
    if(!inl)return;var r=cv.getBoundingClientRect(),k=r.width/(cv._pw||PS_W),h=inl.h;
    inl.el.style.left=(h.x*k)+'px';inl.el.style.top=(h.y*k)+'px';inl.el.style.width=Math.max(70,h.w*k)+'px';
    // keep the toolbar on the sheet: hang it from the right edge for a box on the right half
    var tb=inl.el.querySelector('.ps-rt-bar');if(tb){var rightHalf=h.x+h.w/2>(cv._pw||PS_W)/2;tb.style.left=rightHalf?'auto':'0';tb.style.right=rightHalf?'0':'auto';
      // near the top of the sheet there is no room above, so the toolbar hangs below the field
      var below=h.y*k<96;tb.style.bottom=below?'auto':'100%';tb.style.top=below?'100%':'auto';tb.style.margin=below?'6px 0 0':'0 0 6px'}
    if(inl.multi&&(h.kind==='fn'||h.kind==='cn')){inl.f.style.minHeight=(h.h*k)+'px';inl.f.style.fontSize=(((lastFit&&lastFit.size)||16)*k)+'px';inl.f.style.padding=(4*k)+'px '+(14*k)+'px'}
    else{inl.f.style.minHeight=Math.max(26,h.h*k)+'px';inl.f.style.fontSize=Math.max(12,Math.min(h.h*k*.5,30))+'px';inl.f.style.lineHeight=inl.multi?'1.25':Math.max(22,h.h*k-4)+'px'}
  }
  function inlOpen(h,el,sel){
    inlClose();var stage=ov.querySelector('#psStage'),box=document.createElement('div');box.className='ps-inl';
    // el is the form's box or its hidden field; either way edit the field's value with the full toolbar
    var src=el.classList.contains('ps-rt-ed')?el.parentNode.querySelector('.ps-rt-src'):el,multi=src.tagName==='TEXTAREA',lab=esc((src._rt&&src._rt.getAttribute('aria-label'))||el.getAttribute('aria-label')||'Text'),f;
    box.innerHTML=psRtBarHtml()+'<div class="ps-rt-ed ps-inl-ed'+(multi?'':' ps-inl-one')+'" contenteditable="true" role="textbox"'+(multi?' aria-multiline="true"':'')+' aria-label="'+lab+'"></div>';
    stage.appendChild(box);f=box.querySelector('.ps-inl-ed');
    inl={el:box,h:h,rich:true,multi:multi,f:f,off:psRtAttach(f,box.querySelector('.ps-rt-bar'),src)};
    var rich=true;
    f.setAttribute('data-for',sel);inlPlace();
    f.addEventListener('keydown',function(ev){if(ev.key==='Escape'||(ev.key==='Enter'&&!multi)){ev.preventDefault();ev.stopPropagation();inlClose()}});
    box.addEventListener('pointerdown',function(ev){ev.stopPropagation()});
    box.addEventListener('focusout',function(){var b=box;setTimeout(function(){if(inl&&inl.el===b&&!b.contains(document.activeElement))inlClose()},0)});
    setTimeout(function(){f.focus({preventScroll:true});
      var rg=document.createRange();rg.selectNodeContents(f);if(multi)rg.collapse(false);var sl=window.getSelection();sl.removeAllRanges();sl.addRange(rg)},0);
  }
  cv.addEventListener('pointerdown',function(e){var t=hitAt(e);if(!t)return;
    if(t.h.kind==='play'){pdrag={t:t,x:e.clientX,y:e.clientY,moved:false};cv.setPointerCapture(e.pointerId);e.preventDefault();return}
    var sel=null,h=t.h;
    var simple={title:'#psTitle',ft:'#psFT',fn:'#psFNed',ct:'#psCT',cn:'#psCNed'};
    if(simple[h.kind])sel=simple[h.kind];
    else if(h.kind==='cap')sel='[data-pscap="'+h.i+'"]';else if(h.kind==='tag')sel='[data-pstag="'+h.i+'"]';else if(h.kind==='pkg')sel=h.i?'#psPkgSec':'#psPkgHead';else if(h.kind==='head')sel=h.i===2&&asg.layout==='stack'?'#psSideT':'#psHead'+h.i;
    else if(h.kind==='cxdesc')sel='#psCxDesc';else if(h.kind==='side')sel='#psSideX';else if(h.kind==='pos'||h.kind==='a'||h.kind==='n'||h.kind==='t')sel='[data-psr="'+h.i+'"][data-k="'+h.kind+'"]';
    var el=sel&&ov.querySelector(sel);if(el){e.preventDefault();inlOpen(h,el,sel)}
  });
  cv.addEventListener('pointermove',function(e){if(!pdrag)return;var zs=zsOf(pdrag.t.h),cur2=null;
    for(var i=0;i<hitsLast.length;i++){var hh=hitsLast[i];if(hh.kind==='play'&&hh.i===pdrag.t.h.i){cur2=hh;break}}
    if(!zs||!cur2)return;var dx=(e.clientX-pdrag.x)*pdrag.t.k,dy=(e.clientY-pdrag.y)*pdrag.t.k;if(Math.abs(dx)+Math.abs(dy)>1)pdrag.moved=true;
    zs.x-=dx/cur2.dw;zs.y-=dy/cur2.dh;pdrag.x=e.clientX;pdrag.y=e.clientY;paint()});
  var pend=function(){if(!pdrag)return;pdrag=null;store();paint()};cv.addEventListener('pointerup',pend);cv.addEventListener('pointercancel',pend);
  cv.addEventListener('wheel',function(e){var t=hitAt(e);if(!t||t.h.kind!=='play')return;e.preventDefault();var zs=zsOf(t.h);if(!zs)return;
    zs.z=Math.max(.5,Math.min(3,(zs.z||1)*Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.002))));store();paint()},{passive:false});
  ov.addEventListener('change',function(e){var sel=e.target.closest('[data-psplay]');if(!sel)return;
    var i=+sel.getAttribute('data-psplay'),v=sel.value;asg.plays[i].id=v===''?null:(isNaN(+v)?v:+v);asg.plays[i].z=1;asg.plays[i].x=.5;asg.plays[i].y=.5;asg.plays[i].cap='';store();asgHTML();loadFields()});
  ov.addEventListener('click',function(e){
    if(e.target===ov){close();return}
    var lB=e.target.closest('#psLay button');
    if(lB){store();asg.layout=lB.getAttribute('data-v');if(!asg.capSet)asg.capOn=asg.layout!=='stack';ov.querySelectorAll('#psLay button').forEach(function(b){b.classList.toggle('on',b===lB);b.setAttribute('aria-pressed',b===lB)});asgHTML();store();loadFields();paint();return}
    var rs=e.target.closest('[data-psrows]');
    if(rs){store();var hasText=asg.rows.some(function(r){return r.a||r.n});if(hasText&&!confirm('Replace the rows? The rules you typed will be cleared.'))return;
      asg.rows=psRowPreset(rs.getAttribute('data-psrows'));asgHTML();store();paint();return}
    var mv=e.target.closest('[data-psmv]');if(mv){store();var mm=mv.getAttribute('data-psmv').split('_'),a1=+mm[0],b1=a1+(+mm[1]);
      if(b1>=0&&b1<asg.plays.length){var tmp=asg.plays[a1];asg.plays[a1]=asg.plays[b1];asg.plays[b1]=tmp;var ft=fields[a1];fields[a1]=fields[b1];fields[b1]=ft}asgHTML();store();paint();return}
    if(e.target.id==='psCapOn'){store();asgHTML();store();paint();return}
    if(e.target.id==='psCol3'){store();asg.col3=e.target.checked;asgHTML();store();paint();return}
    var zr=e.target.closest('[data-pszr]');if(zr){var zp=asg.plays[+zr.getAttribute('data-pszr')];if(zp){zp.z=1;zp.x=.5;zp.y=.5}store();paint();return}
    if(e.target.closest('#psNZr')){asg.zoom={z:1,x:.5,y:.5};store();paint();return}
    var rmB=e.target.closest('[data-psrm]');
    if(rmB){store();asg.rows.splice(+rmB.getAttribute('data-psrm'),1);asgHTML();store();paint();return}
    if(e.target.closest('[data-psadd]')){store();asg.rows.push({pos:'',a:'',n:''});asgHTML();store();paint();var ins=ov.querySelectorAll('.ps-pos');if(ins.length)ins[ins.length-1].focus();return}
    if(e.target.closest('[data-psfitall]')){store();asg.plays.forEach(function(p){p.z=1;p.x=.5;p.y=.5});asg.zoom={z:1,x:.5,y:.5};store();if(typeof asgHTML==='function')asgHTML();paint();return}
    var segB=e.target.closest('#psField button');
    if(segB){ov.querySelectorAll('#psField button').forEach(function(b){b.classList.toggle('on',b===segB)});store();paint();return}
    var tB=e.target.closest('#psTpl button');
    if(tB){var t=PS_TEMPLATES.filter(function(x){return x.k===tB.getAttribute('data-v')})[0];
      if(t){ov.querySelector('#psFT').value=t.front;ov.querySelector('#psCT').value=t.cov;store();tplSync();
        // Untouched rules table follows the template (pass rows for Offense pass, and so on)
        if(PS_ROW_PRESETS[t.k]&&!asg.rows.some(function(r){return r.a||r.n})){asg.rows=psCovRules(psRowPreset(t.k),card);asgHTML();store()}
        paint()}return}
    var a=e.target.closest('[data-ps]');if(!a)return;var act=a.getAttribute('data-ps');
    if(act==='close'){close();return}
    if(act==='branding'){close();var bm=document.getElementById('brandingModal');if(bm)bm.style.display='flex';return}
    if(act==='playbook'){store();psToPlaybook(card,ov.querySelector('#psMsg'),close);return}
    store();psExport(act,ov.querySelector('#psMsg'));
  });
  function onKey(e){if(e.key==='Escape'&&document.body.contains(ov)){e.preventDefault();e.stopPropagation();if(inl){inlClose();return}close()}}
  document.addEventListener('keydown',onKey,true);
  asgHTML();tplSync();brandRow();paint();
  brand=await jbBrandFor('sheet');brandRow();paint();
  if(asg.layout!=='notes')await loadFields();
  field=await psFieldImage(card);fcache[card.id]=fcache[card.id]||field;paint();
}

// Simpler, more reliable export: open print-friendly window
// ===== PACKET BUILDER =====
// Filter cards (this file or every file) by down & distance, formation, front, field zone, tags or
// words; group them (each group gets a title page); then print / PDF, fill an install sheet, or
// copy them into a new file in that order.
var PK={scope:'file',f:{down:[],dist:[],form:[],front:[],zone:[],tag:[]},q:'',group:'none',name:''};
var PK_DIST=[['short','Short (1-3)'],['med','Medium (4-6)'],['long','Long (7+)'],['goal','Goal']];
function pkDD(dd){
  var m=/^\s*([1-4])\s*(?:st|nd|rd|th)?\s*(?:&|and|-|\/|\s)\s*(goal|g|\d+)\b/i.exec(String(dd||''));
  if(!m){ // words work too: 3rd & long, 2nd and medium, 4th & inches
    var w=/^\s*([1-4])\s*(?:st|nd|rd|th)?\s*(?:&|and|-|\/|\s)\s*(long|med(?:ium)?|short|inches)\b/i.exec(String(dd||''));if(!w)return null;
    var k=w[2].toLowerCase();return {down:+w[1],dist:k==='long'?'long':/^med/.test(k)?'med':'short'}}
  var d=+m[1],t=m[2].toLowerCase(),dist=(t==='goal'||t==='g')?'goal':(+t<=3?'short':+t<=6?'med':'long');
  return {down:d,dist:dist};
}
// '' = blank, 'ok' = read as a down and distance, 'bad' = typed but not readable, so filters skip it.
function pkDDState(dd){return !String(dd||'').trim()?'':pkDD(dd)?'ok':'bad'}
var PK_DD_HELP='Not read as a down and distance, so down and distance filters and call sheets will skip this card. Try 3rd & 7, 2nd & Goal or 3rd & Long.';
function pkOrd(n){return n+(n===1?'st':n===2?'nd':n===3?'rd':'th')}
function pkFacets(c){
  var dd=pkDD(c.dd),form=(c._offPreset!=null&&offPresets[c._offPreset])?offPresets[c._offPreset].name:(FORMATIONS[c.fk]?FORMATIONS[c.fk].name:'');
  var front=c.dfk&&c.dfk!=='none'?((c._defPreset!=null&&defPresets[c._defPreset])?defPresets[c._defPreset].name:(DEF_FRONTS[c.dfk]?DEF_FRONTS[c.dfk].name:'')):'';
  var zn='';SP_ZONES.forEach(function(z){if(z[0]===(c.fieldZone||'mid'))zn=z[1]});
  return {down:dd?String(dd.down):'',dist:dd?dd.dist:'',form:form,front:front,zone:zn,tags:(c.tags||[]).slice()};
}
// Every card in scope, with the file it lives in.
function pkPool(){
  syncActiveFile();
  var pd=appMode==='playdesign',out=[];
  games.forEach(function(g,gi){
    if(PK.scope==='file'&&gi!==activeGameIdx)return;
    var list=gi===activeGameIdx?cards:(pd?(g.playDesigns||[]):(g.cards||[]));
    list.forEach(function(c,ci){out.push({c:c,gi:gi,ci:ci,fx:pkFacets(c)})});
  });
  return out;
}
function pkMatch(it){
  var f=PK.f,x=it.fx;
  if(f.down.length&&f.down.indexOf(x.down)<0)return false;
  if(f.dist.length&&f.dist.indexOf(x.dist)<0)return false;
  if(f.form.length&&f.form.indexOf(x.form)<0)return false;
  if(f.front.length&&f.front.indexOf(x.front)<0)return false;
  if(f.zone.length&&f.zone.indexOf(x.zone)<0)return false;
  if(f.tag.length&&!x.tags.some(function(t){return f.tag.indexOf(t)>=0}))return false;
  if(PK.q.trim()){
    var hay=[it.c.play,it.c.dd,it.c.notes,x.form,x.front,x.tags.join(' ')].join(' ').toLowerCase();
    if(!PK.q.toLowerCase().split(/\s+/).filter(Boolean).every(function(w){return hay.indexOf(w)>=0}))return false;
  }
  return true;
}
function pkGroupKey(it){
  var x=it.fx,g=PK.group;
  if(g==='front')return x.front||'No front';
  if(g==='form')return x.form||'No formation';
  if(g==='zone')return x.zone||'Open';
  if(g==='tag')return x.tags[0]||'No tag';
  if(g==='dd'){if(!x.down)return 'No down & distance';var dl={short:'Short',med:'Medium',long:'Long',goal:'Goal'}[x.dist];return pkOrd(+x.down)+' & '+dl}
  if(g==='down')return x.down?pkOrd(+x.down)+' down':'No down';
  return '';
}
function pkGroups(){
  var hits=pkPool().filter(pkMatch);
  if(PK.group==='none')return [{label:'',items:hits}];
  var map={},order=[];
  hits.forEach(function(it){var k=pkGroupKey(it);if(!map[k]){map[k]=[];order.push(k)}map[k].push(it)});
  if(PK.group==='dd'||PK.group==='down'){var rank=function(k){var m=/^(\d)/.exec(k);var dr=m?+m[1]:9;var dist=/Short/.test(k)?0:/Medium/.test(k)?1:/Long/.test(k)?2:/Goal/.test(k)?3:0;return dr*10+dist};order.sort(function(a,b){return rank(a)-rank(b)})}
  return order.map(function(k){return {label:k,items:map[k]}});
}
function pkAutoName(){
  var f=PK.f,bits=[];
  if(f.down.length)bits.push(f.down.map(function(d){return pkOrd(+d)}).join('/'));
  if(f.dist.length)bits.push(f.dist.map(function(d){return {short:'Short',med:'Medium',long:'Long',goal:'Goal'}[d]}).join('/'));
  var s=bits.join(' & ');
  [f.form,f.front,f.zone,f.tag].forEach(function(a){if(a.length)s+=(s?' · ':'')+a.join('/')});
  if(PK.q.trim())s+=(s?' · ':'')+'"'+PK.q.trim()+'"';
  return s||(PK.scope==='all'?'All cards':((games[activeGameIdx]&&games[activeGameIdx].name)||'Packet'));
}
function pkOpen(){
  var ov=document.getElementById('pkOv');
  if(!ov){ov=document.createElement('div');ov.id='pkOv';ov.className='jbs-ov';document.body.appendChild(ov)}
  ov.style.display='flex';pkRender();
  if(typeof jbTrack==='function')jbTrack('packet_builder_opened',{});
}
function pkClose(){var ov=document.getElementById('pkOv');if(ov)ov.style.display='none'}
function pkRender(){
  var ov=document.getElementById('pkOv');if(!ov)return;
  var pool=pkPool(),groups=pkGroups(),total=groups.reduce(function(a,g){return a+g.items.length},0);
  var opts=function(key){var seen={},o=[];pool.forEach(function(it){var vs=key==='tag'?it.fx.tags:[it.fx[key]];vs.forEach(function(v){if(v&&!seen[v]){seen[v]=1;o.push(v)}})});return o.sort()};
  var chips=function(key,list){
    if(!list.length)return '<span class="pk-none">None on these cards yet</span>';
    return list.map(function(o){var v=Array.isArray(o)?o[0]:o,l=Array.isArray(o)?o[1]:o,on=PK.f[key].indexOf(v)>=0;
      return '<button class="pk-chip'+(on?' on':'')+'" data-pkf="'+key+'" data-v="'+esc(v)+'" aria-pressed="'+(on?'true':'false')+'">'+esc(l)+'</button>'}).join('');
  };
  var h='<div class="jbs-box pk-box" role="dialog" aria-label="Packet builder"><div class="jbs-top"><div class="jbs-ttl">Packet builder</div>';
  h+='<div class="pk-seg" role="group" aria-label="Which cards"><button data-pkscope="file" class="'+(PK.scope==='file'?'on':'')+'">This file</button><button data-pkscope="all" class="'+(PK.scope==='all'?'on':'')+'">All files</button></div>';
  h+='<div style="flex:1"></div><button class="jbs-x" id="pkClose" aria-label="Close">&#x2715;</button></div>';
  h+='<div class="pk-body"><div class="pk-filters">';
  h+='<input class="pk-q" id="pkQ" type="search" placeholder="Words in the name, notes or tags&hellip;" value="'+esc(PK.q)+'" aria-label="Search words"/>';
  h+='<div class="pk-h">Down</div><div class="pk-chips">'+chips('down',[['1','1st'],['2','2nd'],['3','3rd'],['4','4th']])+'</div>';
  h+='<div class="pk-h">Distance</div><div class="pk-chips">'+chips('dist',PK_DIST)+'</div>';
  var badDD=pool.filter(function(it){return pkDDState(it.c.dd)==='bad'});
  if(badDD.length)h+='<div class="pk-unc" id="pkUnc" role="status"><b>'+badDD.length+' unclassified.</b> '+(badDD.length===1?'This card has':'These cards have')+' a down and distance that can&rsquo;t be read, so Down and Distance leave '+(badDD.length===1?'it':'them')+' out: '+badDD.slice(0,4).map(function(it){return esc(jbCardName(it.c))+' (&ldquo;'+esc(String(it.c.dd).slice(0,24))+'&rdquo;)'}).join(', ')+(badDD.length>4?' and '+(badDD.length-4)+' more':'')+'. Fix it on the card, like 3rd &amp; 7.</div>';
  h+='<div class="pk-h">Formation</div><div class="pk-chips">'+chips('form',opts('form'))+'</div>';
  h+='<div class="pk-h">Front</div><div class="pk-chips">'+chips('front',opts('front'))+'</div>';
  h+='<div class="pk-h">Field zone</div><div class="pk-chips">'+chips('zone',opts('zone'))+'</div>';
  h+='<div class="pk-h">Tags</div><div class="pk-chips">'+chips('tag',opts('tag'))+'</div>';
  h+='<button class="pk-clear" id="pkClear">Clear filters</button>';
  h+='</div><div class="pk-right">';
  h+='<div class="pk-row"><span class="pk-h" style="margin:0">Group by</span><div class="pk-seg pk-seg-w" role="group" aria-label="Group by">';
  [['none','No groups'],['front','Front'],['form','Formation'],['dd','Down &amp; distance'],['down','Down'],['zone','Field zone'],['tag','Tag']].forEach(function(o){h+='<button data-pkg="'+o[0]+'" class="'+(PK.group===o[0]?'on':'')+'">'+o[1]+'</button>'});
  h+='</div></div>';
  h+='<div class="pk-row"><input class="pk-q" id="pkName" placeholder="'+esc(pkAutoName())+'" value="'+esc(PK.name)+'" aria-label="Packet name"/></div>';
  h+='<div class="pk-count"><b>'+total+'</b> card'+(total===1?'':'s')+(PK.group!=='none'?' in <b>'+groups.length+'</b> group'+(groups.length===1?'':'s')+', each with a title page':'')+'</div>';
  h+='<div class="pk-list">';
  if(!total)h+='<p class="pk-empty">No cards match. Loosen a filter, or tag your cards (D&amp;D, front, formation) so they can be found.</p>';
  groups.forEach(function(g){
    if(!g.items.length)return;
    if(g.label)h+='<div class="pk-gh">'+esc(g.label)+' <span>'+g.items.length+'</span></div>';
    g.items.forEach(function(it){var c=it.c;h+='<div class="pk-it"><span class="pk-nm">'+esc(c.play||'Untitled')+'</span><span class="pk-meta">'+esc([c.dd,it.fx.form,it.fx.front].filter(Boolean).join(' · '))+(PK.scope==='all'?' <i>'+esc(games[it.gi]&&games[it.gi].name||'')+'</i>':'')+'</span></div>'});
  });
  h+='</div><div class="pk-out">';
  h+='<button class="pk-go" data-pkout="print"'+(total?'':' disabled')+'>Print / PDF</button>';
  h+='<button class="pk-go" data-pkout="sheet"'+(total?'':' disabled')+'>Install sheet</button>';
  h+='<button class="pk-go" data-pkout="file"'+(total?'':' disabled')+'>Copy to a new file</button>';
  h+='</div></div></div></div>';
  ov.innerHTML=h;
  var q=ov.querySelector('#pkQ'),t=0;
  q.oninput=function(){clearTimeout(t);t=setTimeout(function(){var pos=q.selectionStart;PK.q=q.value;pkRender();var q2=document.getElementById('pkQ');q2.focus();try{q2.setSelectionRange(pos,pos)}catch(_){}},200)};
  ov.querySelector('#pkName').oninput=function(){PK.name=this.value};
  ov.querySelector('#pkClose').onclick=pkClose;
  ov.querySelector('#pkClear').onclick=function(){PK.f={down:[],dist:[],form:[],front:[],zone:[],tag:[]};PK.q='';pkRender()};
  ov.onclick=function(e){
    if(e.target===ov){pkClose();return}
    var b=e.target.closest('[data-pkf]');if(b){var k=b.getAttribute('data-pkf'),v=b.getAttribute('data-v'),a=PK.f[k],i=a.indexOf(v);if(i>=0)a.splice(i,1);else a.push(v);pkRender();return}
    var sc=e.target.closest('[data-pkscope]');if(sc){PK.scope=sc.getAttribute('data-pkscope');pkRender();return}
    var gb=e.target.closest('[data-pkg]');if(gb){PK.group=gb.getAttribute('data-pkg');pkRender();return}
    var o=e.target.closest('[data-pkout]');if(o&&!o.disabled)pkOutput(o.getAttribute('data-pkout'));
  };
}
function pkOutput(kind){
  var groups=pkGroups().filter(function(g){return g.items.length}),name=(PK.name||'').trim()||pkAutoName();
  var flat=[];groups.forEach(function(g){g.items.forEach(function(it){flat.push(it.c)})});
  if(kind==='print'){
    var list=[];
    if(PK.group!=='none')groups.forEach(function(g){list.push({__title:g.label,__sub:name,__n:g.items.length});g.items.forEach(function(it){list.push(it.c)})});
    else list=flat;
    exportPrintView(list,{title:name});
  }else if(kind==='sheet'){
    pkClose();jbSheetNew(name);jbSheet.slots=flat.slice();jbSheet.sel=-1;jbSheet._handoff=true;jbSheet._g=null;
    if(flat.length>6&&jbSheet.per<6)jbSheet.per=6;
    jbOpenInstallSheet();jbSheetStore();
  }else if(kind==='file'){
    syncActiveFile();
    var g=mkGame(name.slice(0,60)),pd=appMode==='playdesign',arr=flat.map(function(c){var cl=JSON.parse(JSON.stringify(c));cl.id=nid++;return cl});
    if(pd){g.playDesigns=arr;g.cards=[mkCard()]}else g.cards=arr;
    games.push(g);pkClose();switchGame(games.length-1);autoSave();
    showToast(arr.length+' card'+(arr.length===1?'':'s')+' copied to “'+g.name+'”');
  }
  if(typeof jbTrack==='function')jbTrack('packet_built',{out:kind,n:flat.length,groups:groups.length});
}
async function exportPrintView(subsetCards,pvOpts){
  try{jbObMark('export')}catch(_){}
  // Optional subsetCards: print just those (multi-select "Print"); default = every card in the file.
  var win = window.open('','_blank','width=900,height=700');
  if(!win){alert('Please allow popups for export');return}
  var isPD=appMode==='playdesign';
  var printList=(subsetCards&&subsetCards.length)?subsetCards:cards;
  var html = '<!DOCTYPE html><html><head><title>'+esc((pvOpts&&pvOpts.title)||gameTitle)+' - '+(isPD?'Play Designs':'Scout Cards')+'</title>';
  if(isPD){
    html += '<style>@page{size:portrait;margin:0.25in}body{margin:0;font-family:Arial,sans-serif}';
    html += '.card{page-break-after:always;padding:0;margin:0;display:flex;flex-direction:column;height:100vh;box-sizing:border-box}';
    html += '.card:last-child{page-break-after:auto}';
    html += '.card-field{flex:0 0 55%;display:flex;align-items:center;justify-content:center;overflow:hidden}';
    html += '.card-field img{width:100%;height:100%;object-fit:contain}';
    html += '.card-notes{flex:1;display:flex;gap:0;min-height:0;border-top:2px solid #000}';
    html += '.notes-col{flex:1;border:2px solid #000;border-top:none;display:flex;flex-direction:column;overflow:hidden}';
    html += '.notes-col:first-child{border-right:1px solid #000}';
    html += '.notes-col:last-child{border-left:1px solid #000}';
    html += '.notes-title{font-weight:900;font-size:16px;padding:6px 10px;border-bottom:2px solid #000;text-decoration:underline;font-family:Arial,sans-serif}';
    html += '.notes-body{padding:8px 10px;font-size:13px;line-height:1.5;font-family:Arial,sans-serif;white-space:pre-wrap;overflow:hidden;flex:1}';
  } else {
    html += '<style>@page{size:landscape;margin:0.3in}body{margin:0;font-family:Arial,sans-serif}';
    html += '.card{page-break-after:always;padding:0;margin:0;text-align:center;display:flex;align-items:center;justify-content:center;height:100vh}';
    html += '.card:last-child{page-break-after:auto}';
    html += '.card img{width:100%;height:100%;object-fit:contain}';
  }
  html += '.instructions{text-align:center;padding:16px;color:#666;font-size:13px;border-bottom:1px solid #ddd;margin-bottom:20px;display:flex;align-items:center;justify-content:center;gap:16px}';
  html += '.save-btn{background:#8b5cf6;color:#fff;border:none;padding:10px 28px;font-size:14px;font-weight:700;border-radius:4px;cursor:pointer;font-family:Arial,sans-serif;letter-spacing:.05em}';
  html += '.save-btn:hover{background:#2a5c43}';
  html += '@media print{.instructions{display:none!important}}';
  // Packet title pages
  html += '.tp{flex-direction:column!important;align-items:center;justify-content:center;text-align:center}';
  html += '.tp-bar{width:120px;height:10px;border-radius:5px;margin:0 auto 28px}';
  html += '.tp-t{font:900 56px Arial,sans-serif;letter-spacing:.02em;color:#161614;padding:0 40px}';
  html += '.tp-s{font:600 22px Arial,sans-serif;color:#6b6b66;margin-top:14px}';
  html += '.tp img{max-height:110px;max-width:260px;margin-bottom:26px}';
  html += '</style></head><body>';
  html += '<div class="instructions"><button class="save-btn" onclick="window.print()">SAVE PDF</button><span>Opens print dialog. Choose &ldquo;Save as PDF&rdquo; as the destination.</span></div>';

  var tpCol=(teamBranding&&teamBranding.primaryColor)||'#8b5cf6',tpLogo=(teamBranding&&(teamBranding.logoData||teamBranding.logoUrl))||'';
  for(var ci=0;ci<printList.length;ci++){
    var card = printList[ci];
    if(card&&card.__title!=null){
      html+='<div class="card tp">'+(tpLogo?'<img src="'+esc(tpLogo)+'" alt=""/>':'<div class="tp-bar" style="background:'+esc(tpCol)+'"></div>')+'<div class="tp-t">'+esc(card.__title)+'</div><div class="tp-s">'+esc(card.__sub||'')+(card.__sub?' &middot; ':'')+card.__n+' card'+(card.__n===1?'':'s')+'</div></div>';
      continue;
    }
    var svgStr = buildFullSVG(card,isPD?false:false);
    if(isPD){
      // For PD: render field-only SVG (no notes baked in)
      var prevM=appMode;appMode='playdesign';
      var pdSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+FW+' '+FH+'" width="'+FW*2+'" height="'+FH*2+'">';
      pdSvg+=buildField(card);pdSvg+=buildZones(getCurLines(card));pdSvg+=buildDrawnLines(getCurLines(card));
      var fOff=getPDOffPlayers(card);var fDef=getPDDefPlayers(card);
      pdSvg+=buildPlayers(fOff,{},null,'o_',false,card.cl,null,false);
      pdSvg+=buildPlayers(fDef,card.asgn,null,'d_',true,card.cl,card.routePts,true,true,card.pn);
      pdSvg+=buildTextLabels(card);pdSvg+=buildTextBoxes(card);
      pdSvg+='</svg>';
      appMode=prevM;
      var canvas=await svgToCanvas(pdSvg,FW*2,FH*2);
      if(!canvas)continue;
      var dataUrl=canvas.toDataURL('image/png');
      html+='<div class="card">';
      html+='<div class="card-field"><img src="'+dataUrl+'"/></div>';
      html+='<div class="card-notes">';
      html+='<div class="notes-col"><div class="notes-title">'+esc(card.frontTitle||'FRONTS: ADJUSTMENTS/STUNTS')+'</div>';
      html+='<div class="notes-body">'+esc(card.frontNotes||'')+'</div></div>';
      html+='<div class="notes-col"><div class="notes-title">'+esc(card.covTitle||'COVERAGE DETAILS:')+'</div>';
      html+='<div class="notes-body">'+esc(card.coverageNotes||'')+'</div></div>';
      html+='</div></div>';
    } else {
      var eh=FH;
      svgStr = buildFullSVG(card,false);
      var canvas=await svgToCanvas(svgStr,FW*2,eh*2);
      if(!canvas)continue;
      var dataUrl=canvas.toDataURL('image/png');
      html+='<div class="card"><img src="'+dataUrl+'"/></div>';
    }
  }

  html += '</body></html>';
  win.document.write(html);
  win.document.close();
}

// ===== PLAY GRID EXPORT =====
async function exportPlayGrid(perPage){
  var layouts={2:[2,1],4:[2,2],6:[3,2]};
  var layout=layouts[perPage]||[1,1];
  var cols=layout[0],rows=layout[1];
  // Get cards to export (respect tag filter)
  var exportCards=[];
  for(var i=0;i<cards.length;i++){
    if(activeTagFilter&&(!cards[i].tags||cards[i].tags.indexOf(activeTagFilter)<0))continue;
    exportCards.push(cards[i]);
  }
  if(exportCards.length===0){alert('No cards to export');return}

  var win=window.open('','_blank','width=900,height=700');
  if(!win){alert('Please allow popups for export');return}
  var html='<!DOCTYPE html><html><head><title>'+esc(gameTitle)+' - Grid Export</title>';
  html+='<style>@page{size:landscape;margin:0.2in}body{margin:0;font-family:Arial,sans-serif;background:#fff}';
  html+='.grid-page{display:grid;grid-template-columns:repeat('+cols+',1fr);grid-template-rows:repeat('+rows+',1fr);gap:4px;padding:4px;page-break-after:always;height:calc(100vh - 8px)}';
  html+='.grid-page:last-child{page-break-after:auto}';
  html+='.grid-cell{border:1px solid #ccc;border-radius:4px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative}';
  html+='.grid-cell img{width:100%;height:auto;display:block}';
  html+='.grid-label{position:absolute;bottom:2px;left:4px;font-size:9px;font-weight:bold;color:#333;background:rgba(255,255,255,.8);padding:1px 4px;border-radius:2px}';
  html+='.instructions{text-align:center;padding:12px;color:#666;font-size:12px;border-bottom:1px solid #ddd}';
  html+='</style></head><body>';
  html+='<div class="instructions">Press <b>Ctrl+P</b> (or Cmd+P) to print. '+perPage+' cards per page.</div>';

  var cardsPerPage=cols*rows;
  var pages=Math.ceil(exportCards.length/cardsPerPage);
  for(var pg=0;pg<pages;pg++){
    html+='<div class="grid-page">';
    for(var ci=0;ci<cardsPerPage;ci++){
      var idx2=pg*cardsPerPage+ci;
      if(idx2<exportCards.length){
        var c=exportCards[idx2];
        var svgStr=buildFullSVG(c);
        var canvas=await svgToCanvas(svgStr,FW*2,FH*2);
        if(canvas){
          var dataUrl=canvas.toDataURL('image/png');
          html+='<div class="grid-cell"><img src="'+dataUrl+'"/>';
          html+='<span class="grid-label">'+(c.play||'Unnamed')+' | '+(c.dd||'')+'</span></div>';
        } else {
          html+='<div class="grid-cell"></div>';
        }
      } else {
        html+='<div class="grid-cell"></div>';
      }
    }
    html+='</div>';
  }
  html+='</body></html>';
  win.document.write(html);win.document.close();
}

// ===== INSTALL SHEET BUILDER =====
// Pick plays from any week into 2/4/6/8-box pages (CHLK "playbook builder" style), numbered,
// with the team's logo in both top corners, then print or save as PDF. The sheet lives for
// the session: cards are referenced directly, so edits to a play show up on the sheet.
var jbSheet={per:6,title:'',num:true,slots:[],sel:-1};
var JB_SHEET_LAYOUT={2:[1,2],4:[2,2],6:[2,3]};
// 8, 10 and 12 keep the 6-box page and run onto a second page (8 = 6 + 2, 10 = 6 + 4, 12 = 6 + 6).
function jbCap(){return Math.min(jbSheet.per,6)}
function jbTotalBoxes(need){return Math.max(1,Math.ceil(Math.max(need,1)/jbSheet.per))*jbSheet.per}
// Boxes per printed page: each set of N boxes starts on a fresh page, 6 to a page.
function jbPageBoxes(T){var per=jbSheet.per,cap=jbCap(),out=[];for(var s0=0;s0<T;s0+=per){for(var p0=0;p0<per;p0+=cap){var pg=[];for(var k=p0;k<Math.min(per,p0+cap);k++)pg.push(s0+k);out.push(pg)}}return out}
// One copy suffix, numbered: Dagger (copy), Dagger (copy 2). Copying a copy does not stack them.
function jbCopyName(name,list){var base=String(name||'').replace(/(\s*\(copy(?: \d+)?\))+\s*$/i,'').trim()||'Untitled play',have={};
  (list||[]).forEach(function(c){have[String(c.play||'').trim().toLowerCase()]=1});
  var n=base+' (copy)';for(var i=2;have[n.toLowerCase()];i++)n=base+' (copy '+i+')';return n}
function jbCardName(c){return (c.play||'').trim()||'Untitled play'}
function jbCardThumb(c){try{return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(buildFullSVG(c))}catch(e){return ''}}
function jbSheetPages(){
  var last=-1;for(var i=0;i<jbSheet.slots.length;i++)if(jbSheet.slots[i])last=i;
  var need=Math.max(last+2,1);if(jbSheet.sel>=0)need=Math.max(need,jbSheet.sel+1);
  return jbPageBoxes(jbTotalBoxes(need)).length;
}
function jbSheetAdd(card){
  var at=jbSheet.sel>=0?jbSheet.sel:-1;
  if(at<0){at=0;while(jbSheet.slots[at])at++}
  jbSheet.slots[at]=card;
  // Selection walks forward so tapping plays in order fills the sheet in order.
  if(jbSheet.sel>=0){var n=jbSheet.sel+1;jbSheet.sel=jbSheet.slots[n]?-1:n}
}
// Installs are saved by name with the file they were built in, so Monday's sheet is never Tuesday's.
// A saved slot points at a card by its file name and card id.
function jbInstalls(){var g=games[activeGameIdx];if(!g)return [];if(!g.installs)g.installs=[];return g.installs}
function jbSlotRef(c){if(!c)return null;for(var i=0;i<games.length;i++){var gc=i===activeGameIdx?cards:(games[i].cards||[]);if(gc.indexOf(c)>=0)return {f:games[i].name||'',c:c.id}}return null}
function jbSlotCard(r){if(!r)return null;for(var i=0;i<games.length;i++){if((games[i].name||'')!==r.f)continue;var gc=i===activeGameIdx?cards:(games[i].cards||[]);for(var k=0;k<gc.length;k++)if(gc[k].id===r.c)return gc[k]}return null}
function jbInstallName(base){var L=jbInstalls().map(function(r){return (r.title||'').toLowerCase()}),g=games[activeGameIdx];base=base||((g&&g.name?g.name+' ':'')+'Install');
  if(L.indexOf(base.toLowerCase())<0)return base;for(var n=2;;n++)if(L.indexOf((base+' '+n).toLowerCase())<0)return base+' '+n}
function jbSheetStore(){var L=jbInstalls(),has=jbSheet.slots.some(Boolean),at=-1;for(var i=0;i<L.length;i++)if(L[i].id===jbSheet.id)at=i;
  if(at<0&&!has)return; // nothing worth saving yet
  if(!jbSheet.id)jbSheet.id='in'+Date.now().toString(36)+Math.floor(Math.random()*1e4);
  var rec={id:jbSheet.id,title:jbSheet.title||'Install',per:jbSheet.per,num:!!jbSheet.num,slots:jbSheet.slots.map(jbSlotRef),at:Date.now()};
  if(at<0)L.push(rec);else L[at]=rec;
  var g=games[activeGameIdx];g.lastInstall=rec.id;g.updatedAt=Date.now();autoSave()}
function jbSheetLoad(rec){jbSheet={id:rec.id,per:rec.per||6,title:rec.title||'Install',num:rec.num!==false,slots:(rec.slots||[]).map(jbSlotCard),sel:-1,_g:games[activeGameIdx]};var g=games[activeGameIdx];if(g)g.lastInstall=rec.id}
function jbSheetNew(title){jbSheet={id:null,per:jbSheet.per||6,title:jbInstallName(title),num:jbSheet.num!==false,slots:[],sel:-1,_g:games[activeGameIdx]}}
// Saving / Saved next to the install name, kept current while the builder is open.
var _jbsTick=null;
function jbSheetSaveTick(){var show=function(){var ov=document.getElementById('jbSheetOv'),el=ov&&ov.querySelector('#jbsSave');if(!ov||ov.style.display==='none'||!el){clearInterval(_jbsTick);_jbsTick=null;return}
  var st=jbSaveStatus(),has=jbInstalls().some(function(r){return r.id===jbSheet.id});
  el.className='jbs-save '+st;el.textContent=st==='off'?'Not saved in the demo':st==='saving'?'Saving\u2026':has?'Saved':'Add a play to save'};
  show();if(!_jbsTick)_jbsTick=setInterval(show,250)}
function jbSheetChanged(){jbSheet.resumed=false;jbSheetStore();jbSaveNow();jbRenderSheet()}
function jbOpenInstallSheet(){
  var g0=games[activeGameIdx];
  if(jbSheet._g!==g0){ // first open, or a different file: pick up that file's last install, else a blank one
    var L0=jbInstalls(),last=L0.filter(function(r){return r.id===g0.lastInstall})[0]||L0[L0.length-1];
    if(jbSheet._handoff){jbSheet._g=g0;jbSheet._handoff=false}else if(last)jbSheetLoad(last);else jbSheetNew()}
  jbSheet.resumed=jbSheet.slots.some(Boolean);
  var ov=document.getElementById('jbSheetOv');
  if(!ov){ov=document.createElement('div');ov.id='jbSheetOv';ov.className='jbs-ov';document.body.appendChild(ov)}
  jbRenderSheet();ov.style.display='flex';
  if(typeof jbTrack==='function')jbTrack('install_sheet_opened',{});
}
function jbRenderSheet(){
  var ov=document.getElementById('jbSheetOv');if(!ov)return;
  if(games[activeGameIdx])games[activeGameIdx].cards=cards;
  var h='<div class="jbs-box" role="dialog" aria-label="Install sheet">';
  var IL=jbInstalls(),saved=IL.some(function(r){return r.id===jbSheet.id}),nFill=jbSheet.slots.filter(Boolean).length;
  h+='<div class="jbs-top"><div class="jbs-ttl">Install sheet</div>';
  h+='<div class="jbs-ctl jbs-pick"><label class="jbs-lbl" for="jbsPick">Install</label><select id="jbsPick" class="jbs-in" aria-label="Saved installs in this file">'+
    (saved?'':'<option value="" selected>'+esc(jbSheet.title||'Install')+' (new, not saved yet)</option>')+
    IL.map(function(r){var n=(r.slots||[]).filter(Boolean).length;return '<option value="'+esc(r.id)+'"'+(r.id===jbSheet.id?' selected':'')+'>'+esc(r.title||'Install')+' ('+n+' play'+(n===1?'':'s')+')</option>'}).join('')+'</select>'+
    '<span class="jbs-save" id="jbsSave" role="status" aria-live="polite"></span><button class="jbs-chip" id="jbsNew">+ New install</button><button class="jbs-chip" id="jbsDup"'+(nFill?'':' disabled')+'>Duplicate</button><button class="jbs-chip" id="jbsDel"'+(saved?'':' disabled')+'>Delete</button></div>';
  if(jbSheet.resumed)h+='<div class="jbs-resume" role="status">You are back on <b>'+esc(jbSheet.title||'Install')+'</b> with '+nFill+' play'+(nFill===1?'':'s')+'. For a different day, start a <button class="jbs-link" id="jbsNew2">new install</button>.</div>';
  h+='<div class="jbs-ctl"><span class="jbs-lbl">Boxes</span>';
  [2,4,6,8,10,12].forEach(function(n){h+='<button class="jbs-chip'+(jbSheet.per===n?' on':'')+'" data-jbs-per="'+n+'">'+n+'</button>'});
  h+='<label class="jbs-lbl" for="jbsTitle">Title</label><input id="jbsTitle" class="jbs-in" maxlength="40" value="'+esc(jbSheet.title)+'"/>';
  h+='<button class="jbs-chip'+(jbSheet.num?' on':'')+'" id="jbsNum" aria-pressed="'+(jbSheet.num?'true':'false')+'"># Numbers</button>';
  h+='<button class="jbs-chip" id="jbsClear">Clear</button>';
  h+='<button class="jbs-print" id="jbsPrint">Print / PDF</button><button class="jbs-x" id="jbsClose" aria-label="Close">&#x2715;</button></div>';
  h+='<div class="jbs-brand"><span class="jbs-lbl">Branding</span>'+jbBrandPickerHTML('install')+'</div></div>';
  h+='<div class="jbs-body"><div class="jbs-lib"><div class="jbs-libh">Your plays</div><div class="jbs-hint">'+(jbSheet.sel>=0?'Pick a play for box '+(jbSheet.sel+1):'Tap a play to add it. Tap a box first to fill that box.')+'</div>';
  for(var gi=0;gi<games.length;gi++){
    var gc=games[gi].cards||[];if(!gc.length)continue;
    h+='<div class="jbs-grp"><div class="jbs-grph"><span>'+esc(games[gi].name||('Week '+(gi+1)))+'</span><button class="jbs-all" data-jbs-all="'+gi+'">Add all</button></div>';
    for(var ci=0;ci<gc.length;ci++){
      var used=jbSheet.slots.indexOf(gc[ci])>=0;
      h+='<button class="jbs-play'+(used?' used':'')+'" data-jbs-add="'+gi+'_'+ci+'"><span class="jbs-pn">'+esc(jbCardName(gc[ci]))+'</span>'+(used?'<span class="jbs-on">on sheet</span>':'')+'</button>';
    }
    h+='</div>';
  }
  h+='</div><div class="jbs-pages">';
  var cap=jbCap(),rc=JB_SHEET_LAYOUT[cap],lst=-1;
  for(var li=0;li<jbSheet.slots.length;li++)if(jbSheet.slots[li])lst=li;
  var PB=jbPageBoxes(jbTotalBoxes(Math.max(lst+2,jbSheet.sel+1))),pages=PB.length;
  for(var p=0;p<pages;p++){
    h+='<div class="jbs-page"><div class="jbs-ph"><img class="jbs-logo" alt="" hidden><div class="jbs-pt">'+esc(jbSheet.title||'Install')+'</div><img class="jbs-logo" alt="" hidden></div>';
    h+='<div class="jbs-grid" style="grid-template-columns:repeat('+rc[0]+',1fr);grid-template-rows:repeat('+rc[1]+',1fr)">';
    for(var k=0;k<cap;k++){
      if(k>=PB[p].length){h+='<div class="jbs-cell jbs-none" aria-hidden="true"></div>';continue}
      var idx=PB[p][k],c=jbSheet.slots[idx];
      h+='<div class="jbs-cell'+(jbSheet.sel===idx?' sel':'')+(c?'':' empty')+'" data-jbs-slot="'+idx+'" tabindex="0">';
      h+='<div class="jbs-ch">'+(jbSheet.num?'<b>'+(idx+1)+'</b>':'')+'<span>'+(c?esc(jbCardName(c)):'&nbsp;')+'</span>'+(c?'<button class="jbs-rm" data-jbs-rm="'+idx+'" aria-label="Remove">&#x2715;</button>':'')+'</div>';
      h+='<div class="jbs-img">'+(c?'<img src="'+jbCardThumb(c)+'" alt="">':'<span>'+(jbSheet.sel===idx?'Pick a play':'Empty')+'</span>')+'</div></div>';
    }
    h+='</div><div class="jbs-pf"><span class="jbs-tn"></span><span>Page '+(p+1)+' of '+pages+'</span></div></div>';
  }
  h+='</div></div></div>';
  ov.innerHTML=h;
  var q=function(sel){return ov.querySelectorAll(sel)};
  q('[data-jbs-per]').forEach(function(b){b.onclick=function(){jbSheet.per=parseInt(b.getAttribute('data-jbs-per'));jbSheet.sel=-1;jbSheetChanged()}});
  q('[data-jbs-add]').forEach(function(b){b.onclick=function(){var p=b.getAttribute('data-jbs-add').split('_');var c=games[+p[0]].cards[+p[1]];if(c){jbSheetAdd(c);jbSheetChanged()}}});
  q('[data-jbs-all]').forEach(function(b){b.onclick=function(){var gc=games[+b.getAttribute('data-jbs-all')].cards||[];jbSheet.sel=-1;gc.forEach(function(c){if(jbSheet.slots.indexOf(c)<0)jbSheetAdd(c)});jbSheetChanged()}});
  q('[data-jbs-slot]').forEach(function(el){el.onclick=function(e){if(e.target.closest('[data-jbs-rm]'))return;var i=+el.getAttribute('data-jbs-slot');jbSheet.sel=(jbSheet.sel===i)?-1:i;jbRenderSheet()}});
  q('[data-jbs-rm]').forEach(function(b){b.onclick=function(e){e.stopPropagation();var i=+b.getAttribute('data-jbs-rm');jbSheet.slots[i]=null;jbSheetChanged()}});
  var ti=ov.querySelector('#jbsTitle');if(ti)ti.oninput=function(){jbSheet.title=ti.value;jbSheetStore();var po=ov.querySelector('#jbsPick option:checked');if(po)po.textContent=po.textContent.replace(/^.*( \([^()]*\))$/,(ti.value||'Install')+'$1');ov.querySelectorAll('.jbs-pt').forEach(function(t){t.textContent=ti.value||'Install'})};
  ov.querySelector('#jbsNum').onclick=function(){jbSheet.num=!jbSheet.num;jbSheetChanged()};
  ov.querySelector('#jbsClear').onclick=function(){jbSheet.slots=[];jbSheet.sel=-1;jbSheetChanged()};
  var mkNew=function(){jbSheetNew();jbSheet.resumed=false;jbRenderSheet();var t2=ov.querySelector('#jbsTitle');if(t2){t2.focus();t2.select()}};
  ov.querySelector('#jbsNew').onclick=mkNew;var n2=ov.querySelector('#jbsNew2');if(n2)n2.onclick=mkNew;
  ov.querySelector('#jbsPick').onchange=function(){var r=jbInstalls().filter(function(x){return x.id===ov.querySelector('#jbsPick').value})[0];if(r){jbSheetLoad(r);jbSheet.resumed=false;autoSave();jbRenderSheet()}};
  ov.querySelector('#jbsDup').onclick=function(){var sl=jbSheet.slots.slice(),per=jbSheet.per,num=jbSheet.num;jbSheetNew((jbSheet.title||'Install')+' copy');jbSheet.slots=sl;jbSheet.per=per;jbSheet.num=num;jbSheetChanged()};
  ov.querySelector('#jbsDel').onclick=function(){if(!confirm('Delete the install "'+(jbSheet.title||'Install')+'"? The plays themselves stay in your files.'))return;
    var L=jbInstalls(),g=games[activeGameIdx];for(var i=L.length-1;i>=0;i--)if(L[i].id===jbSheet.id)L.splice(i,1);
    if(L.length)jbSheetLoad(L[L.length-1]);else{g.lastInstall=null;jbSheetNew()}g.updatedAt=Date.now();autoSave();jbSheet.resumed=false;jbRenderSheet()};
  ov.querySelector('#jbsClose').onclick=function(){jbSheetStore();jbSaveNow();ov.style.display='none'};
  jbSheetSaveTick();
  ov.querySelector('#jbsPrint').onclick=function(){jbPrintSheet()};
  ov.onclick=function(e){if(e.target===ov)ov.style.display='none'};
  jbBindBrandPicker(ov,'install',function(){jbSheetApplyBrand(ov)});
  jbSheetApplyBrand(ov);
}
// Text color that reads on a brand color: white on dark colors, near-black on light ones.
function jbOnColor(c){var k=jbPxColor(c);if(!k)return '#fff';var n=parseInt(k.hex,16),r=n>>16,g=(n>>8)&255,b=n&255;return (r*299+g*587+b*114)/1000>165?'#161614':'#fff'}
// Juice Box brand: a near-black bar with purple only as the accent (the line under it and the play numbers).
// A team or custom brand keeps its own color for the bar.
function jbInstallColors(b){return b&&b.on&&b.color?{bar:b.color,accent:b.color}:{bar:'#161614',accent:'#8b5cf6'}}
// Paint the chosen brand onto the sheet preview without rebuilding it (so the color picker keeps working).
async function jbSheetApplyBrand(ov){
  var b=await jbBrandFor('install'),bc=jbInstallColors(b),col=bc.bar,logo=b.src||'';
  ov.querySelectorAll('.jbs-page').forEach(function(pg){pg.style.setProperty('--tc',col);pg.style.setProperty('--tci',jbOnColor(col));pg.style.setProperty('--ta',bc.accent)});
  ov.querySelectorAll('.jbs-logo').forEach(function(im){if(logo){im.src=logo;im.hidden=false}else{im.removeAttribute('src');im.hidden=true}});
  ov.querySelectorAll('.jbs-tn').forEach(function(t){t.textContent=b.name||''});
}
async function jbPrintSheet(){
  var filled=jbSheet.slots.filter(Boolean);
  if(!filled.length){alert('Add at least one play to the sheet first.');return}
  var win=window.open('','_blank','width=900,height=1000');
  if(!win){alert('Please allow popups to print the sheet.');return}
  win.document.write('<p style="font-family:Arial;padding:20px">Building your sheet&hellip;</p>');
  var br=await jbBrandFor('install'),bc=jbInstallColors(br),col=bc.bar,acc=bc.accent,logo=br.src||'',tname=br.name||'';
  if(logo&&!/^(data:|https?:)/.test(logo))logo=new URL(logo,location.href).href;
  // Put the logo into the page itself, so the print window never waits on (or misses) a download.
  if(logo&&!/^data:/.test(logo)){try{logo=await new Promise(function(ok){var im=new Image();im.crossOrigin='anonymous';im.onload=function(){try{var cv=document.createElement('canvas');cv.width=im.naturalWidth;cv.height=im.naturalHeight;cv.getContext('2d').drawImage(im,0,0);ok(cv.toDataURL('image/png'))}catch(e){ok(logo)}};im.onerror=function(){ok(logo)};im.src=logo})}catch(e){}}
  var cap=jbCap(),rc=JB_SHEET_LAYOUT[cap],last=0;
  for(var i=0;i<jbSheet.slots.length;i++)if(jbSheet.slots[i])last=i;
  var PB=jbPageBoxes(jbTotalBoxes(last+1)),pages=PB.length,imgs={};
  for(var j=0;j<=last;j++){var c=jbSheet.slots[j];if(c){var cv=await svgToCanvas(buildFullSVG(c),FW*2,FH*2);imgs[j]=cv?cv.toDataURL('image/png'):''}}
  var d=new Date(),ds=(d.getMonth()+1)+'/'+d.getDate()+'/'+d.getFullYear();
  var hh='<!DOCTYPE html><html><head><title>'+esc(jbSheet.title||'Install sheet')+'</title><style>@page{size:letter portrait;margin:0.35in}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#161614}';
  // Fixed inch sizes (not flex guesses) so each page prints on exactly one sheet.
  var GAP=0.08,HDR=0.62,FTR=0.22,CH=0.24,PG=10.2,gridH=PG-HDR-FTR-0.06,rowH=(gridH-GAP*(rc[1]-1))/rc[1],imH=rowH-CH-0.04;
  hh+='.pg{height:'+PG+'in;overflow:hidden;display:flex;flex-direction:column;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}';
  // Solid team-color bar across the top (same as the play sheet), so a white or light logo shows up.
  hh+='*{-webkit-print-color-adjust:exact;print-color-adjust:exact}';
  hh+='.ph{height:'+HDR+'in;flex:none;display:flex;align-items:center;gap:10px;margin-bottom:0;background:'+col+';color:'+jbOnColor(col)+';padding:0 0.14in;border-bottom:4px solid '+acc+';box-sizing:border-box}.ph img{width:0.46in;height:0.46in;object-fit:contain}.ph span{width:0.46in}';
  hh+='.pt{flex:1;text-align:center;font-size:20px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:6px 0}';
  var fs=rc[0]>2||rc[1]>4?9.5:11;
  hh+='.gr{height:'+gridH.toFixed(3)+'in;flex:none;display:grid;grid-template-columns:repeat('+rc[0]+',minmax(0,1fr));grid-template-rows:repeat('+rc[1]+','+rowH.toFixed(3)+'in);gap:'+GAP+'in;margin-top:0.06in}';
  hh+='.ce{border:1.5px solid #161614;display:flex;flex-direction:column;overflow:hidden;height:'+rowH.toFixed(3)+'in}.chd{height:'+CH+'in;flex:none;display:flex;align-items:center;gap:6px;font-size:'+fs+'px;font-weight:700;padding:0 6px;border-bottom:1.5px solid #161614;background:#f2f1ed;white-space:nowrap;overflow:hidden}';
  hh+='.chd span{overflow:hidden;text-overflow:ellipsis}.chd b{background:'+acc+';color:'+jbOnColor(acc)+';min-width:18px;text-align:center;border-radius:3px;padding:0 4px}.im{height:'+imH.toFixed(3)+'in;flex:none;display:flex;align-items:center;justify-content:center;padding:2px;overflow:hidden}.im img{max-width:100%;max-height:'+(imH-0.04).toFixed(3)+'in;object-fit:contain}';
  hh+='.pf{height:'+FTR+'in;flex:none;display:flex;align-items:flex-end;justify-content:space-between;font-size:9px;color:#555}</style></head><body>';
  for(var p=0;p<pages;p++){
    hh+='<div class="pg"><div class="ph">'+(logo?'<img src="'+esc(logo)+'">':'<span></span>')+'<div class="pt">'+esc(jbSheet.title||'Install')+'</div>'+(logo?'<img src="'+esc(logo)+'">':'<span></span>')+'</div><div class="gr">';
    for(var k=0;k<cap;k++){
      if(k>=PB[p].length){hh+='<div></div>';continue}
      var idx=PB[p][k],cc=jbSheet.slots[idx];
      hh+='<div class="ce"><div class="chd">'+(jbSheet.num?'<b>'+(idx+1)+'</b>':'')+'<span>'+(cc?esc(jbCardName(cc)):'&nbsp;')+'</span></div><div class="im">'+(cc&&imgs[idx]?'<img src="'+imgs[idx]+'">':'')+'</div></div>';
    }
    hh+='</div><div class="pf"><span>'+esc(tname)+'</span><span>'+ds+' &middot; Page '+(p+1)+' of '+pages+'</span></div></div>';
  }
  hh+='<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>';
  win.document.open();win.document.write(hh);win.document.close();
  if(typeof jbTrack==='function')jbTrack('install_sheet_printed',{per:jbSheet.per,plays:filled.length});
}

// ===== AUTO-UPDATE ACTIVE SHARE =====
// When playbooks/glossary/reports change, update the existing share link if one exists
async function updateActiveShareMeta(){
  if(!supabase||!currentUser)return;
  var game=games[activeGameIdx];
  if(!game||!game.shareId)return;
  // Build fresh playbook/glossary/report meta
  var playbookMeta=[];
  for(var i=0;i<userPlaybooks.length;i++){
    playbookMeta.push({name:userPlaybooks[i].name,path:userPlaybooks[i].path,thumb:userPlaybooks[i].thumb||''});
  }
  var glossaryMeta=glossaryPdf?{name:glossaryPdf.name,path:glossaryPdf.path,thumb:glossaryPdf.thumb||''}:null;
  var reportsMeta=[];
  var srList=getScoutReports();
  for(var i=0;i<srList.length;i++){
    reportsMeta.push({name:srList[i].name,path:srList[i].path,thumb:srList[i].thumb||''});
  }
  // Fetch existing share data, patch the meta fields, and update
  var existing=await supabase.from('shares').select('data').eq('id',game.shareId).single();
  if(existing.error||!existing.data)return;
  var d=existing.data.data;
  d.playbooks=playbookMeta;
  d.glossary=glossaryMeta;
  d.reports=reportsMeta;
  await supabase.from('shares').update({data:d,game_name:gameTitle}).eq('id',game.shareId);
}

// ===== SHARE TO PLAYERS =====
function shareToPlayers(){
  // The modal always opens: the Teaching Card is purely local (canvas + native share sheet) and
  // needs no account. Only creating a cloud share LINK requires sign-in — checked on that action.
  var canLink=!!(supabase&&currentUser);
  // Show share modal
  var existing=document.getElementById('shareModal');
  if(existing)existing.remove();
  var cardCount=0;
  for(var ci=0;ci<cards.length;ci++){if(!activeTagFilter||cards[ci].tags&&cards[ci].tags.indexOf(activeTagFilter)>=0)cardCount++}
  var m=document.createElement('div');m.id='shareModal';
  m.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;display:flex;align-items:center;justify-content:center';
  var mh='<div style="background:#F7F7F5;border-radius:4px;padding:24px;width:460px;max-width:90vw;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  mh+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Share to Players</span><button id="shareModalClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  mh+='<div class="share-explain"><b>View-only link.</b> Anyone with the link can see what you pick below. They can&rsquo;t change anything, and you can update the same link later. To give another coach their own login, add them under <b>Account &rarr; Your staff</b>. Each coach keeps their own cards and playbook; share links are how staff and players see yours.</div>';
  mh+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:11px;color:rgba(58,58,56,.6);margin-bottom:16px">From <strong>'+esc(gameTitle)+'</strong>'+(activeTagFilter?' (filtered: '+esc(activeTagFilter)+')':'')+'</div>';
  // Teaching Card — single-play graphic (diagram + film frame) via the native share sheet
  mh+='<button id="shareTeachingCard" style="display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:12px 14px;background:#fff;border:1px solid rgba(139,92,246,.3);border-radius:3px;margin-bottom:16px;cursor:pointer;text-align:left;touch-action:manipulation">'+
     '<span style="font-size:16px">&#127916;</span><span><span style="font-family:\'JetBrains Mono\',monospace;font-size:11px;font-weight:700;color:#8b5cf6;display:block">TEACHING CARD</span>'+
     '<span style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.5)">This play + a film frame &rarr; one shareable graphic</span></span></button>';
  // Section toggles
  var srForShare=getScoutReports();
  var pdForShare=appMode==='playdesign'?cards:(games[activeGameIdx].playDesigns||[]);
  var toggleStyle='display:flex;align-items:center;gap:10px;padding:10px 14px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:3px;margin-bottom:6px;cursor:pointer;transition:.15s';
  var labelStyle='font-family:"JetBrains Mono",monospace;font-size:11px;color:#3A3A38;font-weight:500;flex:1';
  var metaStyle='font-family:"JetBrains Mono",monospace;font-size:9px;color:rgba(58,58,56,.4)';
  mh+='<div style="margin-bottom:16px">';
  mh+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:rgba(58,58,56,.45);margin-bottom:8px;font-weight:500">Include in Share</div>';
  // Scout Cards toggle
  mh+='<label style="'+toggleStyle+'"><input type="checkbox" id="shareToggleCards" checked style="accent-color:#8b5cf6;width:16px;height:16px"/><div><div style="'+labelStyle+'">Scout Cards</div><div style="'+metaStyle+'">'+cardCount+' card'+(cardCount!==1?'s':'')+'</div></div></label>';
  // Scouting Reports toggle
  if(srForShare.length>0){
    mh+='<label style="'+toggleStyle+'"><input type="checkbox" id="shareToggleReports" checked style="accent-color:#8b5cf6;width:16px;height:16px"/><div><div style="'+labelStyle+'">Scouting Reports</div><div style="'+metaStyle+'">'+srForShare.length+' PDF'+(srForShare.length!==1?'s':'')+'</div></div></label>';
  }
  // Play Designs toggle
  if(pdForShare.length>0){
    mh+='<label style="'+toggleStyle+'"><input type="checkbox" id="shareTogglePD" checked style="accent-color:#8b5cf6;width:16px;height:16px"/><div><div style="'+labelStyle+'">Play Designs</div><div style="'+metaStyle+'">'+pdForShare.length+' play'+(pdForShare.length!==1?'s':'')+'</div></div></label>';
  }
  // Playbook toggle
  if(userPlaybooks.length>0){
    mh+='<label style="'+toggleStyle+'"><input type="checkbox" id="shareTogglePB" checked style="accent-color:#8b5cf6;width:16px;height:16px"/><div><div style="'+labelStyle+'">Playbook</div><div style="'+metaStyle+'">'+userPlaybooks.length+' PDF'+(userPlaybooks.length!==1?'s':'')+'</div></div></label>';
  }
  // Glossary toggle
  if(glossaryPdf){
    mh+='<label style="'+toggleStyle+'"><input type="checkbox" id="shareToggleGlossary" checked style="accent-color:#8b5cf6;width:16px;height:16px"/><div><div style="'+labelStyle+'">Defensive Glossary</div><div style="'+metaStyle+'">'+esc(glossaryPdf.name)+'</div></div></label>';
  }
  mh+='</div>';
  // Status area
  mh+='<div id="shareStatus" style="font-family:\'JetBrains Mono\',monospace;font-size:11px;color:rgba(58,58,56,.5);margin-bottom:12px;min-height:18px"></div>';
  var hasExistingShare=!!games[activeGameIdx].shareId;
  mh+='<button id="shareConfirmBtn" style="width:100%;padding:10px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:2px;font-family:\'JetBrains Mono\',monospace;font-size:11px;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase">'+(hasExistingShare?'Update Share Link':'Create Share Link')+'</button>';
  if(hasExistingShare){mh+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(58,58,56,.45);margin-top:6px;text-align:center">This will update your existing link &mdash; no need to send a new one</div>'}
  mh+='</div>';
  m.innerHTML=mh;
  document.body.appendChild(m);

  // Close modal
  document.getElementById('shareModalClose').addEventListener('click',function(){m.remove()});
  var tcBtn=document.getElementById('shareTeachingCard');
  if(tcBtn)tcBtn.addEventListener('click',function(){m.remove();openTeachingCard();});
  m.addEventListener('click',function(e){if(e.target===m)m.remove()});

  // Confirm share
  document.getElementById('shareConfirmBtn').addEventListener('click',async function(){
    if(!canLink){alert(demoMode?'Sign up to create share links! Your work will be saved to the cloud.':'Sign in first');return;}
    var btn=this;var status=document.getElementById('shareStatus');
    btn.disabled=true;btn.textContent='GENERATING...';
    status.textContent='Building card images...';
    // Read toggle states
    var inclCards=document.getElementById('shareToggleCards');inclCards=inclCards?inclCards.checked:true;
    var inclReports=document.getElementById('shareToggleReports');inclReports=inclReports?inclReports.checked:false;
    var inclPD=document.getElementById('shareTogglePD');inclPD=inclPD?inclPD.checked:false;
    var inclPB=document.getElementById('shareTogglePB');inclPB=inclPB?inclPB.checked:false;
    var inclGlossary=document.getElementById('shareToggleGlossary');inclGlossary=inclGlossary?inclGlossary.checked:false;
    try{
      if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
      else{games[activeGameIdx].cards=cards}
      games[activeGameIdx].name=gameTitle;
      // Build scout card images
      var shareCards=[];
      if(inclCards){
        var scoutCards=appMode==='playdesign'?games[activeGameIdx].cards:cards;
        for(var i=0;i<scoutCards.length;i++){
          var c=scoutCards[i];
          if(activeTagFilter&&(!c.tags||c.tags.indexOf(activeTagFilter)<0))continue;
          var svgStr=buildFullSVG(c,false);
          var canvas=await svgToCanvas(svgStr,FW*2,FH*2);
          var img=canvas?canvas.toDataURL('image/png'):'';
          shareCards.push({play:c.play||'Unnamed',dd:c.dd||'',tags:c.tags||[],hudlUrl:c.hudlUrl||'',img:img});
          status.textContent='Building scout cards... '+(i+1)+'/'+scoutCards.length;
        }
      }
      // Build play design images
      var sharePlayDesigns=[];
      if(inclPD){
        var pdCards=appMode==='playdesign'?cards:(games[activeGameIdx].playDesigns||[]);
        for(var pdi=0;pdi<pdCards.length;pdi++){
          var pc=pdCards[pdi];
          var pdSvg=buildFullSVG(pc,true);
          var pdCanvas=await svgToCanvas(pdSvg,FW*2,(FH+180)*2);
          var pdImg=pdCanvas?pdCanvas.toDataURL('image/png'):'';
          sharePlayDesigns.push({play:pc.play||'Unnamed',dd:pc.dd||'',img:pdImg,frontNotes:pc.frontNotes||'',coverageNotes:pc.coverageNotes||''});
          status.textContent='Building play designs... '+(pdi+1)+'/'+pdCards.length;
        }
      }
      if(shareCards.length===0&&sharePlayDesigns.length===0&&!inclReports&&!inclPB&&!inclGlossary){alert('Select at least one section to share');btn.disabled=false;btn.textContent='CREATE SHARE LINK';return}

      // Include persistent playbooks
      var playbookMeta=[];
      if(inclPB){
        for(var pbi=0;pbi<userPlaybooks.length;pbi++){
          playbookMeta.push({name:userPlaybooks[pbi].name,path:userPlaybooks[pbi].path,thumb:userPlaybooks[pbi].thumb||''});
        }
      }

      var glossaryMeta=(inclGlossary&&glossaryPdf)?{name:glossaryPdf.name,path:glossaryPdf.path,thumb:glossaryPdf.thumb||''}:null;
      var reportsMeta=[];
      if(inclReports){
        var srList=getScoutReports();
        for(var ri=0;ri<srList.length;ri++){
          reportsMeta.push({name:srList[ri].name,path:srList[ri].path,thumb:srList[ri].thumb||''});
        }
      }
      var payload={game:gameTitle,cards:shareCards,playDesigns:sharePlayDesigns,branding:{teamName:teamBranding.teamName,logoUrl:teamBranding.logoUrl,primaryColor:teamBranding.primaryColor},playbooks:playbookMeta,glossary:glossaryMeta,reports:reportsMeta};

      status.textContent='Saving to cloud...';
      var existingShareId=games[activeGameIdx].shareId||null;
      var res;
      if(existingShareId){
        // Update existing share — same link stays valid
        res=await supabase.from('shares').update({game_name:gameTitle,data:payload}).eq('id',existingShareId).select('id').single();
      }
      if(!existingShareId||res.error){
        // Create new share
        res=await supabase.from('shares').insert({user_id:currentUser.id,game_name:gameTitle,data:payload}).select('id').single();
      }
      if(res.error){
        if(res.error.message&&res.error.message.indexOf('does not exist')>=0){
          alert('Share table not set up. Check Supabase SQL setup.');
        }else{alert('Share failed: '+res.error.message)}
        btn.disabled=false;btn.textContent='CREATE SHARE LINK';return;
      }
      // Store share ID on the game so future shares update the same link
      games[activeGameIdx].shareId=res.data.id;
      autoSave();

      var shareUrl='https://juiceboxfootball.cc?share='+res.data.id;
      var isUpdate=!!existingShareId;
      m.remove();
      // Native share sheet (text / AirDrop / Mail) when available; else copy the link + show it.
      var shareTitle=(teamBranding&&teamBranding.teamName?teamBranding.teamName+' · ':'')+gameTitle;
      var shared=await shareLinkNative(shareUrl,shareTitle,'Scout cards: '+gameTitle);
      if(!shared){
        try{navigator.clipboard.writeText(shareUrl)}catch(e){}
        jbAsk({title:isUpdate?'Share link updated':'Share link ready',hint:isUpdate?'The same link still works. Anyone with it can view these cards.':'Copied. Anyone with this link can view these cards (view only). Send it to your players.',label:'Link',value:shareUrl,copy:true});
      }
    }catch(err){
      alert('Share error: '+err.message);
      btn.disabled=false;btn.textContent='CREATE SHARE LINK';
    }
  });
}

// ===== SHARE VIEWER (read-only) =====
function renderShareViewer(data){
  var game=data.game||'Game Prep';
  var shareCards=data.cards||[];
  var brand=data.branding||{};
  var pc=brand.primaryColor||'#8b5cf6';
  var tn=brand.teamName||'';
  var logo=brand.logoUrl||'';
  var playbooks=data.playbooks||[];
  var glossary=data.glossary||null;
  var reports=data.reports||[];
  var playDesigns=data.playDesigns||[];
  var hasCards=shareCards.length>0;
  var hasPb=playbooks.length>0;
  var hasGlossary=!!glossary;
  var hasReports=reports.length>0;
  var hasPD=playDesigns.length>0;
  var sectionCount=(hasCards?1:0)+(hasPb?1:0)+(hasGlossary?1:0)+(hasReports?1:0)+(hasPD?1:0);
  var hasTabs=sectionCount>1;
  var SB_URL='https://lstjgirrhyweokamvcid.supabase.co';
  document.title=(tn?tn+' · ':'')+game+' | Juice Box Football';
  // Ensure viewport meta exists for mobile
  if(!document.querySelector('meta[name="viewport"]')){
    var vp=document.createElement('meta');vp.name='viewport';vp.content='width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
    document.head.appendChild(vp);
  }
  // Load fonts via link tag (more reliable than @import in innerHTML)
  if(!document.querySelector('link[href*="Space+Grotesk"]')){
    var fl=document.createElement('link');fl.rel='stylesheet';fl.href='https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Oswald:wght@500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap';
    document.head.appendChild(fl);
  }
  document.body.innerHTML='';
  document.body.style.cssText='margin:0;font-family:"Space Grotesk",Arial,sans-serif;background:#EEEEEC;color:#3A3A38;-webkit-text-size-adjust:100%;overflow-x:hidden';

  var html='<style>';
  html+='*{box-sizing:border-box;margin:0;padding:0}html,body{overflow-x:hidden;width:100%}';
  // Topbar
  html+='.sv-topbar{background:'+pc+';padding:0 24px;display:flex;align-items:center;gap:14px;height:56px;overflow:hidden;width:100%}';
  html+='.sv-topbar .sv-logo{height:36px;width:36px;object-fit:contain;border-radius:2px}';
  html+='.sv-topbar .sv-brand{display:flex;flex-direction:column;gap:1px;min-width:0;overflow:hidden}';
  html+='.sv-topbar .sv-team{font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#F7F7F5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
  html+='.sv-topbar .sv-sub{font-family:"JetBrains Mono",monospace;font-size:9px;color:rgba(247,247,245,.5);letter-spacing:.1em;font-weight:400}';
  html+='.sv-topbar .sv-right{margin-left:auto;display:flex;align-items:center;gap:10px}';
  html+='.sv-topbar .sv-count{font-family:"JetBrains Mono",monospace;color:rgba(247,247,245,.5);font-size:10px;letter-spacing:.1em;white-space:nowrap;flex-shrink:0}';
  // Tabs
  html+='.sv-tabs{display:flex;justify-content:center;gap:0;margin-bottom:4px}';
  html+='.sv-tab{font-family:"JetBrains Mono",monospace;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;padding:10px 28px;cursor:pointer;border:1px solid rgba(58,58,56,.15);background:transparent;color:rgba(58,58,56,.45);transition:all .15s}';
  html+='.sv-tab:first-child{border-radius:2px 0 0 2px}';
  html+='.sv-tab:last-child{border-radius:0 2px 2px 0;border-left:none}';
  html+='.sv-tab.active{background:'+pc+';color:#F7F7F5;border-color:'+pc+'}';
  html+='.sv-section{display:none}.sv-section.active{display:block}';
  // Wrap
  html+='.sv-wrap{max-width:1200px;margin:0 auto;padding:20px 16px;font-family:"Space Grotesk",Arial,sans-serif;overflow-x:hidden}';
  // Header
  html+='.sv-hdr{text-align:center;padding:20px 0 24px}';
  html+='.sv-hdr h1{margin:0;font-family:"Space Grotesk",sans-serif;font-size:26px;font-weight:700;color:#8b5cf6;letter-spacing:.02em}';
  html+='.sv-hdr p{margin:6px 0 0;font-family:"JetBrains Mono",monospace;color:rgba(58,58,56,.45);font-size:11px;letter-spacing:.08em;word-wrap:break-word;overflow-wrap:break-word}';
  // Grid
  html+='.sv-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}';
  html+='@media(max-width:900px){.sv-grid{grid-template-columns:repeat(2,1fr)}}';
  html+='@media(max-width:520px){.sv-grid{grid-template-columns:1fr;gap:10px}}';
  // Cards
  html+='.sv-card{background:#F7F7F5;border-radius:2px;overflow:hidden;border:1px solid rgba(58,58,56,.12);cursor:pointer;transition:transform .15s,box-shadow .15s}';
  html+='.sv-card:hover{transform:translateY(-2px);box-shadow:0 4px 16px rgba(0,0,0,.08)}';
  html+='.sv-card img{width:100%;display:block;border-bottom:1px solid rgba(58,58,56,.1)}';
  html+='.sv-info{padding:10px 12px}';
  html+='.sv-play{font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:13px;color:#3A3A38;letter-spacing:.02em}';
  html+='.sv-dd{font-family:"JetBrains Mono",monospace;font-size:10px;color:rgba(58,58,56,.45);margin-top:2px;letter-spacing:.05em}';
  html+='.sv-tags{margin-top:5px}';
  html+='.sv-tag{display:inline-block;background:rgba(139,92,246,.06);color:'+pc+';font-family:"JetBrains Mono",monospace;font-size:9px;padding:2px 7px;border-radius:2px;margin-right:3px;font-weight:500;letter-spacing:.03em;border:1px solid rgba(139,92,246,.12)}';
  html+='.sv-film{display:block;margin-top:8px;background:'+pc+';color:#F7F7F5;text-align:center;padding:9px 0;border-radius:2px;text-decoration:none;font-family:"JetBrains Mono",monospace;font-weight:600;font-size:10px;letter-spacing:.05em;text-transform:uppercase;transition:opacity .15s}';
  html+='.sv-film:hover{opacity:.85}';
  // Playbook cards
  html+='.sv-pb-card{background:#F7F7F5;border-radius:2px;overflow:hidden;border:1px solid rgba(58,58,56,.12);cursor:pointer;transition:transform .15s,box-shadow .15s;text-decoration:none;color:inherit;display:block}';
  html+='.sv-pb-card:hover{transform:translateY(-2px);box-shadow:0 4px 16px rgba(0,0,0,.08)}';
  html+='.sv-pb-thumb{width:100%;aspect-ratio:4/5;background:rgba(58,58,56,.04);display:flex;align-items:center;justify-content:center;border-bottom:1px solid rgba(58,58,56,.1);overflow:hidden}';
  html+='.sv-pb-thumb img{width:100%;height:100%;object-fit:cover}';
  html+='.sv-pb-icon{font-size:48px;color:rgba(58,58,56,.15)}';
  html+='.sv-pb-info{padding:10px 12px}';
  html+='.sv-pb-name{font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:13px;color:#3A3A38;letter-spacing:.02em}';
  html+='.sv-pb-meta{font-family:"JetBrains Mono",monospace;font-size:9px;color:rgba(58,58,56,.4);margin-top:3px;letter-spacing:.05em;text-transform:uppercase}';
  html+='.sv-pb-open{display:block;margin-top:8px;background:'+pc+';color:#F7F7F5;text-align:center;padding:9px 0;border-radius:2px;font-family:"JetBrains Mono",monospace;font-weight:600;font-size:10px;letter-spacing:.05em;text-transform:uppercase;transition:opacity .15s}';
  html+='.sv-pb-open:hover{opacity:.85}';
  // Footer
  html+='.sv-foot{text-align:center;padding:28px 0;font-family:"JetBrains Mono",monospace;color:rgba(58,58,56,.3);font-size:9px;letter-spacing:.1em;text-transform:uppercase}';
  // Lightbox overlay
  html+='.sv-overlay{display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.8);z-index:1000;align-items:center;justify-content:center;flex-direction:column;padding:20px;backdrop-filter:blur(4px)}';
  html+='.sv-overlay.open{display:flex}';
  html+='.sv-overlay img{max-width:90%;max-height:60vh;border-radius:2px;box-shadow:0 8px 40px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.1)}';
  html+='.sv-lb-info{text-align:center;margin-top:20px;max-width:600px}';
  html+='.sv-lb-play{font-family:"Space Grotesk",sans-serif;font-size:20px;font-weight:700;color:#F7F7F5}';
  html+='.sv-lb-dd{font-family:"JetBrains Mono",monospace;font-size:12px;color:rgba(247,247,245,.5);margin-top:4px;letter-spacing:.05em}';
  html+='.sv-lb-tags{margin-top:8px}';
  html+='.sv-overlay .sv-tag{background:rgba(255,255,255,.1);color:#F7F7F5;border-color:rgba(255,255,255,.15);font-size:10px;padding:3px 10px}';
  html+='.sv-overlay .sv-film{display:inline-block;margin-top:14px;padding:12px 36px;font-size:12px;border-radius:2px}';
  html+='.sv-close{position:absolute;top:16px;right:24px;font-size:28px;color:#F7F7F5;cursor:pointer;opacity:.5;transition:opacity .15s;background:none;border:none;font-family:"JetBrains Mono",monospace}';
  html+='.sv-close:hover{opacity:1}';
  // Mobile-specific styles
  html+='@media(max-width:600px){';
  html+='.sv-topbar{padding:0 12px;height:48px;gap:10px}';
  html+='.sv-topbar .sv-logo{height:28px;width:28px}';
  html+='.sv-topbar .sv-team{font-size:11px;letter-spacing:.06em}';
  html+='.sv-topbar .sv-sub{font-size:8px}';
  html+='.sv-topbar .sv-count{font-size:9px}';
  html+='.sv-wrap{padding:12px 10px}';
  html+='.sv-hdr{padding:14px 0 16px}';
  html+='.sv-hdr h1{font-size:20px}';
  html+='.sv-hdr h1{font-size:18px}';
html+='.sv-hdr p{font-size:9px;padding:0 4px;line-height:1.4}';
  html+='.sv-tabs{margin-bottom:2px}';
  html+='.sv-tab{padding:8px 14px;font-size:9px;letter-spacing:.04em}';
  html+='.sv-play{font-size:12px}';
  html+='.sv-dd{font-size:9px}';
  html+='.sv-film{padding:8px 0;font-size:9px}';
  html+='.sv-info{padding:8px 10px}';
  html+='.sv-pb-info{padding:8px 10px}';
  html+='.sv-pb-name{font-size:12px}';
  html+='.sv-pb-open{padding:8px 0;font-size:9px}';
  html+='.sv-overlay{padding:12px}';
  html+='.sv-overlay img{max-width:96%;max-height:55vh}';
  html+='.sv-lb-play{font-size:16px}';
  html+='.sv-lb-dd{font-size:10px}';
  html+='.sv-overlay .sv-film{padding:10px 28px;font-size:10px}';
  html+='.sv-close{top:10px;right:14px;font-size:32px}';
  html+='.sv-foot{padding:20px 0;font-size:8px}';
  html+='}';
  html+='</style>';

  // Topbar
  html+='<div class="sv-topbar">';
  if(logo){html+='<img class="sv-logo" src="'+esc(logo)+'" onerror="this.style.display=\'none\'"/>';}
  html+='<div class="sv-brand">';
  html+='<span class="sv-team">'+(tn?esc(tn):'Juice Box Football')+'</span>';
  html+='<span class="sv-sub">Game Prep System</span>';
  html+='</div>';
  html+='<div class="sv-right">';
  var totalItems=shareCards.length+playDesigns.length;
  html+='<span class="sv-count">'+(totalItems?totalItems+' play'+(totalItems!==1?'s':''):'')+'</span>';
  html+='</div></div>';

  html+='<div class="sv-wrap">';
  html+='<div class="sv-hdr">';
  html+='<h1>'+esc(game)+'</h1>';
  html+='<p>Tap a card to enlarge · Click Watch Film for Hudl</p>';
  html+='</div>';

  // Tabs — determine first active tab
  var firstTab=hasReports?'reports':hasCards?'cards':hasPD?'playdesigns':hasPb?'playbook':hasGlossary?'glossary':'cards';
  if(hasTabs){
    html+='<div class="sv-tabs">';
    if(hasReports){html+='<button class="sv-tab'+(firstTab==='reports'?' active':'')+'" data-tab="reports">Scouting Report</button>';}
    if(hasCards){html+='<button class="sv-tab'+(firstTab==='cards'?' active':'')+'" data-tab="cards">Scout Cards</button>';}
    if(hasPD){html+='<button class="sv-tab'+(firstTab==='playdesigns'?' active':'')+'" data-tab="playdesigns">Play Designs</button>';}
    if(hasPb){html+='<button class="sv-tab'+(firstTab==='playbook'?' active':'')+'" data-tab="playbook">Playbook</button>';}
    if(hasGlossary){html+='<button class="sv-tab'+(firstTab==='glossary'?' active':'')+'" data-tab="glossary">Glossary</button>';}
    html+='</div>';
  }

  // === SCOUT CARDS SECTION ===
  // === SCOUTING REPORTS SECTION ===
  if(hasReports){
    html+='<div class="sv-section'+(firstTab==='reports'?' active':'')+'" id="svReportsSection">';
    html+='<div class="sv-grid">';
    for(var ri=0;ri<reports.length;ri++){
      var rpt=reports[ri];
      var rptUrl=SB_URL+'/storage/v1/object/public/playbooks/'+encodeURI(rpt.path);
      html+='<a class="sv-pb-card" href="'+esc(rptUrl)+'" target="_blank" rel="noopener">';
      html+='<div class="sv-pb-thumb">';
      if(rpt.thumb){html+='<img src="'+rpt.thumb+'"/>';}
      else{html+='<div class="sv-pb-icon">&#x1F4CB;</div>';}
      html+='</div>';
      html+='<div class="sv-pb-info">';
      html+='<div class="sv-pb-name">'+esc(rpt.name)+'</div>';
      html+='<div class="sv-pb-meta">Scouting Report</div>';
      html+='<div class="sv-pb-open">Open Report</div>';
      html+='</div></a>';
    }
    html+='</div>';
    html+='</div>';
  }

  // === SCOUT CARDS SECTION ===
  if(hasCards){
  html+='<div class="sv-section'+(firstTab==='cards'?' active':'')+'" id="svCardsSection">';
  html+='<div class="sv-grid">';
  for(var i=0;i<shareCards.length;i++){
    var sc=shareCards[i];
    html+='<div class="sv-card" data-idx="'+i+'">';
    if(sc.img){html+='<img src="'+sc.img+'"/>';}
    html+='<div class="sv-info">';
    html+='<div class="sv-play">'+(sc.play||'Unnamed')+'</div>';
    if(sc.dd){html+='<div class="sv-dd">'+esc(sc.dd)+'</div>';}
    if(sc.tags&&sc.tags.length){html+='<div class="sv-tags">';for(var ti=0;ti<sc.tags.length;ti++){html+='<span class="sv-tag">'+esc(sc.tags[ti])+'</span>';}html+='</div>';}
    if(sc.hudlUrl){
      html+='<a href="'+esc(sc.hudlUrl)+'" target="_blank" rel="noopener" class="sv-film" onclick="event.stopPropagation()">&#9654; Watch Film</a>';
    }
    html+='</div></div>';
  }
  html+='</div>';
  html+='</div>';
  } // end hasCards

  // === PLAY DESIGNS SECTION ===
  if(hasPD){
    html+='<div class="sv-section'+(firstTab==='playdesigns'?' active':'')+'" id="svPlayDesignsSection">';
    html+='<div class="sv-grid">';
    for(var pdi=0;pdi<playDesigns.length;pdi++){
      var pd=playDesigns[pdi];
      html+='<div class="sv-card" data-pdidx="'+pdi+'">';
      if(pd.img){html+='<img src="'+pd.img+'"/>';}
      html+='<div class="sv-info">';
      html+='<div class="sv-play">'+(pd.play||'Unnamed')+'</div>';
      if(pd.dd){html+='<div class="sv-dd">'+esc(pd.dd)+'</div>';}
      html+='</div></div>';
    }
    html+='</div>';
    html+='</div>';
  }

  // === PLAYBOOK SECTION ===
  if(hasPb){
    html+='<div class="sv-section'+(firstTab==='playbook'?' active':'')+'" id="svPlaybookSection">';
    html+='<div class="sv-grid">';
    for(var pi=0;pi<playbooks.length;pi++){
      var pb=playbooks[pi];
      var pdfUrl=SB_URL+'/storage/v1/object/public/playbooks/'+encodeURI(pb.path);
      html+='<a class="sv-pb-card" href="'+esc(pdfUrl)+'" target="_blank" rel="noopener">';
      html+='<div class="sv-pb-thumb">';
      if(pb.thumb){html+='<img src="'+pb.thumb+'"/>';}
      else{html+='<div class="sv-pb-icon">&#x1F4C4;</div>';}
      html+='</div>';
      html+='<div class="sv-pb-info">';
      html+='<div class="sv-pb-name">'+esc(pb.name)+'</div>';
      html+='<div class="sv-pb-meta">PDF Playbook</div>';
      html+='<div class="sv-pb-open">Open Playbook</div>';
      html+='</div></a>';
    }
    html+='</div>';
    html+='</div>';
  }

  // === GLOSSARY SECTION ===
  if(hasGlossary){
    var glossaryUrl=SB_URL+'/storage/v1/object/public/playbooks/'+encodeURI(glossary.path);
    html+='<div class="sv-section'+(firstTab==='glossary'?' active':'')+'" id="svGlossarySection">';
    html+='<div class="sv-grid">';
    html+='<a class="sv-pb-card" href="'+esc(glossaryUrl)+'" target="_blank" rel="noopener">';
    html+='<div class="sv-pb-thumb">';
    if(glossary.thumb){html+='<img src="'+glossary.thumb+'"/>';}
    else{html+='<div class="sv-pb-icon">&#x1F4D6;</div>';}
    html+='</div>';
    html+='<div class="sv-pb-info">';
    html+='<div class="sv-pb-name">'+esc(glossary.name)+'</div>';
    html+='<div class="sv-pb-meta">Defensive Terminology</div>';
    html+='<div class="sv-pb-open">Open Glossary</div>';
    html+='</div></a>';
    html+='</div>';
    html+='</div>';
  }

  html+='<div class="sv-foot">Juice Box Football</div>';
  html+='</div>';

  // Lightbox overlay
  html+='<div class="sv-overlay" id="svOverlay">';
  html+='<button class="sv-close" id="svClose">&times;</button>';
  html+='<img id="svLbImg" src=""/>';
  html+='<div class="sv-lb-info">';
  html+='<div class="sv-lb-play" id="svLbPlay"></div>';
  html+='<div class="sv-lb-dd" id="svLbDd"></div>';
  html+='<div class="sv-lb-tags" id="svLbTags"></div>';
  html+='<div id="svLbFilm"></div>';
  html+='</div></div>';

  document.body.innerHTML=html;

  // === TAB SWITCHING ===
  if(hasTabs){
    var tabs=document.querySelectorAll('.sv-tab');
    var cardsSection=document.getElementById('svCardsSection');
    var pbSection=document.getElementById('svPlaybookSection');
    var glossarySection=document.getElementById('svGlossarySection');
    var reportsSection=document.getElementById('svReportsSection');
    var pdSection=document.getElementById('svPlayDesignsSection');
    for(var tbi=0;tbi<tabs.length;tbi++){
      (function(tab){
        tab.addEventListener('click',function(){
          for(var j=0;j<tabs.length;j++)tabs[j].classList.remove('active');
          tab.classList.add('active');
          var which=tab.getAttribute('data-tab');
          if(cardsSection)cardsSection.classList.toggle('active',which==='cards');
          if(pbSection)pbSection.classList.toggle('active',which==='playbook');
          if(glossarySection)glossarySection.classList.toggle('active',which==='glossary');
          if(reportsSection)reportsSection.classList.toggle('active',which==='reports');
          if(pdSection)pdSection.classList.toggle('active',which==='playdesigns');
        });
      })(tabs[tbi]);
    }
  }

  // === LIGHTBOX ===
  var overlay=document.getElementById('svOverlay');
  var lbImg=document.getElementById('svLbImg');
  var lbPlay=document.getElementById('svLbPlay');
  var lbDd=document.getElementById('svLbDd');
  var lbTags=document.getElementById('svLbTags');
  var lbFilm=document.getElementById('svLbFilm');
  var svClose=document.getElementById('svClose');

  function openLightbox(idx){
    var sc=shareCards[idx];if(!sc)return;
    lbImg.src=sc.img||'';
    lbPlay.textContent=sc.play||'Unnamed';
    lbDd.textContent=sc.dd||'';
    var tagH='';
    if(sc.tags&&sc.tags.length){for(var t=0;t<sc.tags.length;t++){tagH+='<span class="sv-tag">'+sc.tags[t]+'</span>';}}
    lbTags.innerHTML=tagH;
    if(sc.hudlUrl){lbFilm.innerHTML='<a href="'+sc.hudlUrl+'" target="_blank" rel="noopener" class="sv-film" onclick="event.stopPropagation()">&#9654; Watch Film</a>';}
    else{lbFilm.innerHTML='';}
    overlay.classList.add('open');
  }
  function closeLightbox(){overlay.classList.remove('open');}

  var cardEls=document.querySelectorAll('.sv-card');
  for(var ci=0;ci<cardEls.length;ci++){
    (function(el){el.addEventListener('click',function(){
      var idx=el.getAttribute('data-idx');
      var pdIdx=el.getAttribute('data-pdidx');
      if(idx!==null){openLightbox(parseInt(idx))}
      else if(pdIdx!==null){
        var pd=playDesigns[parseInt(pdIdx)];if(!pd)return;
        lbImg.src=pd.img||'';lbPlay.textContent=pd.play||'Unnamed';lbDd.textContent=pd.dd||'';
        lbTags.innerHTML='';lbFilm.innerHTML='';overlay.classList.add('open');
      }
    })})(cardEls[ci]);
  }
  overlay.addEventListener('click',function(e){if(e.target===overlay)closeLightbox()});
  svClose.addEventListener('click',closeLightbox);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')closeLightbox()});
}

// ===== PRACTICE SCRIPT EXPORT =====
async function exportScript(){
  if(practiceScript.length===0){alert('No cards in script');return}
  var win=window.open('','_blank','width=900,height=700');
  if(!win){alert('Please allow popups for export');return}
  var html='<!DOCTYPE html><html><head><title>'+esc(gameTitle)+' - Practice Script</title>';
  html+='<style>@page{size:portrait;margin:0.4in}body{margin:0;font-family:Arial,sans-serif;background:#fff;padding:20px}';
  html+='h1{font-size:18px;margin-bottom:4px}h2{font-size:11px;color:#666;margin-bottom:16px}';
  html+='.period{font-size:14px;font-weight:bold;color:#8b5cf6;margin:16px 0 6px;padding:4px 0;border-bottom:2px solid #8b5cf6}';
  html+='.s-item{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #eee}';
  html+='.s-num{font-weight:bold;font-size:14px;color:#333;min-width:28px}';
  html+='.s-thumb{width:120px;height:auto;border:1px solid #ddd;border-radius:3px}';
  html+='.s-info{flex:1}.s-play{font-weight:bold;font-size:13px}.s-meta{font-size:10px;color:#888}';
  html+='</style></head><body>';
  html+='<h1>'+esc(gameTitle)+'</h1><h2>Practice Script</h2>';

  var curPeriod='';var num=1;
  for(var si=0;si<practiceScript.length;si++){
    var item=practiceScript[si];
    var sc=null;for(var sci=0;sci<cards.length;sci++){if(cards[sci].id===item.cardId){sc=cards[sci];break}}
    if(!sc)continue;
    if(item.period!==curPeriod){curPeriod=item.period;html+='<div class="period">'+esc(curPeriod)+'</div>'}
    var svgStr=buildFullSVG(sc);
    var canvas=await svgToCanvas(svgStr,FW,FH);
    var dataUrl=canvas?canvas.toDataURL('image/png'):'';
    var cfm=FORMATIONS[sc.fk];
    html+='<div class="s-item">';
    html+='<span class="s-num">'+num+'</span>';
    if(dataUrl)html+='<img class="s-thumb" src="'+dataUrl+'"/>';
    html+='<div class="s-info"><div class="s-play">'+esc(sc.play||'Unnamed')+'</div>';
    html+='<div class="s-meta">'+(cfm?cfm.name:'')+' | '+sc.hash+' | '+(sc.dd||'')+'</div></div>';
    html+='</div>';
    num++;
  }
  html+='</body></html>';
  win.document.write(html);win.document.close();
}

// ===== FILES (named card collections) + MULTI-SELECT =====
// Cards live in named FILES (the old "weeks" — same games[] data, reframed): name one per opponent,
// per play type, per situation — whatever sorts your library. Multi-select lets the coach pick a set
// of cards and print / share / copy / move them as a batch.
var filesSort=(function(){try{return localStorage.getItem('filesSort')||'recent'}catch(_){return 'recent'}})();
var cardSelectMode=false;
var cardSel=[]; // selected card indices within the current file

// In-app replacement for window.prompt(): a small dialog with a label, a text box and buttons.
// jbAsk({title,label,value,ok,hint,copy}) -> Promise<string|null>. copy:true shows a read-only link with Copy.
// "Send a message": saved to the support list and emailed to Frankie, who replies by email.
function jbSupportOpen(where){
  var old=document.getElementById('jbSup');if(old)old.remove();
  var signed=!!(currentUser&&currentUser.email&&!demoMode);
  var m=document.createElement('div');m.id='jbSup';m.className='jbask-bg';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','jbSupT');
  m.innerHTML='<form class="jbask jbsup"><h3 id="jbSupT">Send a message</h3><p>Questions, something broken, or a feature your staff needs. '+(signed?'The reply comes to <b>'+esc(currentUser.email)+'</b>.':'Add your email so the reply reaches you.')+'</p>'+
    (signed?'':'<label><span>Your email</span><input id="jbSupE" type="email" autocomplete="email" placeholder="coach@school.org"/></label>')+
    '<label><span>What do you need?</span><textarea id="jbSupM" rows="6" maxlength="4000" placeholder="What were you trying to do, and what happened?"></textarea></label>'+
    '<div class="jbsup-msg" id="jbSupMsg" role="alert"></div>'+
    '<div class="jbask-btns"><button type="button" class="jbask-cancel">Cancel</button><button type="submit" class="jbask-ok" id="jbSupGo">Send</button></div></form>';
  document.body.appendChild(m);
  var f=m.querySelector('form'),ta=m.querySelector('#jbSupM'),em=m.querySelector('#jbSupE'),msg=m.querySelector('#jbSupMsg'),go=m.querySelector('#jbSupGo');
  var shut=function(){m.remove();document.removeEventListener('keydown',kd,true)};
  var kd=function(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();shut()}};
  document.addEventListener('keydown',kd,true);
  m.addEventListener('keydown',function(e){e.stopPropagation()});
  m.querySelector('.jbask-cancel').addEventListener('click',shut);
  m.addEventListener('mousedown',function(e){if(e.target===m)shut()});
  setTimeout(function(){(em||ta).focus()},30);
  f.addEventListener('submit',async function(e){e.preventDefault();
    var text=ta.value.trim(),mail=em?em.value.trim():'';
    if(text.length<5){msg.textContent='Write a few words about what you need.';ta.focus();return}
    if(em&&!/^[^@ ]+@[^@ ]+[.][^@ ]{2,}$/.test(mail)){msg.textContent='Add an email address so the reply reaches you.';em.focus();return}
    if(!supabase){msg.innerHTML='This did not send. Email <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a> instead.';return}
    go.disabled=true;go.textContent='Sending';msg.textContent='';
    var fail=function(t){go.disabled=false;go.textContent='Send';msg.innerHTML=esc(t||'That did not send.')+' Your message is still here. Try again, or email <a href="mailto:hello@juiceboxfootball.cc">hello@juiceboxfootball.cc</a>.'};
    try{var r=await supabase.functions.invoke('support',{body:{message:text,email:mail,page:String(where||'').slice(0,40)}});
      if(r&&r.data&&r.data.saved){f.innerHTML='<h3>Got it</h3><p>Your message is in. You will get a reply by email'+(signed?' at <b>'+esc(currentUser.email)+'</b>':'')+', usually within a day.</p><div class="jbask-btns"><button type="button" class="jbask-ok" id="jbSupDone">Close</button></div>';
        f.querySelector('#jbSupDone').addEventListener('click',shut);f.querySelector('#jbSupDone').focus();try{jbTrack('support_sent',{from:String(where||'')})}catch(_){}return}
      var t='';try{if(r&&r.error&&r.error.context&&r.error.context.json){var j=await r.error.context.json();t=j&&j.error||''}}catch(_){}
      fail(t);
    }catch(_){fail('')}
  });
}
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-support]');if(!b)return;e.preventDefault();jbSupportOpen(b.getAttribute('data-support'))},true);
function jbAsk(o){
  return new Promise(function(done){
    var old=document.getElementById('jbAsk');if(old)old.remove();
    var m=document.createElement('div');m.id='jbAsk';m.className='jbask-bg';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','jbAskT');
    m.innerHTML='<form class="jbask"><h3 id="jbAskT">'+esc(o.title||'')+'</h3>'+(o.hint?'<p>'+esc(o.hint)+'</p>':'')+
      '<label><span>'+esc(o.label||'Name')+'</span><input id="jbAskI" type="text" autocomplete="off" '+(o.copy?'readonly ':'')+'value="'+esc(o.value||'')+'" placeholder="'+esc(o.placeholder||'')+'"/></label>'+
      '<div class="jbask-btns"><button type="button" class="jbask-cancel">'+(o.copy?'Close':'Cancel')+'</button><button type="submit" class="jbask-ok">'+esc(o.ok||(o.copy?'Copy link':'Save'))+'</button></div></form>';
    document.body.appendChild(m);
    var inp=m.querySelector('#jbAskI'),f=m.querySelector('form'),fin=function(v){m.remove();document.removeEventListener('keydown',kd,true);done(v)};
    var kd=function(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fin(null)}};
    document.addEventListener('keydown',kd,true);
    setTimeout(function(){inp.focus();inp.select()},30);
    inp.addEventListener('keydown',function(e){e.stopPropagation()});
    m.querySelector('.jbask-cancel').addEventListener('click',function(){fin(null)});
    m.addEventListener('mousedown',function(e){if(e.target===m)fin(null)});
    f.addEventListener('submit',function(e){e.preventDefault();
      if(o.copy){try{navigator.clipboard.writeText(inp.value)}catch(_){}inp.select();try{document.execCommand('copy')}catch(_){}
        var b=m.querySelector('.jbask-ok');b.textContent='Copied';setTimeout(function(){b.textContent=o.ok||'Copy link'},1500);return}
      var v=inp.value.trim();if(!v){inp.focus();return}fin(v)});
  });
}
function syncActiveFile(){
  if(appMode==='playdesign'){games[activeGameIdx].playDesigns=cards}
  else{games[activeGameIdx].cards=cards}
  games[activeGameIdx].name=gameTitle;
}
function exitSelectMode(){cardSelectMode=false;cardSel=[];}

function openFilesModal(){
  var ex=document.getElementById('filesModal');if(ex)ex.remove();
  var m=document.createElement('div');m.id='filesModal';
  m.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9000;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:6vh 0';
  var mono='font-family:\'JetBrains Mono\',monospace;';
  var mh='<div style="background:#F7F7F5;border-radius:4px;padding:20px;width:440px;max-width:92vw;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  mh+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:16px;color:#8b5cf6">Files</span>';
  mh+='<span><button id="fmSort" style="'+mono+'font-size:9px;font-weight:700;letter-spacing:.06em;background:#fff;border:1px solid rgba(58,58,56,.2);border-radius:3px;padding:5px 9px;cursor:pointer;margin-right:8px" title="Toggle sort">'+(filesSort==='az'?'A–Z':'RECENT')+'</button>';
  mh+='<button id="fmClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></span></div>';
  mh+='<div style="display:flex;gap:6px;margin-bottom:12px">';
  mh+='<input id="fmNew" type="text" placeholder="New file name (team, play type...)" style="flex:1;'+mono+'font-size:11px;padding:8px 10px;border:1px solid rgba(58,58,56,.2);border-radius:3px"/>';
  mh+='<button id="fmCreate" style="'+mono+'font-size:10px;font-weight:700;padding:8px 14px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:3px;cursor:pointer">CREATE</button></div>';
  // sorted view of games (original indices preserved)
  var rows=[];for(var gi=0;gi<games.length;gi++)rows.push({i:gi,g:games[gi]});
  if(filesSort==='az')rows.sort(function(a,b){return String(a.g.name).toLowerCase()<String(b.g.name).toLowerCase()?-1:1});
  else rows.sort(function(a,b){return (b.g.updatedAt||0)-(a.g.updatedAt||0)});
  for(var ri=0;ri<rows.length;ri++){
    var idx=rows[ri].i,g=rows[ri].g;
    var n=(g.cards||[]).length,act=idx===activeGameIdx;
    mh+='<div style="display:flex;gap:6px;align-items:stretch;margin-bottom:6px">';
    mh+='<button data-fopen="'+idx+'" style="flex:1;text-align:left;padding:10px 12px;background:'+(act?'#ede4ff':'#fff')+';border:1px solid '+(act?'rgba(139,92,246,.35)':'rgba(58,58,56,.12)')+';border-radius:3px;cursor:pointer">'+
      '<span style="'+mono+'font-size:11px;font-weight:700;color:'+(act?'#6d43d8':'#20201f')+';display:block">'+esc(g.name)+(act?' &middot; open':'')+'</span>'+
      '<span style="'+mono+'font-size:9px;color:rgba(58,58,56,.45)">'+n+' card'+(n!==1?'s':'')+'</span></button>';
    mh+='<button data-fren="'+idx+'" title="Rename" style="width:36px;background:#fff;border:1px solid rgba(58,58,56,.15);border-radius:3px;cursor:pointer;color:#3A3A38">&#9998;</button>';
    mh+='<button data-fdel="'+idx+'" title="Delete file" style="width:36px;background:#fff;border:1px solid rgba(58,58,56,.15);border-radius:3px;cursor:pointer;color:#b04a2a'+(games.length<=1?';opacity:.3;cursor:default':'')+'">&#x2715;</button>';
    mh+='</div>';
  }
  mh+='</div>';
  m.innerHTML=mh;
  document.body.appendChild(m);
  m.addEventListener('click',function(e){if(e.target===m)m.remove()});
  document.getElementById('fmClose').addEventListener('click',function(){m.remove()});
  document.getElementById('fmSort').addEventListener('click',function(){
    filesSort=filesSort==='az'?'recent':'az';
    try{localStorage.setItem('filesSort',filesSort)}catch(_){}
    m.remove();openFilesModal();
  });
  document.getElementById('fmCreate').addEventListener('click',function(){
    var nm=document.getElementById('fmNew').value.trim()||('File '+(games.length+1));
    syncActiveFile();exitSelectMode();
    addGame(nm);
    games[activeGameIdx].updatedAt=Date.now();
    m.remove();
  });
  m.querySelectorAll('[data-fopen]').forEach(function(b){
    b.addEventListener('click',function(){
      var idx=parseInt(this.getAttribute('data-fopen'));
      m.remove();
      if(idx===activeGameIdx)return;
      syncActiveFile();exitSelectMode();
      switchGame(idx);
    });
  });
  m.querySelectorAll('[data-fren]').forEach(function(b){
    b.addEventListener('click',function(){
      var idx=parseInt(this.getAttribute('data-fren'));
      jbAsk({title:'Rename file',label:'File name',value:games[idx].name,ok:'Rename'}).then(function(nv){
      if(nv&&nv.trim()){
        games[idx].name=nv.trim();
        if(idx===activeGameIdx)gameTitle=nv.trim();
        games[idx].updatedAt=Date.now();
        autoSave();
        m.remove();render();openFilesModal();
      }
      });
    });
  });
  m.querySelectorAll('[data-fdel]').forEach(function(b){
    b.addEventListener('click',function(){
      if(games.length<=1)return;
      var idx=parseInt(this.getAttribute('data-fdel'));
      var cnt=(games[idx].cards||[]).length;
      if(!confirm('Delete "'+games[idx].name+'" and its '+cnt+' card'+(cnt!==1?'s':'')+'?'))return;
      syncActiveFile();exitSelectMode();
      if(idx===activeGameIdx){deleteGame(idx);}
      else{
        games.splice(idx,1);
        if(idx<activeGameIdx)activeGameIdx--;
        autoSave();render();
      }
      m.remove();openFilesModal();
    });
  });
}

// Pick a target file (or create one) for copy/move. cb(targetIdx) fires after selection.
function openFilePickerModal(title,excludeIdx,cb){
  var ex=document.getElementById('filePickModal');if(ex)ex.remove();
  var m=document.createElement('div');m.id='filePickModal';
  m.style.cssText='position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5);z-index:9100;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:8vh 0';
  var mono='font-family:\'JetBrains Mono\',monospace;';
  var mh='<div style="background:#F7F7F5;border-radius:4px;padding:20px;width:400px;max-width:92vw;box-shadow:0 8px 32px rgba(0,0,0,.25)">';
  mh+='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span style="font-family:\'Space Grotesk\',sans-serif;font-weight:700;font-size:15px;color:#8b5cf6">'+esc(title)+'</span><button id="fpClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#666">&times;</button></div>';
  mh+='<div style="display:flex;gap:6px;margin-bottom:12px">';
  mh+='<input id="fpNew" type="text" placeholder="New file name..." style="flex:1;'+mono+'font-size:11px;padding:8px 10px;border:1px solid rgba(58,58,56,.2);border-radius:3px"/>';
  mh+='<button id="fpCreate" style="'+mono+'font-size:10px;font-weight:700;padding:8px 12px;background:#8b5cf6;color:#F7F7F5;border:none;border-radius:3px;cursor:pointer">NEW</button></div>';
  for(var gi=0;gi<games.length;gi++){
    if(gi===excludeIdx)continue;
    var n=(games[gi].cards||[]).length;
    mh+='<button data-fpick="'+gi+'" style="display:block;width:100%;text-align:left;padding:10px 12px;background:#fff;border:1px solid rgba(58,58,56,.12);border-radius:3px;margin-bottom:6px;cursor:pointer">'+
      '<span style="'+mono+'font-size:11px;font-weight:700;color:#20201f;display:block">'+esc(games[gi].name)+'</span>'+
      '<span style="'+mono+'font-size:9px;color:rgba(58,58,56,.45)">'+n+' card'+(n!==1?'s':'')+'</span></button>';
  }
  mh+='</div>';
  m.innerHTML=mh;
  document.body.appendChild(m);
  m.addEventListener('click',function(e){if(e.target===m)m.remove()});
  document.getElementById('fpClose').addEventListener('click',function(){m.remove()});
  document.getElementById('fpCreate').addEventListener('click',function(){
    var nm=document.getElementById('fpNew').value.trim();
    if(!nm){document.getElementById('fpNew').focus();return;}
    games.push(mkGame(nm));
    games[games.length-1].cards=[]; // start the new file empty — its cards come from the copy/move
    m.remove();cb(games.length-1);
  });
  m.querySelectorAll('[data-fpick]').forEach(function(b){
    b.addEventListener('click',function(){var idx=parseInt(this.getAttribute('data-fpick'));m.remove();cb(idx);});
  });
}

// ===== FILE BROWSER =====
// Clicking a file in the Library opens this pop-up: a drawn preview of every play in the file. Pick
// plays to open, or to copy / move to another file, without opening the file first.
// ===== Juice Box Library: starter plays a coach can copy into a file and make their own =====
// On for everyone. Opening the site with ?library=off hides it in that browser, ?library brings it
// back. Plays are built when a coach opens the library, from the
// same formations and preset routes the editor uses, so they are ordinary cards once added.
// Custom paths are written in yards: x toward the right of the formation as drawn, y downfield for
// the offense and toward the ball for a defender.
function jbLibraryOn(){try{var m=/[?&]library(?:=(\w+))?/.exec(location.search);if(m)localStorage.setItem('jbLibrary',m[1]==='off'?'0':'1');return localStorage.getItem('jbLibrary')!=='0'}catch(_){return true}}
var JB_LIB_CATS=[['Offense',['Run','Pass','RPO','Play Action','Screens']],['Defense',['Coverages','Pressures']]];
var JB_LIB=(function(){
  var L=[],U=0.75; // offense x is written in the editor's route units (0.75 yd), like the preset routes
  var seg=function(s){return s.map(function(q){return [q[0]*U,q[1]]})};
  var B=function(s){return {s:seg(s),e:'block'}},R=function(s){return {s:seg(s),e:'arrow'}},F=function(s){return {s:seg(s),e:'arrow',d:'dashed'}};
  var zr=function(d){return B([[1.5*d,0.4],[0.6*d,1.8]])},rch=function(d){return B([[2*d,0.3],[1.2*d,1.2]])},dn=function(d){return B([[2.2*d,0.5],[1.2*d,0.7]])};
  var pset=function(){return B([[0,-1.3]])}; // pass set: a short step back with a flat end
  var base=function(){return B([[0,1.4]])},stalk=function(){return B([[0,2.2]])},hinge=function(d){return B([[0.6*d,-0.9]])};
  var kick=function(d,n){return B([[0.8*d,-1.1],[n*d,0.1],[1.2*d,0.9]])},wrap=function(d,n){return B([[0.8*d,-1.1],[n*d,0],[0.6*d,2.6]])};
  var OLK=['LT','LG','C','RG','RT'];
  var ol=function(fn,more){var o={};OLK.forEach(function(k){o[k]=typeof fn==='string'?fn:fn(k)});for(var k in more)o[k]=more[k];return o};
  var add=function(cat,n,fk,o,notes,x){var p={id:cat.replace(/\W/g,'')+'-'+n.replace(/\W+/g,'-').toLowerCase(),cat:cat,n:n,fk:fk,o:o,notes:notes||''};for(var k in x)p[k]=x[k];L.push(p)};
  // ---------- Run ----------
  add('Run','Inside Zone','treyR',ol(function(){return zr(1)},{Y:zr(1),H:B([[1,1.5]]),X:stalk(),Z:stalk(),RB:R([[2.5,0.6],[1.5,1.2],[0.3,5]])}),'Everyone steps playside and takes the man in his zone. Back aims at the playside guard and makes one cut.');
  add('Run','Split Zone','treyR',ol(function(){return zr(1)},{Y:zr(1),H:B([[-5,-0.6],[-15,0],[-2,0.8]]),X:stalk(),Z:stalk(),RB:R([[2.5,0.6],[1.5,1.2],[0.3,5]])}),'Inside zone, with the wing coming back across to kick out the backside end.');
  add('Run','Outside Zone','treyR',ol(function(){return rch(1)},{Y:rch(1),H:B([[2.5,0.8],[2,1.5]]),X:stalk(),Z:stalk(),RB:R([[5,0.2],[4,0.8],[1,4.5]])}),'Everyone reaches playside. Back presses the edge, then bounces, bangs or bends.');
  add('Run','Power','treyR',{Y:dn(-1),RT:dn(-1),RG:dn(-1),C:dn(-1),LG:wrap(1,7),LT:hinge(1),H:B([[1.5,0.2],[1.5,1]]),X:stalk(),Z:stalk(),RB:R([[2,0.3],[3,0.8],[0.8,5]])},'Playside blocks down, the wing kicks out, the backside guard pulls and wraps for the linebacker.');
  add('Run','Counter','deuceR',{LT:dn(1),LG:dn(1),C:dn(1),RG:kick(-1,7.5),RT:wrap(-1,9),Y:hinge(-1),H:stalk(),X:stalk(),Z:stalk(),RB:R([[1,-0.2],[-3,0.4],[-4,1],[-0.8,5]])},'Guard kicks, tackle wraps. Back takes a counter step away, then follows the pullers.');
  add('Run','Duo','treyR',{LT:base(),LG:base(),C:B([[0.6,1],[0.4,1.8]]),RG:B([[-0.4,1],[-0.2,1.8]]),RT:B([[0.6,1],[0.4,1.8]]),Y:B([[-0.6,1],[-0.4,1.8]]),H:B([[1.2,1.2],[1,1.2]]),X:stalk(),Z:stalk(),RB:R([[1.5,0.5],[1,1.5],[0.2,4.5]])},'Two double teams straight ahead. Back reads the Mike and runs downhill.');
  add('Run','Trap','doubR',{LT:B([[-0.6,1.3]]),LG:B([[-0.3,1.2],[0.6,2]]),C:dn(1),RG:B([[-1,-0.9],[-3.2,0.2],[-1,0.7]]),RT:B([[-1,1],[-1,1.6]]),X:stalk(),H:stalk(),Y:stalk(),Z:stalk(),RB:R([[-2,0.3],[-1.6,1.2],[-0.3,5]])},'Let the defensive tackle come upfield, then trap him with the pulling guard. Back hits it tight off the trap.');
  add('Run','Jet Sweep','doubR',ol(function(){return rch(1)},{H:R([[12,-1.2],[9,-0.2],[5,1.2],[1.5,4]]),Y:B([[-1,1.2],[-1.5,1.5]]),Z:stalk(),X:stalk(),RB:B([[4,0.3],[5,1.2],[1.5,2]])}),'Slot comes in jet motion and takes it on the run. Line reaches, the back leads to the edge.');
  // ---------- Pass ----------
  var PP=function(more){return ol(function(){return pset()},more)};
  add('Pass','Mesh','doubR',PP({X:'drag',Y:'drag',H:'hitch',Z:'corner',RB:'swing'}),'Two shallow crossers rub at about 5 yards. Sit over the ball, corner behind it, swing as the outlet.');
  add('Pass','Smash','doubR',PP({X:'hitch',Z:'hitch',H:'corner',Y:'corner',RB:pset()}),'Hitch outside, corner from the slot. Throw the corner when the cornerback squats on the hitch.');
  add('Pass','Four Verticals','doubR',PP({X:'go',Z:'go',H:'seam',Y:'seam',RB:'arrow'}),'Four receivers stretch the deep coverage. Seams stay on the hashes; the back is the check-down.');
  add('Pass','Stick','3x1R',PP({Z:'go',H:'flat',Y:R([[0,5.5],[1.2,-0.8]]),X:'slant',RB:pset()}),'Number 3 sticks at 5 to 6 yards and turns out. Number 2 runs to the flat, number 1 clears.');
  add('Pass','Flood','3x1R',PP({Z:'go',H:'corner',Y:'flat',X:'dig',RB:pset()}),'Three levels to one side: go, corner and flat. Read high to low.');
  add('Pass','Y-Cross','doubR',PP({Y:'over',X:'post',Z:'comeback',H:'drag',RB:'swing'}),'Y crosses the field at 15 or more. Post takes the top off, the drag sits under the linebackers.');
  add('Pass','Slant-Flat','doubR',PP({X:'slant',H:'flat',Z:'slant',Y:'flat',RB:pset()}),'Quick game on both sides. Read the flat defender: he widens, throw the slant.');
  add('Pass','Curl-Flat','doubR',PP({X:R([[0,12],[1.2,-1.8]]),Z:R([[0,12],[-1.2,-1.8]]),H:'flat',Y:'flat',RB:pset()}),'Curl at 12 outside, flat from the slot. Read the flat defender.');
  add('Pass','Drive','3x1R',PP({Z:'drag',H:'dig',Y:'seam',X:'post',RB:'swing'}),'Shallow cross with a dig right behind it. The linebacker cannot cover both.');
  add('Pass','Dagger','3x1R',PP({H:'seam',Z:R([[0,14],[-9,0.5]]),Y:'drag',X:'go',RB:pset()}),'Seam from the slot clears the safety. Deep dig comes in behind it at 15.');
  // ---------- RPO ----------
  add('RPO','Inside Zone + Bubble','3x1R',ol(function(){return zr(1)},{RB:R([[2.5,0.6],[1.5,1.2],[0.3,5]]),H:'screen',Z:B([[-0.5,2]]),Y:B([[1.5,1.2]]),X:'hitch'}),'Count the box. With numbers outside, throw the bubble. Otherwise hand it off.');
  add('RPO','Inside Zone + Glance','doubR',ol(function(){return zr(-1)},{RB:R([[-2.5,0.6],[-1.5,1.2],[-0.3,5]]),Z:R([[0,3.5],[-3.5,6]]),Y:stalk(),X:stalk(),H:stalk()}),'Read the backside safety or linebacker. If he fits the run, throw the glance behind him.');
  add('RPO','Zone Read + Arrow','treyR',ol(function(){return zr(1)},{Y:zr(1),RB:R([[2.5,0.6],[1.5,1.2],[0.3,5]]),QB:F([[-1.5,0.2],[-3,1.2],[-1,3]]),H:'arrow',X:stalk(),Z:stalk()}),'Quarterback reads the backside end: give or keep. On a keep, the arrow is the pitch.');
  // ---------- Play Action ----------
  add('Play Action','Boot','deuceR',ol(function(){return zr(-1)},{RB:F([[-2.5,0.6],[-1.5,1.2],[-0.3,3]]),QB:R([[-1.5,-0.6],[2,-2],[6,-0.5],[4,1.2]]),Y:R([[-0.6,0.6],[3,0.8],[4,1.2]]),H:'over',X:'post',Z:'comeback'}),'Zone fake one way, quarterback boots the other. Flat, crosser and comeback are all on his side.');
  add('Play Action','Yankee','treyR',ol(function(){return zr(1)},{Y:pset(),H:pset(),RB:F([[2.5,0.6],[1.5,1.2],[0.3,3]]),X:'post',Z:R([[0,12],[-14,3]])}),'Max protection, two-man shot. Post over the top, deep crosser underneath it.');
  add('Play Action','Pop Pass','treyR',{Y:'seam',RT:dn(-1),RG:dn(-1),C:dn(-1),LG:wrap(1,7),LT:hinge(1),H:B([[1.5,0.2],[1.5,1]]),RB:F([[2,0.3],[3,0.8],[0.8,3]]),X:'slant',Z:'go'},'Looks like power. Tight end slips up the seam behind the linebackers.');
  // ---------- Screens ----------
  add('Screens','Running Back Screen','doubR',{LT:pset(),RT:pset(),LG:B([[0,-1.2],[5,0.6],[3,2.5]]),C:B([[0,-1.2],[5,0.6],[3,2.5]]),RG:B([[0,-1.2],[5,0.6],[3,2.5]]),RB:R([[0.5,-0.5],[3,0.4],[4,0.6]]),QB:F([[0,-2.5]]),X:'go',H:'go',Y:stalk(),Z:stalk()},'Line sets for a two count, then three release. Back slips out behind them.');
  add('Screens','Bubble Screen','3x1R',ol(function(){return B([[0,0.8]])},{H:'screen',Z:B([[-0.5,2]]),Y:B([[1.5,1.2]]),X:'hitch',RB:pset()}),'Quick throw to number 2 with number 1 and number 3 blocking for him.');
  add('Screens','Tunnel Screen','doubR',{X:R([[1.5,-0.8],[4,0.3]]),H:B([[-2,1.2],[-2,0.6]]),LT:B([[-1,-0.5],[-5,1],[-1,2]]),LG:B([[0,-0.8],[-3,1.2],[0,2.5]]),C:pset(),RG:pset(),RT:pset(),Z:'hitch',Y:'hitch',RB:'swing'},'Outside receiver comes back inside behind the line. Slot kicks out the corner, tackle and guard lead.');
  // ---------- Defense (all drawn against Doubles Rt from a 4-3 Over) ----------
  var DEEP='#3b82f6',UND='#eab308';
  var Z=function(x1,x2,d1,d2,c){return {x1:x1,x2:x2,d1:d1,d2:d2,color:c}};
  var drop=function(k,x,d){return {key:k,pts:[[x,d]],style:'line',dashed:true}},man=function(k,x,d){return {key:k,pts:[[x,d]],style:'line',dashed:true,man:1}};
  var REC={X:[-21.3,0.9],H:[-13.3,0.9],Y:[13.3,0.9],Z:[21.3,0.9],RB:[3.2,-4]};
  var M=function(k,r){return man(k,REC[r][0],REC[r][1])};
  var rush=function(){return {s:[[0,1.6]],e:'arrow'}},P=function(s){return {s:s,e:'arrow'}},A=function(s){return {to:s,e:'arrow'}}; // A: points given from the ball (x yards right, depth yards off the line; negative is the backfield)
  var DL={E1:rush(),N:rush(),T:rush(),E2:rush()};
  var mix=function(a,b){var o={};for(var k in a)o[k]=a[k];for(k in b)o[k]=b[k];return o};
  var def=function(cat,n,cv,d,notes){L.push({id:cat+'-'+n.replace(/\W+/g,'-').toLowerCase(),cat:cat,n:n,fk:'doubR',dfk:'43over',o:{},d:d||{},cv:cv,notes:notes||''})};
  def('Coverages','Cover 3 Sky',{zones:[Z(-26,-9,13,22,DEEP),Z(-8,8,14,22,DEEP),Z(9,26,13,22,DEEP),Z(-24,-13,5,10,UND),Z(-10,-2,5,10,UND),Z(2,10,5,10,UND),Z(13,24,5,10,UND)],
    drops:[drop('CB1',-19,16),drop('CB2',19,16),drop('FS',0,17),drop('BS',-18,7),drop('W',-6,7),drop('M',5,7),drop('S',18,7)],
    rules:{C:'Deep outside third',FS:'Deep middle third',BS:'Rotate down, curl to flat',$:'Curl to flat',M:'Strong hook',W:'Weak hook'}},null,'Three deep, four under. One safety rotates down, the other takes the middle of the field.');
  def('Coverages','Cover 1',{zones:[Z(-10,10,14,22,DEEP),Z(-4,4,6,10,UND)],drops:[M('CB1','X'),M('CB2','Z'),M('W','H'),M('S','Y'),M('M','RB'),drop('FS',0,17),drop('BS',0,8)],
    rules:{C:'Man on number 1',W:'Man on the weak slot',$:'Man on the strong slot',M:'Man on the back',FS:'Deep middle',BS:'Robber: sit in the low hole'}},null,'Man across the board with a deep safety and a robber underneath.');
  def('Coverages','Cover 2',{zones:[Z(-26,-1,13,22,DEEP),Z(1,26,13,22,DEEP),Z(-26,-16,3,8,UND),Z(16,26,3,8,UND),Z(-13,-5,5,10,UND),Z(5,13,5,10,UND),Z(-4,4,6,11,UND)],
    drops:[drop('CB1',-21,5),drop('CB2',21,5),drop('BS',-13,16),drop('FS',13,16),drop('W',-9,7),drop('S',9,7),drop('M',0,8)],
    rules:{C:'Flat: jam and sink',BS:'Deep half',FS:'Deep half',W:'Hook to curl',$:'Hook to curl',M:'Middle hook'}},null,'Two deep halves, five under. Corners jam number 1 and squat in the flat.');
  def('Coverages','Tampa 2',{zones:[Z(-26,-6,13,22,DEEP),Z(6,26,13,22,DEEP),Z(-5,5,12,19,DEEP),Z(-26,-16,3,8,UND),Z(16,26,3,8,UND),Z(-13,-5,5,10,UND),Z(5,13,5,10,UND)],
    drops:[drop('CB1',-21,5),drop('CB2',21,5),drop('BS',-14,16),drop('FS',14,16),drop('W',-9,7),drop('S',9,7),drop('M',0,15)],
    rules:{C:'Flat: jam and sink',BS:'Deep half',FS:'Deep half',W:'Hook to curl',$:'Hook to curl',M:'Run the deep middle'}},null,'Cover 2 with the Mike carrying the deep middle to close the hole between the safeties.');
  def('Coverages','Quarters',{zones:[Z(-26,-13.5,12,22,DEEP),Z(-13,-0.5,12,22,DEEP),Z(0.5,13,12,22,DEEP),Z(13.5,26,12,22,DEEP),Z(-18,-8,5,10,UND),Z(-4,4,5,10,UND),Z(8,18,5,10,UND)],
    drops:[drop('CB1',-20,14),drop('BS',-7,13),drop('FS',7,13),drop('CB2',20,14),drop('W',-12,7),drop('M',0,7),drop('S',12,7)],
    rules:{C:'Deep quarter on number 1',BS:'Deep quarter: read number 2',FS:'Deep quarter: read number 2',W:'Curl to flat',$:'Curl to flat',M:'Middle hook'}},null,'Four deep, three under. Safeties read number 2 and fit the run when he blocks.');
  def('Coverages','Cover 6',{zones:[Z(-26,-1,13,22,DEEP),Z(0.5,13,12,22,DEEP),Z(13.5,26,12,22,DEEP),Z(-26,-16,3,8,UND),Z(-13,-5,5,10,UND),Z(-4,4,5,10,UND),Z(9,19,5,10,UND)],
    drops:[drop('CB1',-21,5),drop('BS',-13,16),drop('FS',7,13),drop('CB2',20,14),drop('W',-9,7),drop('M',0,7),drop('S',14,7)],
    rules:{'C weak':'Flat: jam and sink',BS:'Deep half',FS:'Deep quarter: read number 2','C strong':'Deep quarter on number 1',W:'Hook to curl',M:'Middle hook',$:'Curl to flat'}},null,'Quarters to one side, Cover 2 to the other.');
  def('Pressures','Mike A-Gap, Cover 1',{zones:[Z(-10,10,14,22,DEEP)],drops:[M('CB1','X'),M('CB2','Z'),M('W','H'),M('S','Y'),M('BS','RB'),drop('FS',0,17)],
    rules:{M:'Blitz the A gap',C:'Man on number 1',W:'Man on the weak slot',$:'Man on the strong slot',BS:'Down on the back',FS:'Deep middle'}},mix(DL,{M:A([[1,0.5],[1,-1.2]])}),'Five-man pressure with man behind it and a free safety deep.');
  def('Pressures','Sam Edge Fire Zone',{zones:[Z(-26,-9,13,22,DEEP),Z(-8,8,14,22,DEEP),Z(9,26,13,22,DEEP),Z(-18,-9,4,9,UND),Z(-3,7,5,10,UND),Z(10,19,4,9,UND)],
    drops:[drop('CB1',-19,16),drop('CB2',19,16),drop('BS',0,17),drop('FS',14,6),drop('M',2,7),drop('W',-13,6)],
    rules:{$:'Blitz off the edge',E:'Strong end: slant inside',FS:'Down: seam to flat',BS:'Deep middle third',C:'Deep outside third',M:'Middle hook',W:'Seam to flat'}},
    mix(DL,{S:A([[7.5,1],[6.5,-1.5]]),E2:P([[-1.5,1.6]]),T:P([[-1.2,1.6]])}),'Five rush, three under, three deep. The line slants away from the blitz.');
  def('Pressures','Double A, Cover 0',{drops:[M('CB1','X'),M('CB2','Z'),M('BS','H'),M('FS','Y'),M('S','RB')],
    rules:{M:'Blitz the strong A gap',W:'Blitz the weak A gap',C:'Man on number 1, no help',BS:'Man on the weak slot',FS:'Man on the strong slot',$:'Man on the back'}},mix(DL,{W:A([[-1,0.5],[-1,-1.2]]),M:A([[1,0.5],[1,-1.2]])}),'Six rush, five in man, nobody deep. The ball has to come out now.');
  def('Pressures','Corner Blitz Fire Zone',{zones:[Z(-26,-9,13,22,DEEP),Z(-8,8,14,22,DEEP),Z(9,26,13,22,DEEP),Z(-18,-9,4,9,UND),Z(-4,4,5,10,UND),Z(10,19,4,9,UND)],
    drops:[drop('BS',-19,16),drop('FS',0,17),drop('CB2',19,16),drop('W',-14,6),drop('M',0,7),drop('S',14,6)],
    rules:{'C weak':'Blitz off the edge','E weak':'Slant inside',BS:'Roll to the deep third behind the blitz',FS:'Deep middle third','C strong':'Deep outside third',W:'Seam to flat',M:'Middle hook',$:'Seam to flat'}},
    mix(DL,{CB1:A([[-12,1.5],[-5,-2.5]]),E1:P([[1.3,1.6]])}),'Corner comes off the edge. The safety rolls over the top to replace him.');
  def('Pressures','Cross Dog, Cover 1',{zones:[Z(-10,10,14,22,DEEP)],drops:[M('CB1','X'),M('CB2','Z'),M('BS','H'),M('S','Y'),drop('FS',0,17)],
    rules:{M:'Go first: weak A gap',W:'Loop behind: strong A gap',C:'Man on number 1',BS:'Down on the weak slot',$:'Man on the strong slot',FS:'Deep middle','Back':'First linebacker through peels with him'}},
    mix(DL,{M:A([[-1,0.5],[-1,-1.2]]),W:A([[1.2,1],[1.2,-1.4]])}),'Mike and Will cross through the A gaps. Man coverage with a free safety.');
  def('Pressures','Will Insert Sim',{zones:[Z(-26,-9,13,22,DEEP),Z(-8,8,14,22,DEEP),Z(9,26,13,22,DEEP),Z(-21,-12,4,9,UND),Z(-8,0,5,10,UND),Z(2,10,5,10,UND),Z(10,18,2,7,UND)],
    drops:[drop('CB1',-19,16),drop('FS',0,17),drop('CB2',19,16),drop('BS',-16,6),drop('M',-4,7),drop('S',6,7),drop('E2',13,4)],
    rules:{W:'Insert the weak B gap','E strong':'Drop to the flat',BS:'Down: curl to flat',M:'Weak hook',$:'Strong hook',FS:'Deep middle third',C:'Deep outside third'}},
    {E1:rush(),N:rush(),T:rush(),W:A([[-3.1,0.5],[-3.1,-1.2]])},'Looks like five, rushes four. The Will inserts and the strong end drops out.');
  return L})();
function jbLibCard(def){
  var c=appMode==='playdesign'?mkPlayCard():mkCard();
  c.fk=def.fk;c.dfk=def.dfk||'none';c.play=def.n;c.tags=[def.cat];c.notes=def.notes||'';c.routeStyle={};c.rpFlipped=routeFlipActive();c.libId=def.id;
  var off=getCurOffPlayers(c)||{},df=getCurDefPlayers(c)||{};if(!off.C||!off.QB)return c;
  var fwd=off.QB.y>off.C.y?-1:1,ref=off.Z||off.Y,ps=ref&&ref.x<CX?-1:1,XY=(SR-SL)/53.33;
  var put=function(k,p,a,isDef){if(!p||!a)return;
    if(typeof a==='string'){c.asgn[k]=a;c.routePts[k]=routePath(a,p.x,p.y,p.x>CX,fwd>0);return}
    var x=p.x,y=p.y,pts=[{x:x,y:y}],dy=isDef?-fwd:fwd;
    if(a.to)a.to.forEach(function(q){pts.push({x:CX+q[0]*XY*ps,y:off.C.y+q[1]*YPX*fwd})});
    else a.s.forEach(function(q){x+=q[0]*XY*ps;y+=q[1]*YPX*dy;pts.push({x:x,y:y})});
    c.asgn[k]='custom';c.routePts[k]=pts;c.routeStyle[k]={style:a.d||'solid',end:a.e||'arrow'}};
  Object.keys(def.o||{}).forEach(function(k){put(k,off[k],def.o[k],false)});
  Object.keys(def.d||{}).forEach(function(k){put(k,df[k],def.d[k],true)});
  if(def.cv){var lk=getCurLinesKey();if(!c[lk])c[lk]=[];var los=off.C.y,X=function(x){return CX+x*XY*ps},Y=function(d){return los+d*YPX*fwd};
    (def.cv.zones||[]).forEach(function(z){c[lk].push({shape:'circle',zone:1,lock:0,cov:1,x1:X(z.x1),x2:X(z.x2),y1:Y(z.d1),y2:Y(z.d2),color:z.color})});
    (def.cv.drops||[]).forEach(function(d){var p=df[d.key];if(!p)return;c[lk].push({pts:[{x:p.x,y:p.y}].concat(d.pts.map(function(q){return {x:X(q[0]),y:Y(q[1])}})),color:d.man?'#dc2626':'#000000',width:2,style:d.style||'line',dashed:!!d.dashed,cov:1})});
    c.covName=def.n;c.covRules=def.cv.rules||null}
  return c}
// One row at the top of the Files list that opens like a folder to show the categories.
function jbLibOpen(){try{return localStorage.getItem('jbLibOpen')==='1'}catch(_){return false}}
function jbLibPanelHTML(){
  if(!jbLibraryOn())return '';
  var open=jbLibOpen();
  var h='<div class="lib-folder jbl-folder"><button class="lib-folder-h" data-jbltog aria-expanded="'+(open?'true':'false')+'" title="Starter plays you can copy into your own files"><span class="lib-chev">'+(open?'&#9662;':'&#9656;')+'</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Juice Box Library</span><span class="lib-count">'+JB_LIB.length+'</span></button></div>';
  if(!open)return h;
  h+='<div class="jbl-cats">';
  JB_LIB_CATS.forEach(function(g){h+='<em>'+g[0]+'</em>';g[1].forEach(function(cat){var n=JB_LIB.filter(function(p){return p.cat===cat}).length;
    h+='<button class="jbl-cat" data-jblib="'+esc(cat)+'" title="See the '+esc(cat)+' plays"><span>'+esc(cat)+'</span><i>'+n+'</i></button>'})});
  return h+'</div>'}
function jbLibBrowse(cat){
  var old=document.getElementById('fbOv');if(old)old.remove();
  var pd=appMode==='playdesign',built={},sel=[];
  var cardOf=function(id){if(!built[id]){var d=JB_LIB.filter(function(p){return p.id===id})[0];if(d)built[id]=jbLibCard(d)}return built[id]};
  var ov=document.createElement('div');ov.id='fbOv';ov.className='fb-ov jbl-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Juice Box Library');
  ov.innerHTML='<div class="fb-card"><div class="fb-top"><div class="fb-title"><h2>Juice Box Library</h2><span id="fbCount"></span></div><div class="jbl-tabs" id="jblTabs" role="tablist"></div><button class="fb-x" data-fb="close" aria-label="Close">&times;</button></div>'+
    '<div class="fb-grid" id="fbGrid"></div>'+
    '<div class="fb-bar"><span id="fbSel" aria-live="polite"></span><button data-fb="all">Select all</button><button data-fb="none">Clear</button><span class="fb-sp"></span><button data-fb="copy">Copy to file&hellip;</button><button class="fb-pri" data-fb="add">Add to this file</button></div></div>';
  document.body.appendChild(ov);
  var grid=ov.querySelector('#fbGrid');
  var thumb=function(c){try{var cr=psCrop(c);return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(psCardSVG(c,cr.x+' '+cr.y+' '+cr.w+' '+cr.h,560,Math.round(560*cr.h/cr.w)))}catch(_){return ''}};
  var bar=function(){var n=sel.length;ov.querySelector('#fbSel').textContent=n?n+' selected':'Click plays to select them. They are copied into your file, so you can change anything.';
    ov.querySelector('[data-fb="add"]').disabled=!n;ov.querySelector('[data-fb="copy"]').disabled=!n;ov.querySelector('[data-fb="none"]').disabled=!n;
    ov.querySelector('[data-fb="add"]').textContent=n>1?'Add '+n+' to this file':'Add to this file'};
  var draw=function(){var list=JB_LIB.filter(function(p){return p.cat===cat});
    ov.querySelector('#fbCount').textContent=list.length+' play'+(list.length===1?'':'s');
    ov.querySelector('#jblTabs').innerHTML=JB_LIB_CATS.map(function(g){return g[1].map(function(k){return '<button role="tab" aria-selected="'+(k===cat)+'" class="'+(k===cat?'on':'')+'" data-jbltab="'+esc(k)+'">'+esc(k)+'</button>'}).join('')}).join('<i></i>');
    grid.innerHTML=list.map(function(p){var on=sel.indexOf(p.id)>=0;
      return '<button class="fb-tile'+(on?' on':'')+'" data-id="'+esc(p.id)+'" aria-pressed="'+on+'" aria-label="'+esc(p.n)+'"><span class="fb-img"><img alt="" src="'+thumb(cardOf(p.id))+'"/></span><span class="fb-name">'+esc(p.n)+'</span><span class="fb-meta">'+esc(p.notes)+'</span><span class="fb-check" aria-hidden="true">&#10003;</span></button>'}).join('');
    bar()};
  var close=function(){document.removeEventListener('keydown',onKey,true);ov.remove()};
  var copies=function(){return sel.map(function(id){var d=JB_LIB.filter(function(p){return p.id===id})[0];return d?jbLibCard(d):null}).filter(Boolean)};
  var blank=function(c){return c&&!(c.play||'').trim()&&!Object.keys(c.asgn||{}).length&&!(c.lines||[]).length&&!(c.notes||'').trim()};
  var into=function(tIdx){var cs=copies(),n=cs.length;if(!n)return;syncActiveFile();var target=games[tIdx];if(!target)return;
    var dst=pd?(target.playDesigns||(target.playDesigns=[])):(target.cards||(target.cards=[]));
    if(dst.length===1&&blank(dst[0]))dst.splice(0,1); // an untouched starter card makes way for the first library play
    var at=dst.length;cs.forEach(function(c){dst.push(c)});target.updatedAt=Date.now();
    if(tIdx===activeGameIdx){cards=dst;activeIdx=at}
    close();exitSelectMode();autoSave();render();
    showToast(n+' play'+(n>1?'s':'')+' added to “'+target.name+'”. Change anything you like.');
    try{jbTrack('library_added',{n:n,cat:cat})}catch(_){}};
  function onKey(e){if(e.key==='Escape'){e.stopPropagation();close()}}
  ov.addEventListener('click',function(e){if(e.target===ov){close();return}
    var tb=e.target.closest('[data-jbltab]');if(tb){cat=tb.getAttribute('data-jbltab');draw();return}
    var t=e.target.closest('.fb-tile');
    if(t){var id=t.getAttribute('data-id'),at=sel.indexOf(id);if(at>=0)sel.splice(at,1);else sel.push(id);t.classList.toggle('on',at<0);t.setAttribute('aria-pressed',at<0);bar();return}
    var b=e.target.closest('[data-fb]');if(!b)return;var a=b.getAttribute('data-fb');
    if(a==='close')close();
    else if(a==='all'){JB_LIB.forEach(function(p){if(p.cat===cat&&sel.indexOf(p.id)<0)sel.push(p.id)});draw()}
    else if(a==='none'){sel=[];draw()}
    else if(a==='add')into(activeGameIdx);
    else if(a==='copy'){var n=sel.length;openFilePickerModal('Copy '+n+' play'+(n>1?'s':'')+' to file',null,function(tIdx){into(tIdx)})}});
  document.addEventListener('keydown',onKey,true);
  draw();try{jbTrack('library_opened',{cat:cat})}catch(_){}
}
function jbFileBrowse(idx){
  syncActiveFile();var g=games[idx];if(!g)return;
  var pd=appMode==='playdesign',arr=function(q){return pd?(q.playDesigns||(q.playDesigns=[])):(q.cards||(q.cards=[]))};
  var old=document.getElementById('fbOv');if(old)old.remove();
  var ov=document.createElement('div');ov.id='fbOv';ov.className='fb-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Plays in '+g.name);
  ov.innerHTML='<div class="fb-card"><div class="fb-top"><div class="fb-title"><h2></h2><span id="fbCount"></span></div><input type="search" id="fbQ" placeholder="Filter by play name or tag" aria-label="Filter plays" autocomplete="off"/><button class="fb-x" data-fb="close" aria-label="Close">&times;</button></div>'+
    '<div class="fb-grid" id="fbGrid"></div>'+
    '<div class="fb-bar"><span id="fbSel" aria-live="polite"></span><button data-fb="all">Select all</button><button data-fb="none">Clear</button><span class="fb-sp"></span><button data-fb="copy">Copy to file&hellip;</button><button data-fb="move">Move to file&hellip;</button><button class="fb-pri" data-fb="open">Open file</button></div></div>';
  document.body.appendChild(ov);ov.querySelector('h2').textContent=g.name;
  var grid=ov.querySelector('#fbGrid'),sel=[],io=null,last=-1;
  var thumb=function(c){try{var cr=psCrop(c);return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(psCardSVG(c,cr.x+' '+cr.y+' '+cr.w+' '+cr.h,560,Math.round(560*cr.h/cr.w)))}catch(_){return ''}};
  var bar=function(){var n=sel.length;ov.querySelector('#fbSel').textContent=n?n+' selected':'Click plays to select them. Double-click one to open it.';
    ov.querySelector('[data-fb="open"]').textContent=n===1?'Open this play':n>1?'Open first of '+n:'Open file';
    ov.querySelector('[data-fb="copy"]').disabled=!n;ov.querySelector('[data-fb="move"]').disabled=!n;ov.querySelector('[data-fb="none"]').disabled=!n};
  var draw=function(){var list=arr(g),q=ov.querySelector('#fbQ').value.trim().toLowerCase();if(io)io.disconnect();
    ov.querySelector('#fbCount').textContent=list.length+' play'+(list.length===1?'':'s');
    var h='';list.forEach(function(c,i){var nm=(c.play||'').trim(),tg=(c.tags||[]).join(', ');
      if(q&&(nm+' '+tg+' '+(c.dd||'')+' '+(c.notes||'')).toLowerCase().indexOf(q)<0)return;var on=sel.indexOf(i)>=0;
      h+='<button class="fb-tile'+(on?' on':'')+'" data-i="'+i+'" aria-pressed="'+on+'" aria-label="Play '+(i+1)+(nm?', '+esc(nm):'')+'"><span class="fb-img"><img alt="" data-i="'+i+'"/></span><span class="fb-name"><b>#'+(i+1)+'</b> '+esc(nm||'Untitled')+'</span>'+
        '<span class="fb-meta">'+esc([c.dd,tg].filter(Boolean).join(' · '))+'</span><span class="fb-check" aria-hidden="true">&#10003;</span></button>'});
    grid.innerHTML=h||'<p class="fb-empty">No plays match.</p>';
    // previews are drawn as their tiles scroll into view, so a 60-play file opens right away
    var load=function(img){if(img._done)return;img._done=1;var c=arr(g)[+img.getAttribute('data-i')];if(c)img.src=thumb(c)};
    if(window.IntersectionObserver){io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){load(e.target);io.unobserve(e.target)}})},{root:grid,rootMargin:'300px'});grid.querySelectorAll('img').forEach(function(im){io.observe(im)})}
    else grid.querySelectorAll('img').forEach(load);
    bar()};
  var close=function(){if(io)io.disconnect();document.removeEventListener('keydown',onKey,true);ov.remove()};
  var openAt=function(i){close();syncActiveFile();exitSelectMode();if(idx!==activeGameIdx)switchGame(idx);activeIdx=Math.max(0,Math.min(i,cards.length-1));render()};
  var send=function(move){if(!sel.length)return;var n=sel.length;
    openFilePickerModal((move?'Move ':'Copy ')+n+' play'+(n>1?'s':'')+' to file',move?idx:null,function(tIdx){
      var src=arr(g),target=games[tIdx];if(!target)return;var dst=arr(target),sorted=sel.slice().sort(function(a,b){return a-b});
      sorted.forEach(function(i){if(!src[i])return;var cl=JSON.parse(JSON.stringify(src[i]));cl.id=nid++;dst.push(cl)});
      target.updatedAt=Date.now();
      if(move&&tIdx!==idx){for(var j=sorted.length-1;j>=0;j--)src.splice(sorted[j],1);if(!src.length)src.push(pd?mkPlayCard():mkCard());g.updatedAt=Date.now();
        if(idx===activeGameIdx)activeIdx=Math.min(activeIdx,cards.length-1)}
      sel=[];last=-1;exitSelectMode();autoSave();render();draw();
      showToast(n+' play'+(n>1?'s':'')+(move?' moved':' copied')+' to “'+target.name+'”')})};
  ov.addEventListener('click',function(e){if(e.target===ov){close();return}
    var t=e.target.closest('.fb-tile');
    if(t){var i=+t.getAttribute('data-i'),at=sel.indexOf(i);
      if(e.shiftKey&&last>=0){var a=Math.min(last,i),b=Math.max(last,i);grid.querySelectorAll('.fb-tile').forEach(function(q){var k=+q.getAttribute('data-i');if(k>=a&&k<=b&&sel.indexOf(k)<0)sel.push(k)})}
      else if(at>=0)sel.splice(at,1);else sel.push(i);
      last=i;grid.querySelectorAll('.fb-tile').forEach(function(q){var on=sel.indexOf(+q.getAttribute('data-i'))>=0;q.classList.toggle('on',on);q.setAttribute('aria-pressed',on)});bar();return}
    var b2=e.target.closest('[data-fb]');if(!b2)return;var a2=b2.getAttribute('data-fb');
    if(a2==='close')close();
    else if(a2==='all'){grid.querySelectorAll('.fb-tile').forEach(function(q){var k=+q.getAttribute('data-i');if(sel.indexOf(k)<0)sel.push(k)});draw()}
    else if(a2==='none'){sel=[];draw()}
    else if(a2==='open')openAt(sel.length?Math.min.apply(null,sel):0);
    else if(a2==='copy')send(false);else if(a2==='move')send(true)});
  ov.addEventListener('dblclick',function(e){var t=e.target.closest('.fb-tile');if(t)openAt(+t.getAttribute('data-i'))});
  ov.querySelector('#fbQ').addEventListener('input',function(e){e.stopPropagation();draw()});
  function onKey(e){if(e.key==='Escape'&&document.body.contains(ov)&&!document.getElementById('filePickModal')){e.preventDefault();e.stopPropagation();close()}}
  document.addEventListener('keydown',onKey,true);
  draw();setTimeout(function(){var f=ov.querySelector('[data-fb="open"]');if(f)f.focus()},30);
  try{jbTrack('file_browser_opened',{plays:arr(g).length})}catch(_){}
}
function copySelectedToFile(move){
  if(!cardSel.length){showToast('Tap cards to select them first');return;}
  openFilePickerModal(move?'Move '+cardSel.length+' to file':'Copy '+cardSel.length+' to file',move?activeGameIdx:null,function(tIdx){
    syncActiveFile();
    var target=games[tIdx];
    var arr=appMode==='playdesign'?(target.playDesigns||(target.playDesigns=[])):(target.cards||(target.cards=[]));
    var sorted=cardSel.slice().sort(function(a,b){return a-b});
    for(var i=0;i<sorted.length;i++){
      var cl=JSON.parse(JSON.stringify(cards[sorted[i]]));
      cl.id=nid++;
      arr.push(cl);
    }
    target.updatedAt=Date.now();
    var n=sorted.length;
    if(move&&tIdx!==activeGameIdx){
      for(var j=sorted.length-1;j>=0;j--)cards.splice(sorted[j],1);
      if(!cards.length)cards.push(appMode==='playdesign'?mkPlayCard():mkCard());
      activeIdx=Math.min(activeIdx,cards.length-1);
    }
    exitSelectMode();autoSave();render();
    showToast(n+' card'+(n>1?'s':'')+(move?' moved':' copied')+' to “'+target.name+'”');
  });
}

function selectedCardsList(){
  return cardSel.slice().sort(function(a,b){return a-b}).map(function(i){return cards[i]}).filter(Boolean);
}
async function shareSelectedCards(){
  if(!cardSel.length){showToast('Tap cards to select them first');return;}
  var list=selectedCardsList();
  showToast('Building '+list.length+' image'+(list.length>1?'s':'')+'…');
  var files=[];
  for(var i=0;i<list.length;i++){
    var cnv=await svgToCanvas(buildFullSVG(list[i],appMode==='playdesign'),FW*2,FH*2);
    if(!cnv)continue;
    var blob=await new Promise(function(res){cnv.toBlob(res,'image/png')});
    if(blob)files.push(new File([blob],((list[i].play||'card_'+(i+1)).replace(/[^a-zA-Z0-9]/g,'_'))+'.png',{type:'image/png'}));
  }
  if(!files.length){showToast('Export failed');return;}
  var shared=false;
  if(jbUseShareSheet()&&navigator.canShare({files:files})){
    try{await navigator.share({files:files,title:gameTitle||'Scout cards'});shared=true;}catch(_){shared=false;}
  }
  if(!shared){
    // no share sheet here — open the print view with just these cards (print or save as PDF)
    exportPrintView(list);
  }
}

// ===== TEACHING CARD (diagram + film frame → shareable graphic) =====
// Coach picks a photo or video clip from the device (on iPad this opens Photos — e.g. a saved or
// screen-recorded Hudl clip), scrubs to the frame, and the app composes: header (play name · D&D),
// the play diagram, the film still, and coaching notes into one PNG, previewed live and sent
// through the native share sheet (sharePngFileNative) with a download fallback.
var _tcFilm=null;     // captured film frame as a canvas
var _tcVideoURL=null; // object URL of the picked video (revoked on close/re-pick)
var _tcCanvas=null;   // last composed graphic
var _tcTimer=null;

function tcWrapText(ctx,text,maxW){
  var out=[],paras=String(text||'').split('\n');
  for(var p=0;p<paras.length;p++){
    var words=paras[p].split(/\s+/),line='';
    for(var w=0;w<words.length;w++){
      var t=line?line+' '+words[w]:words[w];
      if(ctx.measureText(t).width>maxW&&line){out.push(line);line=words[w];}
      else line=t;
    }
    out.push(line);
  }
  return out;
}

function tcShrinkLogo(file,cb){
  var rd=new FileReader();rd.onload=function(){var im=new Image();im.onload=function(){
    var k=Math.min(1,512/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);cb(c.toDataURL('image/png'))};im.onerror=function(){cb(null)};im.src=rd.result};
  rd.onerror=function(){cb(null)};rd.readAsDataURL(file);
}
// Diagram for the teaching card. When the title bar carries the play call, leave the card's own
// header strip off so the name isn't shown twice.
function tcDiagramSVG(card,noHeader){
  var had=Object.prototype.hasOwnProperty.call(card,'showHeader'),k=card.showHeader;
  if(noHeader)card.showHeader=false;
  try{return buildFullSVG(card,appMode==='playdesign')}
  finally{if(had)card.showHeader=k;else delete card.showHeader}
}
function tcTitleOf(card){return card.tcTitle!=null?card.tcTitle:(card.play||'')}
function tcDDOf(card){return card.tcDD!=null?card.tcDD:(card.dd||'')}
function tcCompose(card,opts,cb){
  var W=1440;
  var svgStr=tcDiagramSVG(card,!!opts.labels);
  Promise.all([tcSvgCanvas(svgStr,W,Math.round(W*FH/FW)),jbBrandFor('tc').catch(function(){return null})]).then(function(res){
    var diag=res[0].c,brand=res[1];
    var accent=(teamBranding&&teamBranding.primaryColor)||'#8b5cf6';
    // Title bar like the play sheet: team color (or charcoal), play name on the left, logo on the right.
    var B=brand&&brand.on?brand:null,barCol=B&&B.color?B.color:'#262626';
    var hx=/^#?([0-9a-f]{6})$/i.exec(barCol),lum=0;if(hx){var nn=parseInt(hx[1],16);lum=(0.299*(nn>>16&255)+0.587*(nn>>8&255)+0.114*(nn&255))/255}
    var barTxt=lum>0.62?'#161614':'#ffffff',barSub=lum>0.62?'rgba(22,22,20,.7)':'rgba(255,255,255,.78)';
    var logo=B&&B.img?B.img:null,juice=brand&&brand.juice?brand.juice:null;
    var headerH=0,dd=opts.labels?tcDDOf(card):'',pn=opts.labels?tcTitleOf(card):'';
    if((opts.labels&&(pn||dd))||logo||juice)headerH=120;
    // With the header strip hidden, skip that blank band at the top of the diagram.
    var cut=opts.labels&&diag?Math.round(HDR_H*diag.height/FH):0;
    var diagH=diag?diag.height-cut:Math.round(W*FH/FW);
    // film: scale to width; portrait sources crop-center to a 1100px cap so the card stays tidy
    var filmH=0,film=_tcFilm;
    if(film&&film.width){filmH=Math.max(160,Math.min(3000,Math.round((diag?diag.height-(opts.labels?Math.round(HDR_H*diag.height/FH):0):W*FH/FW)*(1-_tcSplit)/Math.max(.1,_tcSplit))));}
    // notes strip (wrapped)
    var notesLines=[],notesH=0;
    var meas=document.createElement('canvas').getContext('2d');
    if(opts.notes){
      meas.font='34px Arial';
      notesLines=tcWrapText(meas,opts.notes,W-112);
      notesH=notesLines.length*46+52;
    }
    var footH=44,barH=film?8:0;
    var H=headerH+diagH+barH+filmH+notesH+footH;
    var c=document.createElement('canvas');c.width=W;c.height=H;
    var x=c.getContext('2d');
    x.fillStyle='#ffffff';x.fillRect(0,0,W,H);
    var y=0;
    if(headerH){
      x.fillStyle=barCol;x.fillRect(0,0,W,headerH);
      var lh=headerH-34,lw=0;
      if(logo){lw=Math.min(300,logo.width*lh/Math.max(1,logo.height));x.drawImage(logo,W-44-lw,(headerH-lh)/2,lw,lh)}
      else if(juice){var ih=headerH-28;lw=ih*.5/.84;x.drawImage(juice,0.25*256,0.045*256,0.5*256,0.84*256,W-44-lw,(headerH-ih)/2,lw,ih)}
      if(opts.labels){
        var room=W-56-(lw?lw+90:56),tsz=50;x.font='700 '+tsz+'px "Inter Tight","Space Grotesk",Arial,sans-serif';
        while(x.measureText(pn).width>room*(dd?0.7:1)&&tsz>26){tsz--;x.font='700 '+tsz+'px "Inter Tight","Space Grotesk",Arial,sans-serif'}
        x.fillStyle=barTxt;x.textBaseline='middle';x.textAlign='left';x.fillText(pn||'',56,headerH/2+2);
        if(dd){var pw=x.measureText(pn||'').width;x.font='30px "JetBrains Mono",monospace';x.fillStyle=barSub;x.fillText(dd,56+pw+(pn?28:0),headerH/2+3)}
      }
      y=headerH;
    }
    var sl={W:W,H:H,d:null,f:null};
    if(diag){
      var dsrc=diag;if(cut){dsrc=document.createElement('canvas');dsrc.width=diag.width;dsrc.height=diagH;dsrc.getContext('2d').drawImage(diag,0,cut,diag.width,diagH,0,0,diag.width,diagH)}
      sl.d=tcDrawZoomed(x,dsrc,{x:0,y:y,w:W,h:diagH},_tcZoom.d,false,'#ffffff');
    }
    y+=diagH;
    if(film&&filmH){
      x.fillStyle=accent;x.fillRect(0,y,W,barH);y+=barH;
      sl.f=tcDrawZoomed(x,film,{x:0,y:y,w:W,h:filmH},_tcZoom.f,true,'#1a1a19');
      y+=filmH;
    }
    if(notesH){
      x.fillStyle='#F2F1EC';x.fillRect(0,y,W,notesH);
      x.fillStyle='#2c2c2a';x.font='34px Arial';x.textAlign='left';x.textBaseline='alphabetic';
      for(var li=0;li<notesLines.length;li++){x.fillText(notesLines[li],56,y+48+li*46);}
      y+=notesH;
    }
    x.fillStyle='#ffffff';x.fillRect(0,y,W,footH);
    x.fillStyle='rgba(58,58,56,.45)';x.font='22px "JetBrains Mono",monospace';x.textAlign='right';x.textBaseline='middle';
    x.fillText((brand&&brand.name)||'Juice Box Football',W-32,y+footH/2);
    _tcSlots=sl;_tcCanvas=c;
    cb(c);
  });
}

function tcCleanup(){
  if(_tcVideoURL){try{URL.revokeObjectURL(_tcVideoURL)}catch(_){}_tcVideoURL=null;}
  _tcFilm=null;_tcCanvas=null;
  var m=document.getElementById('tcModal');if(m)m.remove();
}

// ===== TEACHING CARD: VIDEO EXPORT (diagram + film → social-ready video) =====
// Formats match CHLK's Export with Media: 9:16 Reels/Stories, 16:9 X/YouTube, 1:1 IG/FB.
var TC_FORMATS={v916:{w:1080,h:1920},v169:{w:1920,h:1080},v11:{w:1080,h:1080}};

// Slot geometry: optional caption bar on top, footer brand strip, and two content slots —
// stacked for vertical/square formats, side-by-side for 16:9.
// Video frame layout: brand header on top, then the diagram and film side by side (16:9) or
// stacked (9:16, 1:1) with even padding, then a thin footer.
function tcVideoLayout(fmt,hasCap){
  var u=Math.min(fmt.w,fmt.h),pad=0;
  var head=Math.round(u*(hasCap?0.15:0.105)),foot=0;
  var body={x:pad,y:head+pad,w:fmt.w-pad*2,h:fmt.h-head-foot-pad*2};
  var a,b;
  if(fmt.w>fmt.h){
    var hw=Math.round((body.w-pad)/2);
    a={x:body.x,y:body.y,w:hw,h:body.h};
    b={x:body.x+hw+pad,y:body.y,w:body.w-hw-pad,h:body.h};
  } else {
    var split=Math.round((body.h-pad)*(fmt.w===fmt.h?0.5:0.44));
    a={x:body.x,y:body.y,w:body.w,h:split};
    b={x:body.x,y:body.y+split+pad,w:body.w,h:body.h-split-pad};
  }
  return {head:head,foot:foot,pad:pad,a:a,b:b};
}
// Crop the white margin off a rendered diagram so it fills its slot instead of floating in white.
function tcTrimCanvas(cv){
  if(!cv||!cv.width)return cv;
  try{
    var w=cv.width,h=cv.height,d=cv.getContext('2d').getImageData(0,0,w,h).data,t=h,bt=-1,l=w,r=-1;
    for(var y=0;y<h;y+=2)for(var x=0;x<w;x+=2){var k=(y*w+x)*4;if(d[k+3]>10&&(d[k]<235||d[k+1]<235||d[k+2]<235)){if(y<t)t=y;if(y>bt)bt=y;if(x<l)l=x;if(x>r)r=x}}
    if(bt<0)return cv;
    var m=Math.round(Math.min(w,h)*0.025);t=Math.max(0,t-m);l=Math.max(0,l-m);bt=Math.min(h,bt+m);r=Math.min(w,r+m);
    var o=document.createElement('canvas');o.width=r-l;o.height=bt-t;o.getContext('2d').drawImage(cv,l,t,r-l,bt-t,0,0,r-l,bt-t);return o;
  }catch(_){return cv}
}
function tcRound(x,X,Y,W,H,R){x.beginPath();if(x.roundRect)x.roundRect(X,Y,W,H,R);else x.rect(X,Y,W,H)}
// Zoom + position for the play (d) and the film (f) on the teaching card. z=1 is the normal fit;
// x/y is the point of the picture kept in the middle of its box.
var _tcZoom={d:{z:1,x:.5,y:.5},f:{z:1,x:.5,y:.5}},_tcSlots=null,_tcSvgC=null,_tcSplit=0.5;
// _tcSplit: share of the picture area given to the play (the film gets the rest).
function tcZoomReset(){_tcZoom={d:{z:1,x:.5,y:.5},f:{z:1,x:.5,y:.5}};_tcSplit=0.5}
function tcSvgCanvas(svg,w,h){
  if(_tcSvgC&&_tcSvgC.k===svg)return Promise.resolve(_tcSvgC);
  return svgToCanvas(svg,w,h).then(function(c){_tcSvgC={k:svg,c:c,t:null};return _tcSvgC});
}
function tcDrawZoomed(x,src,slot,zs,cover,bg){
  var sw=src.videoWidth||src.displayWidth||src.width,sh=src.videoHeight||src.displayHeight||src.height;if(!sw||!sh||!slot.w||!slot.h)return null;
  var base=cover?Math.max(slot.w/sw,slot.h/sh):Math.min(slot.w/sw,slot.h/sh),sc=base*zs.z,dw=sw*sc,dh=sh*sc;
  var dx=slot.x+slot.w/2-zs.x*dw,dy=slot.y+slot.h/2-zs.y*dh;
  // Never leave a gap at an edge when the picture is bigger than its box; center it when smaller.
  if(dw>=slot.w)dx=Math.min(slot.x,Math.max(slot.x+slot.w-dw,dx));else dx=slot.x+(slot.w-dw)/2;
  if(dh>=slot.h)dy=Math.min(slot.y,Math.max(slot.y+slot.h-dh,dy));else dy=slot.y+(slot.h-dh)/2;
  zs.x=(slot.x+slot.w/2-dx)/dw;zs.y=(slot.y+slot.h/2-dy)/dh;
  x.save();x.beginPath();x.rect(slot.x,slot.y,slot.w,slot.h);x.clip();
  if(bg){x.fillStyle=bg;x.fillRect(slot.x,slot.y,slot.w,slot.h)}
  x.drawImage(src,dx,dy,dw,dh);x.restore();
  return {x:slot.x,y:slot.y,w:slot.w,h:slot.h,dw:dw,dh:dh};
}
function tcDrawCover(x,src,slot){
  var sw=src.videoWidth||src.width, sh=src.videoHeight||src.height;
  if(!sw||!sh)return;
  var sc=Math.max(slot.w/sw,slot.h/sh);
  var cw=slot.w/sc, ch=slot.h/sc;
  x.drawImage(src,(sw-cw)/2,(sh-ch)/2,cw,ch,slot.x,slot.y,slot.w,slot.h);
}
function tcDrawContain(x,src,slot){
  var sw=src.width, sh=src.height; if(!sw||!sh)return;
  var sc=Math.min(slot.w/sw,slot.h/sh);
  var dw=sw*sc, dh=sh*sc;
  x.drawImage(src,slot.x+(slot.w-dw)/2,slot.y+(slot.h-dh)/2,dw,dh);
}
// One composed frame: diagram aspect-fit on white, film cover-cropped, caption + brand strip.
// Used for BOTH the live preview (film = still frame canvas) and the recording loop (film =
// playing <video>), so what you preview is exactly what records.
var _tcVidBrand=null;
function tcDrawVideoFrame(x,fmt,opts,diag,film){
  var lay=tcVideoLayout(fmt,!!opts.caption),vb=_tcVidBrand,ins=Math.round(Math.min(fmt.w,fmt.h)*0.035);
  var B=vb&&vb.on?vb:null,bar=B&&B.color?B.color:'#1d1d1b';
  var hx=/^#?([0-9a-f]{6})$/i.exec(bar),lum=0;if(hx){var n=parseInt(hx[1],16);lum=(0.299*(n>>16&255)+0.587*(n>>8&255)+0.114*(n&255))/255}
  var ink=lum>0.62?'#161614':'#ffffff',sub=lum>0.62?'rgba(22,22,20,.7)':'rgba(255,255,255,.75)';
  var u=Math.min(fmt.w,fmt.h),R=Math.round(u*0.014);
  x.fillStyle='#0f0f0e';x.fillRect(0,0,fmt.w,fmt.h);
  // Header: play name (+ down & distance), caption underneath, logo on the right.
  x.fillStyle=bar;x.fillRect(0,0,fmt.w,lay.head);
  var logo=B&&B.img?B.img:null,juice=vb&&vb.juice?vb.juice:null,lw=0,lh=Math.round(lay.head*(opts.caption?0.5:0.62));
  if(logo){lw=Math.min(u*0.3,logo.width*lh/Math.max(1,logo.height));x.drawImage(logo,fmt.w-ins-lw,(lay.head-lh)/2,lw,lh)}
  else if(juice){lw=lh*.5/.84;x.drawImage(juice,0.25*256,0.045*256,0.5*256,0.84*256,fmt.w-ins-lw,(lay.head-lh)/2,lw,lh)}
  var maxW=fmt.w-ins*3-lw,ty=opts.caption?lay.head*0.36:lay.head/2;
  var tf=Math.round(u*0.042);
  x.textAlign='left';x.textBaseline='middle';
  x.font='700 '+tf+'px "Space Grotesk",Arial,sans-serif';x.fillStyle=ink;
  var title=opts.title||'Teaching card';x.fillText(title,ins,ty,maxW);
  if(opts.dd){var tw=Math.min(maxW,x.measureText(title).width);if(tw+tf*6<maxW){x.font=Math.round(tf*0.62)+'px "JetBrains Mono",monospace';x.fillStyle=sub;x.fillText(opts.dd,ins+tw+tf*0.6,ty+1)}}
  if(opts.caption){x.font='500 '+Math.round(tf*0.66)+'px "Space Grotesk",Arial,sans-serif';x.fillStyle=sub;x.fillText(opts.caption,ins,lay.head*0.72,maxW)}
  // Size both panels to the diagram's shape so the diagram and film line up edge to edge.
  var ar=diag&&diag.width?diag.height/diag.width:0.66,A=lay.a,Bs=lay.b;
  if(fmt.w>fmt.h){var tw2=A.w+Bs.w,dw2=Math.round(tw2*_tcSplit),fw2=tw2-dw2;if(opts.order==='film'){A={x:0,y:A.y,w:fw2,h:A.h};Bs={x:fw2,y:A.y,w:dw2,h:A.h}}else{A={x:0,y:A.y,w:dw2,h:A.h};Bs={x:dw2,y:A.y,w:fw2,h:A.h}}}
  else{var top=A.y,tot=Bs.y+Bs.h-top,dh=Math.round((tot-lay.pad)*_tcSplit);
    if(opts.order==='film'){Bs={x:A.x,y:top,w:A.w,h:tot-lay.pad-dh};A={x:A.x,y:top+Bs.h+lay.pad,w:A.w,h:dh}}
    else{A={x:A.x,y:top,w:A.w,h:dh};Bs={x:A.x,y:top+dh+lay.pad,w:A.w,h:tot-lay.pad-dh}}}
  var dSlot=fmt.w>fmt.h&&opts.order==='film'?Bs:A,fSlot=fmt.w>fmt.h&&opts.order==='film'?A:Bs;
  // Diagram: a white card sized to the diagram itself, centered in its slot.
  var sl={W:fmt.w,H:fmt.h,d:null,f:null};
  if(diag){
    sl.d=tcDrawZoomed(x,diag,dSlot,_tcZoom.d,false,'#ffffff');
  }
  // Film fills its slot; without one the preview shows where it will go.
  x.save();x.beginPath();x.rect(fSlot.x,fSlot.y,fSlot.w,fSlot.h);x.fillStyle='#1d1d1b';x.fill();x.clip();
  if(film)sl.f=tcDrawZoomed(x,film,fSlot,_tcZoom.f,true,'#1d1d1b');
  else{x.fillStyle='rgba(242,241,237,.4)';x.font=Math.round(u*0.026)+'px "JetBrains Mono",monospace';x.textAlign='center';x.textBaseline='middle';x.fillText('Film clip goes here',fSlot.x+fSlot.w/2,fSlot.y+fSlot.h/2)}
  x.restore();
  _tcSlots=sl;
  // Who it's from: a small tag in the bottom corner, over the picture.
  var nm=(vb&&vb.name)||'Juice Box Football',fs=Math.round(u*0.022);
  x.font=fs+'px "JetBrains Mono",monospace';var nw=x.measureText(nm).width,ph=fs*1.9,px=fs*0.7;
  x.fillStyle='rgba(15,15,14,.72)';tcRound(x,fmt.w-nw-px*2-fs*0.6,fmt.h-ph-fs*0.6,nw+px*2,ph,ph/2);x.fill();
  x.fillStyle='rgba(242,241,237,.85)';x.textAlign='right';x.textBaseline='middle';x.fillText(nm,fmt.w-px-fs*0.6,fmt.h-fs*0.6-ph/2);
}
function tcPickVideoMime(){
  if(!window.MediaRecorder||!MediaRecorder.isTypeSupported)return '';
  var cands=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm'];
  for(var i=0;i<cands.length;i++){if(MediaRecorder.isTypeSupported(cands[i]))return cands[i];}
  return '';
}
// Record the film clip playing inside the composed layout. Uses a separate <video> element
// so the scrub preview is untouched. Records the whole clip, however long. cb(blob) on success, onErr(message) on failure.
function tcRecordVideo(card,opts,cb,onErr){
  var mime=tcPickVideoMime();
  if(!mime){onErr('Video recording is not supported in this browser');return;}
  if(!_tcVideoURL){onErr('Pick a film clip first');return;}
  var svgStr=tcDiagramSVG(card,true);
  Promise.all([svgToCanvas(svgStr,1440,Math.round(1440*FH/FW)),jbBrandFor('tc').catch(function(){return null})]).then(function(res){
    var diag=tcTrimCanvas(res[0]);_tcVidBrand=res[1];
    var fmt=opts.fmt;
    var rv=document.createElement('video');
    rv.muted=true;rv.playsInline=true;rv.setAttribute('playsinline','');
    var c=document.createElement('canvas');c.width=fmt.w;c.height=fmt.h;
    var x=c.getContext('2d');
    var raf=null,capTimer=null,started=false;
    function cleanup(){if(raf)cancelAnimationFrame(raf);if(capTimer)clearTimeout(capTimer);try{rv.pause()}catch(_){}}
    function fail(msg){cleanup();onErr(msg);}
    rv.addEventListener('error',function(){if(!started)fail('Could not play the film clip');});
    rv.addEventListener('loadeddata',function once(){
      rv.removeEventListener('loadeddata',once);
      var rec,chunks=[];
      try{rec=new MediaRecorder(c.captureStream(30),{mimeType:mime,videoBitsPerSecond:8000000});}
      catch(e){fail('Video recording is not supported in this browser');return;}
      rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data)};
      rec.onstop=function(){cleanup();cb(chunks.length?new Blob(chunks,{type:mime.split(';')[0]}):null);};
      function stopAll(){try{if(rec.state!=='inactive')rec.stop();}catch(_){cleanup();cb(null);}}
      rv.addEventListener('ended',stopAll);
      var lastP=-1;
      function draw(){tcDrawVideoFrame(x,fmt,opts,diag,rv);
        if(opts.onProgress){var p=Math.floor(rv.currentTime);if(p!==lastP){lastP=p;opts.onProgress(rv.currentTime,rv.duration)}}
        raf=requestAnimationFrame(draw);}
      rv.currentTime=0;
      rv.play().then(function(){started=true;rec.start(250);draw();})
        .catch(function(){fail('Could not play the film clip');});
    });
    rv.src=_tcVideoURL;
  });
}
// ===== Fast video export (no real-time recording) =====
// Decodes the clip frame by frame (WebCodecs), draws each frame into the teaching-card layout and
// encodes an MP4, so a 2-minute clip doesn't take 2 minutes. MP4 / MOV clips only (iPhone, Hudl);
// anything else, or a browser without WebCodecs, falls back to tcRecordVideo.
var _tcLibs=null;
function tcLoadScript(src){return new Promise(function(ok,no){var el=document.createElement('script');el.src=src;el.onload=ok;el.onerror=function(){no(new Error('load '+src))};document.head.appendChild(el)})}
function tcLoadVideoLibs(){
  if(!_tcLibs)_tcLibs=Promise.all([window.MP4Box?0:tcLoadScript('vendor/mp4box.all.min.js'),window.Mp4Muxer?0:tcLoadScript('vendor/mp4-muxer.js')]).catch(function(e){_tcLibs=null;throw e});
  return _tcLibs;
}
function tcFastCapable(){return !!(window.VideoEncoder&&window.VideoDecoder&&window.VideoFrame&&window.EncodedVideoChunk)}
function tcDemux(buf){
  return new Promise(function(ok,no){
    var f=MP4Box.createFile(),track=null,samples=[];
    f.onError=function(e){no(new Error('demux: '+e))};
    f.onReady=function(info){track=info.videoTracks&&info.videoTracks[0];if(!track)return;f.setExtractionOptions(track.id,null,{nbSamples:1e9});f.start()};
    f.onSamples=function(id,u,list){for(var i=0;i<list.length;i++)samples.push(list[i])};
    try{buf.fileStart=0;f.appendBuffer(buf);f.flush()}catch(e){no(e);return}
    setTimeout(function(){if(!track||!samples.length)no(new Error('not an mp4 video'));else ok({f:f,track:track,samples:samples})},0);
  });
}
function tcCodecDesc(f,track){
  var trak=f.getTrackById(track.id),DS=window.DataStream||MP4Box.DataStream;
  var ents=trak.mdia.minf.stbl.stsd.entries;
  for(var i=0;i<ents.length;i++){var box=ents[i].avcC||ents[i].hvcC||ents[i].vpcC||ents[i].av1C;
    if(box){var st=new DS(undefined,0,DS.BIG_ENDIAN);box.write(st);return new Uint8Array(st.buffer,8)}}
  return undefined;
}
function tcTrackRotation(track){
  var m=track.matrix;if(!m||m.length<4)return 0;
  var a=Math.round(Math.atan2(m[1],m[0])*180/Math.PI);return ((a%360)+360)%360;
}
async function tcFastExport(card,opts,onProgress){
  await tcLoadVideoLibs();
  var fmt=opts.fmt,buf=await (await fetch(_tcVideoURL)).arrayBuffer();
  var dm=await tcDemux(buf),track=dm.track,samples=dm.samples,rot=tcTrackRotation(track);
  var dcfg={codec:track.codec,codedWidth:track.video.width,codedHeight:track.video.height,description:tcCodecDesc(dm.f,track)};
  var ds=await VideoDecoder.isConfigSupported(dcfg).catch(function(){return {supported:false}});
  if(!ds.supported)throw new Error('decoder: '+track.codec);
  var ecfg=null,cands=['avc1.640028','avc1.4d0028','avc1.42e028','avc1.640033'];
  for(var ci=0;ci<cands.length&&!ecfg;ci++){
    var c0={codec:cands[ci],width:fmt.w,height:fmt.h,bitrate:8000000,framerate:30,avc:{format:'avc'}};
    var es=await VideoEncoder.isConfigSupported(c0).catch(function(){return {supported:false}});if(es.supported)ecfg=c0;
  }
  if(!ecfg)throw new Error('no H.264 encoder');
  var svgStr=tcDiagramSVG(card,true);
  var res=await Promise.all([svgToCanvas(svgStr,1440,Math.round(1440*FH/FW)),jbBrandFor('tc').catch(function(){return null})]);
  var diag=tcTrimCanvas(res[0]);_tcVidBrand=res[1];
  var muxer=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),video:{codec:'avc',width:fmt.w,height:fmt.h},fastStart:'in-memory',firstTimestampBehavior:'offset'});
  var err=null,encoder=new VideoEncoder({output:function(ch,meta){muxer.addVideoChunk(ch,meta)},error:function(e){err=e}});
  encoder.configure(ecfg);
  var cv=document.createElement('canvas');cv.width=fmt.w;cv.height=fmt.h;var x=cv.getContext('2d');
  var rc=rot?document.createElement('canvas'):null,ready=[],done=0,total=samples.length,t0=null;
  var decoder=new VideoDecoder({output:function(fr){ready.push(fr)},error:function(e){err=e}});
  decoder.configure(dcfg);
  function render(fr){
    var src=fr;
    if(rot){var w=fr.displayWidth,h=fr.displayHeight,sw=rot%180?h:w,sh=rot%180?w:h;
      if(rc.width!==sw||rc.height!==sh){rc.width=sw;rc.height=sh}
      var rx=rc.getContext('2d');rx.setTransform(1,0,0,1,0,0);rx.translate(sw/2,sh/2);rx.rotate(rot*Math.PI/180);rx.drawImage(fr,-w/2,-h/2,w,h);src=rc}
    tcDrawVideoFrame(x,fmt,opts,diag,src);
    if(t0===null)t0=fr.timestamp;
    var out=new VideoFrame(cv,{timestamp:fr.timestamp-t0,duration:fr.duration||undefined});
    encoder.encode(out,{keyFrame:done%60===0});out.close();fr.close();done++;
    if(onProgress&&done%10===0)onProgress(done/total);
  }
  function drain(){while(ready.length)render(ready.shift())}
  function idle(){return new Promise(function(r){setTimeout(r,0)})}
  for(var i=0;i<samples.length;i++){
    if(err)throw err;
    var sm=samples[i];
    decoder.decode(new EncodedVideoChunk({type:sm.is_sync?'key':'delta',timestamp:Math.round(1e6*sm.cts/sm.timescale),duration:Math.round(1e6*sm.duration/sm.timescale),data:sm.data}));
    drain();
    while(decoder.decodeQueueSize>6||encoder.encodeQueueSize>6){await idle();drain();if(err)throw err}
  }
  await decoder.flush();drain();
  await encoder.flush();
  if(err)throw err;
  if(!done)throw new Error('no frames');
  decoder.close();encoder.close();muxer.finalize();
  return new Blob([muxer.target.buffer],{type:'video/mp4'});
}
function shareVideoFileNative(blob,name,title){
  return new Promise(function(resolve){
    if(!jbUseShareSheet()){resolve(false);return}
    try{
      var file=new File([blob],name,{type:blob.type||'video/mp4'});
      if(!navigator.canShare({files:[file]})){resolve(false);return}
      navigator.share({files:[file],title:title||name}).then(function(){resolve(true)}).catch(function(){resolve(false)});
    }catch(_){resolve(false)}
  });
}

function openTeachingCard(){
  var card=cards[activeIdx];
  var existing=document.getElementById('tcModal');if(existing)existing.remove();
  _tcFilm=null;_tcCanvas=null;tcZoomReset();
  var m=document.createElement('div');m.id='tcModal';
  m.className='tc2-shell';
  // CHLK-style export layout: header row, left preview, right control column, one big CTA.
  var mh='<div class="tc2-head"><button class="tc2-cancel" id="tcClose">Cancel</button><span class="tc2-title">Teaching Card</span><span style="width:60px"></span></div>';
  mh+='<div class="tc2-body">';
  mh+='<div class="tc2-preview"><img id="tcPrev" style="display:none" alt="Preview"/><span id="tcPrevHint" class="tc2-prevhint">Building preview…</span></div>';
  mh+='<div class="tc2-controls">';
  mh+='<input type="file" id="tcFile" accept="image/*,video/*" style="display:none"/>';
  mh+='<div class="tc2-sec">Film</div>';
  mh+='<button class="tc2-btn" id="tcPick">&#127916; Choose Film Clip / Photo</button>';
  mh+='<div id="tcScrubRow" style="display:none">';
  mh+='<video id="tcVideo" playsinline muted></video>';
  mh+='<input type="range" id="tcScrub" min="0" max="1000" value="0"/>';
  mh+='<div style="font-family:\'JetBrains Mono\',monospace;font-size:9px;color:rgba(242,241,237,.45);text-align:center;margin-top:4px">Scrub to the moment. The preview updates with the frame</div>';
  mh+='</div>';
  mh+='<div class="tc2-sec">Format</div>';
  mh+='<div class="tc2-pills">';
  mh+='<button class="tc2-pill on" data-tcfmt="v916">9:16</button>';
  mh+='<button class="tc2-pill" data-tcfmt="v169">16:9</button>';
  mh+='<button class="tc2-pill" data-tcfmt="v11">1:1</button>';
  mh+='</div>';
  mh+='<div class="tc2-sec">Play / film size</div>';
  mh+='<div class="tc2-zoom tc2-split"><label for="tcSplit">Play</label><input type="range" id="tcSplit" min="20" max="80" step="1" value="50"/><span id="tcSplitV">50 / 50</span><label class="tc2-r">Film</label></div>';
  mh+='<div class="tc2-sec">Zoom</div>';
  mh+='<div class="tc2-zoom"><label for="tcZoomD">Play</label><input type="range" id="tcZoomD" min="50" max="300" step="5" value="100"/><span id="tcZoomDv">100%</span></div>';
  mh+='<div class="tc2-zoom"><label for="tcZoomF">Film</label><input type="range" id="tcZoomF" min="50" max="300" step="5" value="100"/><span id="tcZoomFv">100%</span></div>';
  mh+='<div class="tc2-zoomfoot"><span>Drag the preview to move. Scroll or pinch on it to zoom.</span><button type="button" id="tcZoomReset">Reset</button></div>';
  mh+='<div class="tc2-sec">Title bar</div>';
  mh+='<div class="tc2-title-row"><input type="text" id="tcTitle" maxlength="60" placeholder="Play call" aria-label="Title" value="'+esc(tcTitleOf(card))+'"/>';
  mh+='<input type="text" id="tcDD" maxlength="20" placeholder="Down &amp; distance" aria-label="Down and distance" value="'+esc(tcDDOf(card))+'"/></div>';
  mh+='<div id="tcVidOpts" style="display:none">';
  mh+='<div class="tc2-sec">Layout Order</div>';
  mh+='<div class="tc2-pills">';
  mh+='<button class="tc2-pill on" data-tcorder="diag">Diagram First</button>';
  mh+='<button class="tc2-pill" data-tcorder="film">Film First</button>';
  mh+='</div>';
  mh+='<div class="tc2-sec">Caption</div>';
  mh+='<input type="text" id="tcCaption" maxlength="80" placeholder="Optional caption (80 chars)..." style="width:100%;box-sizing:border-box;background:#262624;border:1px solid rgba(242,241,237,.18);border-radius:4px;color:#f2f1ed;font-family:\'Space Grotesk\',sans-serif;font-size:13px;padding:8px 10px"/>';
  mh+='</div>';
  // Branding for this graphic: the team brand from Branding, the Juice Box mark, or a custom logo and
  // color picked right here (remembered on this device for next time).
  mh+='<div class="tc2-sec">Branding</div>'+jbBrandPickerHTML('tc');
  mh+='<div id="tcCardOpts" class="tc2-group"><div class="tc2-sec">Labels</div>';
  mh+='<label><input type="checkbox" id="tcLabels" checked style="accent-color:#8b5cf6;width:15px;height:15px"/>Show the title in the bar</label></div>';
  mh+='<div class="tc2-sec" id="tcNotesH">Notes</div>';
  mh+='<textarea id="tcNotes" placeholder="Coaching notes for the graphic...">'+esc(card.notes||'')+'</textarea>';
  mh+='<button class="tc2-btn tc2-cta" id="tcVideoBtn" style="display:none">&#127909; Create Video</button>';
  mh+='<button class="tc2-btn tc2-cta" id="tcShare">&#8679; Share</button>';
  mh+='<button class="tc2-btn" id="tcSave">Save PNG</button>';
  mh+='</div></div>';
  m.innerHTML=mh;
  document.body.appendChild(m);

  var prev=document.getElementById('tcPrev'),prevHint=document.getElementById('tcPrevHint');
  var video=document.getElementById('tcVideo'),scrub=document.getElementById('tcScrub'),scrubRow=document.getElementById('tcScrubRow');
  var notesEl=document.getElementById('tcNotes'),labelsEl=document.getElementById('tcLabels');
  var capEl=document.getElementById('tcCaption'),vidOpts=document.getElementById('tcVidOpts');
  var videoBtn=document.getElementById('tcVideoBtn');
  var tcFmt='v916', tcOrder='diag'; // the old Card graphic format is gone; every format is a framed layout

  function showPrev(c){
    prev.src=c.toDataURL('image/jpeg',0.85);
    prev.style.display='block';prevHint.style.display='none';
  }
  function recompose(){
    if(tcFmt==='card'){
      tcCompose(card,{labels:labelsEl.checked,notes:notesEl.value.trim(),brand:'tc'},showPrev);
      return;
    }
    // Video-format preview: the exact frame the recording will produce, film as still frame.
    var fmt=TC_FORMATS[tcFmt];
    var svgStr=tcDiagramSVG(card,true);
    Promise.all([tcSvgCanvas(svgStr,1440,Math.round(1440*FH/FW)),jbBrandFor('tc').catch(function(){return null})]).then(function(r){
      var e=r[0];_tcVidBrand=r[1];if(!e.t)e.t=tcTrimCanvas(e.c);
      var c=document.createElement('canvas');c.width=fmt.w;c.height=fmt.h;
      tcDrawVideoFrame(c.getContext('2d'),fmt,{order:tcOrder,caption:capEl.value.trim(),title:tcTitleOf(card),dd:tcDDOf(card)},e.t,_tcFilm);
      _tcCanvas=c; // Share / Save PNG then export this framed layout
      showPrev(c);
    });
  }
  function recomposeSoon(){if(_tcTimer)clearTimeout(_tcTimer);_tcTimer=setTimeout(recompose,250);}

  var _capTries=0;
  function captureVideoFrame(){
    // Some encodes report dimensions a beat after loadeddata — retry briefly instead of bailing.
    if(!video.videoWidth){if(_capTries++<20)setTimeout(captureVideoFrame,150);return;}
    _capTries=0;
    var fc=document.createElement('canvas');fc.width=video.videoWidth;fc.height=video.videoHeight;
    fc.getContext('2d').drawImage(video,0,0);
    _tcFilm=fc;recomposeSoon();
  }

  document.getElementById('tcClose').addEventListener('click',tcCleanup);
  jbBindBrandPicker(m,'tc',function(){recomposeSoon()});
  document.getElementById('tcPick').addEventListener('click',function(){document.getElementById('tcFile').click();});
  document.getElementById('tcFile').addEventListener('change',function(){
    var f=this.files&&this.files[0];if(!f)return;
    if(_tcVideoURL){try{URL.revokeObjectURL(_tcVideoURL)}catch(_){}_tcVideoURL=null;}
    if(f.type.indexOf('video')===0){
      _tcVideoURL=URL.createObjectURL(f);
      video.src=_tcVideoURL;scrubRow.style.display='block';
      video.addEventListener('loadeddata',function once(){
        video.removeEventListener('loadeddata',once);
        captureVideoFrame(); // best-effort immediate grab
        // Some encodes decode no frame until a seek — nudge one so `seeked` re-captures real pixels.
        try{video.currentTime=0.05;}catch(_){}
      });
      video.addEventListener('seeked',captureVideoFrame);
    } else {
      scrubRow.style.display='none';
      var url=URL.createObjectURL(f);
      var img=new Image();
      img.onload=function(){
        var fc=document.createElement('canvas');fc.width=img.naturalWidth;fc.height=img.naturalHeight;
        fc.getContext('2d').drawImage(img,0,0);
        _tcFilm=fc;try{URL.revokeObjectURL(url)}catch(_){}
        recompose();
      };
      img.src=url;
    }
  });
  scrub.addEventListener('input',function(){
    if(video.duration)video.currentTime=(this.value/1000)*video.duration;
  });
  labelsEl.addEventListener('change',recompose);
  notesEl.addEventListener('input',recomposeSoon);
  capEl.addEventListener('input',recomposeSoon);
  // Zoom: sliders, drag the preview to move, wheel / trackpad pinch to zoom the part under the pointer.
  var zD=document.getElementById('tcZoomD'),zF=document.getElementById('tcZoomF'),zRaf=0;
  function zLabels(){zD.value=Math.round(_tcZoom.d.z*100);zF.value=Math.round(_tcZoom.f.z*100);
    document.getElementById('tcZoomDv').textContent=zD.value+'%';document.getElementById('tcZoomFv').textContent=zF.value+'%'}
  function zDraw(){if(zRaf)return;zRaf=requestAnimationFrame(function(){zRaf=0;recompose()})}
  var spl=document.getElementById('tcSplit');
  spl.addEventListener('input',function(){_tcSplit=spl.value/100;document.getElementById('tcSplitV').textContent=spl.value+' / '+(100-spl.value);zDraw()});
  zD.addEventListener('input',function(){_tcZoom.d.z=zD.value/100;zLabels();zDraw()});
  zF.addEventListener('input',function(){_tcZoom.f.z=zF.value/100;zLabels();zDraw()});
  document.getElementById('tcZoomReset').addEventListener('click',function(){tcZoomReset();zLabels();spl.value=50;document.getElementById('tcSplitV').textContent='50 / 50';recompose()});
  function zHit(e){
    if(!_tcSlots)return null;var r=prev.getBoundingClientRect();if(!r.width)return null;
    var px=(e.clientX-r.left)*_tcSlots.W/r.width,py=(e.clientY-r.top)*_tcSlots.H/r.height;
    var keys=['d','f'];for(var i=0;i<2;i++){var s=_tcSlots[keys[i]];if(s&&px>=s.x&&px<=s.x+s.w&&py>=s.y&&py<=s.y+s.h)return {k:keys[i],s:s,k2:_tcSlots.W/r.width}}
    return null;
  }
  var zDrag=null;
  prev.addEventListener('pointerdown',function(e){var h=zHit(e);if(!h)return;zDrag={h:h,x:e.clientX,y:e.clientY};prev.setPointerCapture(e.pointerId);e.preventDefault()});
  prev.addEventListener('pointermove',function(e){if(!zDrag)return;var h=zDrag.h,zs=_tcZoom[h.k],s=_tcSlots[h.k]||h.s;
    zs.x-=(e.clientX-zDrag.x)*h.k2/s.dw;zs.y-=(e.clientY-zDrag.y)*h.k2/s.dh;zDrag.x=e.clientX;zDrag.y=e.clientY;zDraw()});
  ['pointerup','pointercancel'].forEach(function(t){prev.addEventListener(t,function(){zDrag=null})});
  prev.addEventListener('wheel',function(e){var h=zHit(e);if(!h)return;e.preventDefault();
    var zs=_tcZoom[h.k];zs.z=Math.max(.5,Math.min(3,zs.z*Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.002))));zLabels();zDraw()},{passive:false});
  ['tcTitle','tcDD'].forEach(function(id){var el=document.getElementById(id);el.addEventListener('input',function(){
    if(id==='tcTitle')card.tcTitle=el.value;else card.tcDD=el.value;
    if(typeof autoSave==='function')autoSave();recomposeSoon()})});

  function syncVideoUI(){
    vidOpts.style.display=tcFmt==='card'?'none':'flex';var co=document.getElementById('tcCardOpts');if(co)co.style.display=tcFmt==='card'?'flex':'none';
    videoBtn.style.display=tcFmt==='card'?'none':'block';
    // Notes only ever printed on the Card graphic, which is gone
    notesEl.style.display='none';var nh=document.getElementById('tcNotesH');if(nh)nh.style.display='none';
  }
  syncVideoUI();
  m.querySelectorAll('[data-tcfmt]').forEach(function(b){
    b.addEventListener('click',function(){
      tcFmt=this.getAttribute('data-tcfmt');
      m.querySelectorAll('[data-tcfmt]').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-tcfmt')===tcFmt)});
      syncVideoUI();recompose();
    });
  });
  m.querySelectorAll('[data-tcorder]').forEach(function(b){
    b.addEventListener('click',function(){
      tcOrder=this.getAttribute('data-tcorder');
      m.querySelectorAll('[data-tcorder]').forEach(function(p){p.classList.toggle('on',p.getAttribute('data-tcorder')===tcOrder)});
      recompose();
    });
  });
  videoBtn.addEventListener('click',function(){
    if(!_tcVideoURL){showToast('Pick a film CLIP first. Video export needs video film');return;}
    var btn=videoBtn;
    btn.disabled=true;btn.textContent='Exporting…';
    var mmss=function(t){t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+('0'+t%60).slice(-2)};
    var vopts={fmt:TC_FORMATS[tcFmt],order:tcOrder,caption:capEl.value.trim(),title:tcTitleOf(card),dd:tcDDOf(card)};
    function deliver(blob){
      btn.disabled=false;btn.innerHTML='&#127909; Create Video';
      if(!blob){showToast('Video export failed');return;}
      try{window.__tcLastVideo=blob}catch(_){} // test hook — verification reads the produced blob
      var ext=(blob.type||'').indexOf('mp4')>=0?'mp4':'webm';
      var vname=((card.play||'play').replace(/[^a-zA-Z0-9]/g,'_'))+'_'+tcFmt.replace('v','')+'.'+ext;
      shareVideoFileNative(blob,vname,card.play||'Teaching card').then(function(ok){
        if(!ok){
          var a=document.createElement('a');a.download=vname;a.href=URL.createObjectURL(blob);a.click();
          showToast('Video saved (sharing not available here)');
        }
      });
    }
    function record(){
      btn.textContent='Recording…';
      vopts.onProgress=function(t,d){btn.textContent='Recording… '+mmss(t)+(isFinite(d)?' / '+mmss(d):'')};
      tcRecordVideo(card,vopts,deliver,function(err){btn.disabled=false;btn.innerHTML='&#127909; Create Video';showToast(err)});
    }
    if(!tcFastCapable()){record();return}
    tcFastExport(card,vopts,function(p){btn.textContent='Exporting… '+Math.min(99,Math.round(p*100))+'%'})
      .then(function(b){try{window.__tcExportPath='fast'}catch(_){}deliver(b)})
      .catch(function(e){try{window.__tcExportPath='record';console.warn('Fast export unavailable, recording instead:',e&&e.message)}catch(_){}record()});
  });

  function tcName(){return ((card.play||'play').replace(/[^a-zA-Z0-9]/g,'_'))+'_teaching.png';}
  document.getElementById('tcShare').addEventListener('click',function(){
    if(!_tcCanvas){showToast('Preview still building, one sec');return;}
    sharePngFileNative(_tcCanvas,tcName(),(card.play||'Teaching card')).then(function(ok){
      if(!ok)jbDownloadCanvas(_tcCanvas,tcName());
      else tcCleanup();
    });
  });
  document.getElementById('tcSave').addEventListener('click',function(){
    if(!_tcCanvas){showToast('Preview still building, one sec');return;}
    jbDownloadCanvas(_tcCanvas,tcName());
  });

  recompose(); // initial preview: diagram + labels/notes (film added when picked)
}

// Keyboard shortcuts
var clipboardCard=null;
var clipboardLine=null;
var clipboardTextBox=null;
document.addEventListener('keydown',function(e){
  // Skip if typing in an input
  var tag=e.target.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;

  // "/" jumps to the Library search box
  if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&document.getElementById('libPanel')){
    e.preventDefault();focusLibSearch();return;
  }

  var card=cards[activeIdx];

  // Cmd/Ctrl+Z: undo. Cmd/Ctrl+Shift+Z or Cmd/Ctrl+Y: redo.
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
    if(e.shiftKey){if(popRedo()){render()}}
    else if(popUndo()){render()}
    e.preventDefault();return;
  }
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='y'){
    if(popRedo()){render()}
    e.preventDefault();return;
  }

  // Escape: exit draw/eraser mode or deselect
  if(e.key==='Escape'){
    if(coachView){
      coachView=false;hideRadialTools();render();e.preventDefault();return;
    }
    if(lineMode&&currentStraightLine&&currentStraightLine.pts.length>=2){
      commitStraightLine();lineMode=false;render();e.preventDefault();return;
    }
    if(drawMode||eraserMode||textMode||shapeMode||lineMode||readMode){
      drawMode=false;eraserMode=false;textMode=false;readMode=false;shapeMode=false;lineMode=false;currentLine=null;currentShape=null;currentStraightLine=null;
      render();e.preventDefault();return;
    }
    if(selLine!==null||selTextBox!==null||selPlayer||selLabel){
      selLine=null;selTextBox=null;selPlayer=null;selLabel=null;
      render();e.preventDefault();return;
    }
  }

  // Delete/Backspace: delete selected line, text box, label, or player route
  if(e.key==='Delete'||e.key==='Backspace'){
    if(deleteSelected()){e.preventDefault();return;}
  }

  // Cmd/Ctrl+C: copy selected line, text box, or whole card
  if((e.metaKey||e.ctrlKey)&&e.key==='c'){
    var cpLines=getCurLines(card);
    var kbTBsCopy=getCurTB(card);
    if(selLine!==null&&cpLines[selLine]){
      clipboardLine=JSON.parse(JSON.stringify(cpLines[selLine]));
      clipboardCard=null;clipboardTextBox=null;
    } else if(selTextBox!==null&&kbTBsCopy[selTextBox]){
      clipboardTextBox=JSON.parse(JSON.stringify(kbTBsCopy[selTextBox]));
      clipboardCard=null;clipboardLine=null;
    } else {
      clipboardCard=JSON.parse(JSON.stringify(card));
      clipboardLine=null;clipboardTextBox=null;
    }
    e.preventDefault();return;
  }

  // Cmd/Ctrl+V: paste line, text box, or card
  if((e.metaKey||e.ctrlKey)&&e.key==='v'){
    pushUndo();
    if(clipboardLine){
      var nl=JSON.parse(JSON.stringify(clipboardLine));
      // Offset the pasted line slightly so it's visible
      for(var i=0;i<nl.pts.length;i++){nl.pts[i].x+=10;nl.pts[i].y+=10}
      var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
      card[lk].push(nl);
      selLine=card[lk].length-1;selPlayer=null;selTextBox=null;
      render();e.preventDefault();return;
    }
    if(clipboardTextBox){
      var nt=JSON.parse(JSON.stringify(clipboardTextBox));
      nt.x+=10;nt.y+=10;
      var pasteTBs=getCurTB(card);
      pasteTBs.push(nt);
      selTextBox=pasteTBs.length-1;selPlayer=null;selLine=null;
      render();e.preventDefault();return;
    }
    if(clipboardCard){
      var nc=JSON.parse(JSON.stringify(clipboardCard));
      nc.id=nid++;
      nc.play=nc.play?jbCopyName(nc.play,cards):nc.play;
      cards.splice(activeIdx+1,0,nc);
      activeIdx=activeIdx+1;
      selPlayer=null;selLine=null;selTextBox=null;
      render();e.preventDefault();return;
    }
  }
});


// ===== Coach-built concepts and coverages =====
// Concepts: the coach draws the routes (and line scheme) on one card and saves it. Each player is
// stored by role, not by letter: #1/#2/#3 to the strength (side with more receivers, counted
// outside-in), #1/#2 weak, the back, the QB and the line as play-side/back-side. Paths are kept
// relative to the player, with "outside" and "downfield" normalized, so the concept lands right on
// any formation, either direction, either view.
// Coverages: the coach draws zones and drop lines for the defense and saves them. Zones and drop
// targets are kept relative to the ball and the line of scrimmage (flipped with the strength), drops
// are tied to the defender they start at, and the card's play-sheet rules come along.
function jbOffRoles(card){
  var off=getCurOffPlayers(card),L={},R={},backs=[],ks=Object.keys(off);
  ks.forEach(function(k){var p=off[k];if(!p||SB_OL.indexOf(k)>=0||p.side==='ol'||p.side==='c'||p.side==='qb'||k==='QB')return;
    if(p.side==='rb'){backs.push(k);return}
    (p.x>=CX?R:L)[k]=p});
  var order=function(o){return Object.keys(o).sort(function(a,b){return Math.abs(o[b].x-CX)-Math.abs(o[a].x-CX)})};
  var r=order(R),l=order(L),strongR=r.length>=l.length,dir=strongR?1:-1;
  var S=strongR?r:l,W=strongR?l:r,m={};
  S.forEach(function(k,i){m['s'+(i+1)]=k});W.forEach(function(k,i){m['w'+(i+1)]=k});
  backs.sort(function(a,b){return Math.abs(off[a].x-CX)-Math.abs(off[b].x-CX)}).forEach(function(k,i){m[i?'rb'+(i+1):'rb']=k});
  if(off.QB)m.qb='QB';
  var olR={LT:dir>0?'bst':'pst',LG:dir>0?'bsg':'psg',C:'c',RG:dir>0?'psg':'bsg',RT:dir>0?'pst':'bst'};
  SB_OL.forEach(function(k){if(off[k])m['ol_'+olR[k]]=k});
  return {m:m,dir:dir,off:off};
}
function jbRoleSx(role,p,dir){return /^[sw]\d/.test(role)?(p.x>=CX?1:-1):dir}
function jbConceptFromCard(card,name){
  var R=jbOffRoles(card),U=sbOffUp(card)?1:-1,lk=getCurLinesKey(),lines=card[lk]||[],out={name:name,v:2,roles:{},tags:(card.tags||[]).slice()};
  Object.keys(R.m).forEach(function(role){var k=R.m[role],p=R.off[k];if(!p)return;var pts=card.routePts&&card.routePts[k];
    var br=lines.filter(function(ln){return ln.crFor==='o_'+k&&ln.pts});
    if(!(card.asgn&&card.asgn[k])&&!br.length)return;
    var sx=jbRoleSx(role,p,R.dir),T=function(q){return [Math.round((q.x-p.x)*sx*10)/10,Math.round((q.y-p.y)*U*10)/10]};
    var e={asgn:card.asgn[k]||'custom',pts:(pts||[]).map(T)};
    if(card.routeStyle&&card.routeStyle[k])e.style=JSON.parse(JSON.stringify(card.routeStyle[k]));
    if(card.routeSegStyle&&card.routeSegStyle[k])e.seg=JSON.parse(JSON.stringify(card.routeSegStyle[k]));
    if(card.routeCurves&&card.routeCurves[k]){e.curves={};Object.keys(card.routeCurves[k]).forEach(function(i){var c=card.routeCurves[k][i];if(c)e.curves[i]={a:c.a,b:c.b*sx*U}})}
    if(br.length)e.br=br.map(function(ln){var o=JSON.parse(JSON.stringify(ln));o.pts=ln.pts.map(T);delete o.crFor;return o});
    out.roles[role]=e});
  return Object.keys(out.roles).length?out:null;
}
function jbApplyConcept(card,c){
  if(!c)return;pushUndo();
  var R=jbOffRoles(card),U=sbOffUp(card)?1:-1,lk=getCurLinesKey(),put=0,miss=[];
  ['routePts','routeStyle','routeSegStyle','routeCurves','crSrc'].forEach(function(f){if(!card[f])card[f]={}});
  if(!card[lk])card[lk]=[];
  Object.keys(R.m).forEach(function(role){var k=R.m[role];if(role==='qb'&&!c.roles.qb)return;
    ['routePts','routeStyle','routeSegStyle','routeCurves','crSrc'].forEach(function(f){delete card[f][k]});delete card.asgn[k];
    card[lk]=card[lk].filter(function(ln){return ln.crFor!=='o_'+k})});
  Object.keys(c.roles).forEach(function(role){var k=R.m[role],e=c.roles[role];if(!k){miss.push(role);return}var p=R.off[k];
    var sx=jbRoleSx(role,p,R.dir),B=function(q){return {x:p.x+q[0]*sx,y:p.y+q[1]*U}};
    card.asgn[k]=e.asgn==='custom'||!ROUTES[e.asgn]?'custom':e.asgn;
    if(e.pts&&e.pts.length)card.routePts[k]=e.pts.map(B);
    if(e.style)card.routeStyle[k]=JSON.parse(JSON.stringify(e.style));
    if(e.seg)card.routeSegStyle[k]=JSON.parse(JSON.stringify(e.seg));
    if(e.curves){card.routeCurves[k]={};Object.keys(e.curves).forEach(function(i){card.routeCurves[k][i]={a:e.curves[i].a,b:e.curves[i].b*sx*U}})}
    (e.br||[]).forEach(function(b){var o=JSON.parse(JSON.stringify(b));o.pts=b.pts.map(B);o.crFor='o_'+k;if(o.branchOf)o.branchOf=o.branchOf.replace(/o_[A-Za-z0-9$]+$/,'o_'+k);card[lk].push(o)});
    put++});
  (c.tags||[]).forEach(function(t){if(!card.tags)card.tags=[];if(card.tags.indexOf(t)<0)card.tags.push(t)});
  if(!card.play)card.play=c.name;
  try{jbTrack('concept_applied',{custom:true,roles:put})}catch(_){}
  render();showToast(c.name+' on '+put+' player'+(put===1?'':'s')+(miss.length?'. This formation has no '+miss.map(function(r){return r.replace(/^s(\d)$/,'#$1 strong').replace(/^w(\d)$/,'#$1 weak').replace(/^ol_/,'').toUpperCase()}).join(', '):'')+'.');
}
// Coverage
function jbClearCoverage(card){var lk=getCurLinesKey();if(card[lk])card[lk]=card[lk].filter(function(l){return !l.cov})}
function jbCovFrame(card){
  var def=getCurDefPlayers(card)||{},off=getCurOffPlayers(card)||{},ks=Object.keys(def);if(!off.C||!ks.length)return null;
  var los=off.C.y,avg=0;ks.forEach(function(k){avg+=def[k].y});avg/=ks.length;
  return {def:def,los:los,up:avg<los?-1:1,dir:jbOffRoles(card).dir}
}
function jbCoverageFromCard(card,name){
  var F=jbCovFrame(card);if(!F)return null;var lines=getCurLines(card)||[],out={name:name,v:2,zones:[],drops:[],rules:{}};
  var X=function(x){return Math.round((x-CX)*F.dir*10)/10},D=function(y){return Math.round((y-F.los)*F.up*10)/10};
  lines.forEach(function(ln){
    if(ln.zone){out.zones.push({shape:ln.shape,lock:ln.lock||0,x1:X(ln.x1),x2:X(ln.x2),d1:D(ln.y1),d2:D(ln.y2),color:ln.color});return}
    if(ln.shape||!ln.pts||ln.pts.length<2||ln.crFor)return;
    var a=ln.pts[0],best=null,bd=18;Object.keys(F.def).forEach(function(k){var q=F.def[k],d=Math.hypot(q.x-a.x,q.y-a.y);if(d<bd){bd=d;best=k}});
    if(!best)return;var o=JSON.parse(JSON.stringify(ln));o.pts=ln.pts.slice(1).map(function(q){return [X(q.x),D(q.y)]});o.key=best;delete o.cov;out.drops.push(o)});
  var rows=card.sheetRows||[];rows.forEach(function(r){if(r&&r.pos&&r.a)out.rules[r.pos.trim().toUpperCase()]=r.a});
  return (out.zones.length||out.drops.length)?out:null;
}
function jbApplyCoverage(card,cv){
  if(!cv)return;pushUndo();jbClearCoverage(card);
  var F=jbCovFrame(card);if(!F){render();return}var lk=getCurLinesKey();if(!card[lk])card[lk]=[];
  var X=function(x){return CX+x*F.dir},Y=function(d){return F.los+d*F.up},miss=0;
  (cv.zones||[]).forEach(function(z){card[lk].push({shape:z.shape||'circle',zone:1,lock:z.lock||0,cov:1,x1:X(z.x1),x2:X(z.x2),y1:Y(z.d1),y2:Y(z.d2),color:z.color||'#3b82f6'})});
  (cv.drops||[]).forEach(function(d){var p=F.def[d.key];if(!p){miss++;return}var o=JSON.parse(JSON.stringify(d));delete o.key;o.cov=1;
    o.pts=[{x:p.x,y:p.y}].concat(d.pts.map(function(q){return {x:X(q[0]),y:Y(q[1])}}));card[lk].push(o)});
  card.covName=cv.name;card.covRules=cv.rules&&Object.keys(cv.rules).length?cv.rules:null;
  try{jbTrack('coverage_applied',{custom:true})}catch(_){}
  render();showToast(cv.name+' drawn'+(miss?'. '+miss+' drop'+(miss===1?'':'s')+' skipped: that defender isn’t in this front':'')+'.');
}

// ===== Keyboard and screen-reader access to the field =====
// Each player marker becomes a focusable button named by side, label and assignment. Enter or Space
// selects him (opening his menu, same as a click); the field letters themselves are hidden from
// screen readers so they aren't read twice. Arrow keys move between players.
var _jbA11yFocus=null;
function jbA11yField(){
  var svg=document.getElementById('fSvg');if(!svg)return;var card=cards[activeIdx];if(!card)return;
  svg.setAttribute('role','group');svg.setAttribute('aria-label','Field diagram'+(card.play?': '+card.play:'')+'. Tab to a player, Enter to edit him.');
  svg.querySelectorAll('text').forEach(function(t){t.setAttribute('aria-hidden','true')});
  var off={},def={};try{off=getCurOffPlayers(card)||{};def=getCurDefPlayers(card)||{}}catch(_){}
  var seen={};
  svg.querySelectorAll('[data-dp]').forEach(function(el){var dp=el.getAttribute('data-dp');if(!/^[od]_/.test(dp))return;
    if(seen[dp]){el.setAttribute('aria-hidden','true');return}seen[dp]=1;
    var isD=dp.charAt(0)==='d',k=dp.slice(2),p=(isD?def:off)[k]||{};
    var lab=(card.pn&&card.pn[k])||p.l||k,asg=isD?'':', '+playerAssignmentName(card,k);
    el.setAttribute('tabindex','0');el.setAttribute('role','button');el.setAttribute('focusable','true');
    el.setAttribute('aria-label',(isD?'Defense ':'Offense ')+lab+asg+(selPlayer===k&&selSide===(isD?'def':'off')?', selected':''));
    if(_jbA11yFocus===dp){try{el.focus({preventScroll:true})}catch(_){}}
  });
  _jbA11yFocus=null;
  if(!svg._jbKeys){svg._jbKeys=1;svg.addEventListener('keydown',function(e){
    var el=e.target.closest&&e.target.closest('[data-dp]');if(!el)return;var dp=el.getAttribute('data-dp');if(!/^[od]_/.test(dp))return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();selPlayer=dp.slice(2);selSide=dp.charAt(0)==='d'?'def':'off';selLabel=null;_jbA11yFocus=dp;render();return}
    if(/^Arrow(Left|Right|Up|Down)$/.test(e.key)&&!selPlayer){var all=[].slice.call(svg.querySelectorAll('[data-dp][tabindex="0"]'));var i=all.indexOf(el);if(i<0)return;e.preventDefault();
      var n=all[(i+(/Right|Down/.test(e.key)?1:all.length-1))%all.length];if(n)n.focus()}
  })}
  // Color swatches get names so they aren't announced as blank buttons
  var CN={'#cc0000':'Red','#0055cc':'Blue','#22862a':'Green','#d4a017':'Gold','#9333ea':'Purple','#ffffff':'White','#000000':'Black','#3b82f6':'Blue','#ef4444':'Red','#22c55e':'Green','#eab308':'Yellow','#f97316':'Orange','#a855f7':'Purple','#8b5cf6':'Purple','#6b7280':'Gray'};
  document.querySelectorAll('[data-pp-color],[data-zcolor],[data-zset],[data-color],.pp-color').forEach(function(b){var v=(b.getAttribute('data-pp-color')||b.getAttribute('data-zcolor')||b.getAttribute('data-zset')||b.getAttribute('data-color')||'').toLowerCase();
    var nm=v?(CN[v]||v):'No color';if(!b.getAttribute('aria-label'))b.setAttribute('aria-label',nm+' color');if(!b.title)b.title=nm})}

// ===== Situational call sheet =====
// One landscape page (11 x 8.5) of call lists by situation for the sideline: openers, each down and
// distance, red zone, goal line, backed up, 2-minute, 4th down and special teams. Calls are typed one
// per line, or filled from this file's cards by their down and distance and field zone. Saved per file.
// Offense and defense get their own sheet and sections. Highlighted boxes (hot) are the money downs.
var CS_SIDES={
  off:{title:'OFFENSIVE CALL SHEET',hot:/^3rd|Red Zone|Goal Line|2-Minute|4th|Shots/i,
    sections:['Openers','1st & 10','2nd & Long (7+)','2nd & Medium (4-6)','2nd & Short (1-3)','3rd & Long (7+)','3rd & Medium (4-6)','3rd & Short (1-3)','Red Zone','Goal Line','Backed Up','2-Minute','4th Down','Shots','Screens','RPO / Quick Game']},
  def:{title:'DEFENSIVE CALL SHEET',hot:/^3rd|Red Zone|Goal Line|2-Minute|4th|Pressures/i,
    sections:['Base Calls','1st & 10','2nd & Long (7+)','2nd & Short (1-3)','3rd & Long (7+)','3rd & Medium (4-6)','3rd & Short (1-3)','Red Zone','Goal Line','2-Minute','4th Down','Vs Trips','Vs Empty','Vs 2-Back (12/21)','Pressures','Sims / Change-ups']}
};
// ===== CALL SHEET: STYLED TEXT + EDIT ON THE PAGE =====
// Call sheet text carries the same style marks as the play sheet, but only the bracket kind
// (\u27e6b,i,u,c=1d4ed8,s=125\u27e7words\u27e6/\u27e7): stars and ## already mean things on these sheets.
// csRuns is forgiving: tags in any case, and a mark cut short by "fit to width" still draws.
function csRuns(t){var out=[],re=/\u27e6([^\u27e7]*)\u27e7/g,last=0,m,st=null;t=String(t==null?'':t);
  var push=function(s){if(s)out.push([s,st])};
  while((m=re.exec(t))){push(t.slice(last,m.index));last=re.lastIndex;
    if(m[1].trim()==='/')st=null;
    else{st={};m[1].split(',').forEach(function(k){k=k.trim().toLowerCase();if(k==='b'||k==='i'||k==='u')st[k]=1;else if(/^c=[0-9a-f]{6}$/.test(k))st.c='#'+k.slice(2);else if(/^s=\d{2,3}$/.test(k))st.s=Math.max(.5,Math.min(3,+k.slice(2)/100))})}}
  push(t.slice(last).replace(/\u27e6[^\u27e7]*$/,'').replace(/\u27e7/g,''));return out}
function csBare(t){return csRuns(t).map(function(r){return r[0]}).join('')}
// A page's drawing context: every fillText is recorded for the PDF text layer, and text that carries
// style marks is drawn run by run (measureText ignores the marks), so each layout's own drawing code
// stays as it is. Regions that can be edited on the page are collected in canvas._hits.
function csCtx(c){var x=c.getContext('2d'),texts=[],ft=x.fillText,mt=x.measureText;c._texts=texts;c._hits=[];
  var has=function(t){return t.indexOf('\u27e6')>=0||t.indexOf('\u27e7')>=0};
  var px=function(){return parseFloat((/(\d+(?:\.\d+)?)px/.exec(x.font)||[])[1])||16};
  var fnt=function(st,f0){var m=/(\d+(?:\.\d+)?)px/.exec(f0),sz=m?+m[1]:16,pre=m?f0.slice(0,m.index):'';
    return ((st.i||/italic/.test(pre))?'italic ':'')+psFont(sz*(st.s||1),!!st.b||/bold|[6-9]00/.test(pre))};
  var width=function(runs){var f0=x.font,w=0;runs.forEach(function(r){x.font=fnt(r[1]||{},f0);w+=mt.call(x,r[0]).width});x.font=f0;return w};
  x.measureText=function(t){t=String(t);return has(t)?{width:width(csRuns(t))}:mt.call(x,t)};
  x.fillText=function(t,a,b){t=String(t);var sz=px();
    if(!has(t)){try{if(t.trim())texts.push({t:t,x:a,y:b,s:sz,w:mt.call(x,t).width,al:x.textAlign,bl:x.textBaseline})}catch(_){}return ft.call(x,t,a,b)}
    var runs=csRuns(t),tw=width(runs),al=x.textAlign,f0=x.font,c0=x.fillStyle,bl=x.textBaseline,xx=al==='center'?a-tw/2:(al==='right'||al==='end')?a-tw:a;
    var plain=runs.map(function(r){return r[0]}).join('');if(plain.trim())texts.push({t:plain,x:xx,y:b,s:sz,w:tw,al:'left',bl:bl});
    x.textAlign='left';
    runs.forEach(function(r){var st=r[1]||{},rs=sz*(st.s||1);x.font=fnt(st,f0);x.fillStyle=st.c||c0;ft.call(x,r[0],xx,b);var rw=mt.call(x,r[0]).width;
      if(st.u)x.fillRect(xx,b+(bl==='top'?rs*1.02:bl==='middle'?rs*.5:rs*.12),rw,Math.max(1,rs*.07));xx+=rw});
    x.textAlign=al;x.font=f0;x.fillStyle=c0};
  return x}
function csHit(c,sel,x,y,w,h){if(c&&c._hits)c._hits.push({sel:sel,x:x,y:y,w:w,h:h})}
// The form's fields become formatted boxes (the input stays in the page, hidden, as the value).
var CS_RT_FIELDS='#csTitle,#csOpp,[data-csn],[data-csc],#cbLh,#cbRh,[data-cbt],[data-cbl],[data-cbr],[data-pgn],[data-pgc],[data-pgzn],[data-pgzc],#pgNotes,[data-pgsn],[data-pgsc],[data-pgcol],[data-pgband],#gpSub,#gpDate,[data-gpt],[data-gptag],[data-gpc],#gpHead,#gpRows';
function csRtFields(root){
  root.querySelectorAll(CS_RT_FIELDS).forEach(function(inp){
    if(inp._rt||inp.disabled)return;var area=inp.tagName==='TEXTAREA';
    var wrap=document.createElement('div');wrap.className='ps-rt1 cs-rt1'+(area?' ps-rt1-area':'')+(inp.classList.contains('gp-tag')?' cs-rt1-tag':'');
    inp.parentNode.insertBefore(wrap,inp);
    var lab=inp.getAttribute('aria-label')||(inp.closest('label')&&inp.closest('label').querySelector('span')?inp.closest('label').querySelector('span').textContent:'Text');
    wrap.innerHTML='<div class="ps-rt-ed" data-nostar="1" contenteditable="true" role="textbox"'+(area?' aria-multiline="true" style="min-height:'+(Math.max(2,+inp.getAttribute('rows')||3)*20+14)+'px"':'')+' aria-label="'+esc(lab)+'" data-ph="'+esc(inp.getAttribute('placeholder')||'')+'"></div>';
    wrap.appendChild(inp);inp.classList.add('ps-rt-src');inp.tabIndex=-1;inp.setAttribute('aria-hidden','true');
    var ed=wrap.querySelector('.ps-rt-ed');psRtAttach(ed,null,inp);inp._rt=ed;inp._rtv=inp.value;
    if(!area)ed.addEventListener('keydown',function(e){if(e.key==='Enter')e.preventDefault()});
    var lb=inp.closest('label');if(lb)lb.addEventListener('click',function(e){if(!wrap.contains(e.target)){e.preventDefault();ed.focus()}});
  });
}
function csRtSync(root){root.querySelectorAll('.ps-rt-src').forEach(function(inp){var ed=inp._rt;if(!ed||document.activeElement===ed)return;
  if(inp._rtv!==inp.value&&psRtText(ed)!==inp.value)ed.innerHTML=inp.value?psRtHtml(inp.value,true):'';inp._rtv=inp.value})}
// ===== TENDENCY REPORT =====
// Hidden for now. Opening the site once with ?tendency turns the menu entry on for that browser;
// ?tendency=off hides it again.
function jbTendencyOn(){try{var m=/[?&]tendency(?:=(\w+))?/.exec(location.search);if(m)localStorage.setItem('jbTendency',m[1]==='off'?'0':'1');return localStorage.getItem('jbTendency')==='1'}catch(_){return false}}
// A formation-by-formation scouting deck: the stats come from a table pasted out of an analytics tool
// (Cover Zero), the drawings from the cards in the open file. One landscape page per formation.
var TR_PASS='#1F4E79',TR_RUN='#C8781A',TR_G='#1E7B34',TR_R='#C0202A';
function trNorm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'')}
function trTokens(text){return String(text||'').replace(/\r/g,'').replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g,'$1/$2/$3').split(/\s+/).filter(Boolean)}
// Rows out of pasted text: a name, then count, freq %, direction L/M/R, then the numbers. Works whether
// the paste came through with tabs, one cell per line, or plain spaces. Pass / Run rows join the
// formation above them.
function trParseRows(text){
  var T=trTokens(text),rows=[],name=[],i=0;
  var isInt=function(t){return /^\d+$/.test(t||'')},isPct=function(t){return /^\d+(\.\d+)?%$/.test(t||'')},isDir=function(t){return /^\d+(\.\d+)?\/\d+(\.\d+)?\/\d+(\.\d+)?$/.test(t||'')};
  var start=function(k){return isInt(T[k])&&isPct(T[k+1])&&isDir(T[k+2])};
  while(i<T.length){
    if(start(i)){
      var nm=name.join(' '),hd=/^.*(?:confidence|isoexp|effex|yds\/play)\b\.?/i.exec(nm);if(hd)nm=nm.slice(hd[0].length);
      nm=nm.replace(/^[^A-Za-z0-9]+/,'').replace(/\s+/g,' ').trim();
      var r={name:nm,count:+T[i],freq:T[i+1],dir:T[i+2].split('/').map(function(v){return String(Math.round(+v))}).join(' / ')};i+=3;var nums=[];
      while(i<T.length&&/^(-?\d+(\.\d+)?%?|-|—|–|n\/a)$/i.test(T[i])&&!start(i)){nums.push(T[i]);i++}
      if(/^(low|medium|med|high)$/i.test(T[i]||'')){r.conf=T[i].toUpperCase().replace(/^MED$/,'MEDIUM');i++;if(/^confidence$/i.test(T[i]||''))i++}
      var e=-1;for(var k=nums.length-1;k>=0;k--){if(/%$/.test(nums[k])){e=k;break}}
      if(e>=2&&nums.length>=e+3){r.eff=nums[e];r.effEx=nums[e+1];r.isoExp=nums[e+2];r.exp=nums[e-1];r.yds=nums[e-2];var pre=nums.slice(0,e-2).filter(function(v){return /\d/.test(v)});if(pre.length>=2){r.passPct=parseFloat(pre[0]);r.runPct=parseFloat(pre[1])}}
      else if(nums.length>=7){r.passPct=parseFloat(nums[0]);r.runPct=parseFloat(nums[1]);r.yds=nums[2];r.exp=nums[3];r.eff=nums[4];r.effEx=nums[5];r.isoExp=nums[6]}
      else if(nums.length>=5){r.yds=nums[0];r.exp=nums[1];r.eff=nums[2];r.effEx=nums[3];r.isoExp=nums[4]}
      if(r.name)rows.push(r);name=[];
    }else{name.push(T[i]);i++}
  }
  return rows;
}
function trGroup(rows){
  var out=[],cur=null;
  rows.forEach(function(r){if(/^(pass|run)$/i.test(r.name)){if(cur){r.call=r.name.toUpperCase();cur.subs.push(r)}return}cur=r;r.subs=[];out.push(r)});
  out.forEach(function(f){var p=f.subs.filter(function(q){return q.call==='PASS'})[0],r=f.subs.filter(function(q){return q.call==='RUN'})[0];
    f.passN=p?p.count:null;f.runN=r?r.count:null;if(f.subs.length){if(p&&!r)f.runN=Math.max(0,f.count-p.count);if(r&&!p)f.passN=Math.max(0,f.count-r.count)}
    if(f.passPct==null||isNaN(f.passPct)){if(f.subs.length&&f.count){f.passPct=Math.round(f.passN/f.count*1000)/10;f.runPct=Math.round(f.runN/f.count*1000)/10}}
    if(f.passN==null&&f.passPct!=null)f.passN=Math.round(f.count*f.passPct/100);if(f.runN==null&&f.runPct!=null)f.runN=Math.round(f.count*f.runPct/100)});
  return out.filter(function(f){return f.count>0});
}
// Colour of a pasted cell: green, red or plain. Copying a table out of a web page carries each cell's colour.
function trColorCode(css){var m=/rgba?\(\s*(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(css||'');if(!m){var h=/#([0-9a-f]{6})\b/i.exec(css||'');if(!h)return '';var n=parseInt(h[1],16);m=[0,n>>16,(n>>8)&255,n&255]}
  var r=+m[1],g=+m[2],b=+m[3];if(g>r+35&&g>b+15)return 'g';if(r>g+60&&r>b+50)return 'r';return ''}
function trFromHtml(html){
  var doc;try{doc=new DOMParser().parseFromString(html,'text/html')}catch(_){return null}
  var trs=doc.querySelectorAll('tr');if(!trs.length)return null;var lines=[],colors={};
  var codeOf=function(el){var c='';[el].concat([].slice.call(el.querySelectorAll('*'))).forEach(function(n){if(c)return;var st=n.getAttribute('style')||'';var m=/(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(st),b=/background(?:-color)?\s*:\s*([^;]+)/i.exec(st);c=trColorCode(m&&m[1])||trColorCode(b&&b[1])||trColorCode(n.getAttribute('color')||'')});return c};
  [].forEach.call(trs,function(tr){var cells=[].slice.call(tr.querySelectorAll('th,td')),txt=cells.map(function(c){return c.textContent.replace(/\s+/g,' ').trim()});
    lines.push(txt.join('\t'));var rr=trParseRows(txt.join('\t'))[0];if(!rr)return;var cc={};
    ['isoExp','effEx','eff','exp'].forEach(function(k){for(var j=cells.length-1;j>=0;j--){if(txt[j]===rr[k]&&!cells[j]._used){cells[j]._used=1;cc[k]=codeOf(cells[j]);break}}});
    colors[trNorm(rr.name)+'|'+rr.count+'|'+rr.exp+'|'+rr.eff+'|'+rr.isoExp+'|'+lines.length]=cc});
  return {text:lines.join('\n'),colors:colors};
}
function trGet(){var g=games[activeGameIdx];if(!g.tendency)g.tendency={opp:'',sub:'',text:'',colors:{},plays:{},cards:{}};var t=g.tendency;t.colors=t.colors||{};t.plays=t.plays||{};t.cards=t.cards||{};return t}
function trColorsFor(T,r,seq){var want=trNorm(r.name)+'|'+r.count+'|'+r.exp+'|'+r.eff+'|'+r.isoExp+'|',best=null;Object.keys(T.colors).forEach(function(k){if(k.indexOf(want)===0&&(!best||Math.abs(+k.slice(want.length)-seq)<Math.abs(+best.slice(want.length)-seq)))best=k});return best?T.colors[best]:{}}
// The card that draws a formation: the coach's pick, else the card whose name matches best.
function trCardFor(T,f){var list=(games[activeGameIdx].cards||[]),pick=T.cards[trNorm(f.name)];
  if(pick==='none')return null;if(pick!=null){var hit=list.filter(function(c){return String(c.id)===String(pick)})[0];if(hit)return hit}
  var parts=String(f.name).split('/').map(trNorm).filter(Boolean),best=null,bs=0;
  list.forEach(function(c){var n=trNorm(String(c.play||'').replace(/^[^|]*\|/,''));if(!n)return;parts.forEach(function(p){var s=n===p?1000:(n.indexOf(p)>=0||p.indexOf(n)>=0)?500-Math.abs(n.length-p.length):0;if(s>bs){bs=s;best=c}})});
  return best}
function trPlays(text){var rows=trParseRows(text).filter(function(r){return !/^(pass|run)$/i.test(r.name)});
  if(rows.length)return rows.sort(function(a,b){return b.count-a.count}).map(function(r){return {n:r.name,c:r.count,eff:r.eff,exp:r.exp}});
  return String(text||'').split('\n').map(function(l){l=l.trim();if(!l)return null;var m=/^(.*?)[\s,x×(]+(\d+)\)?$/.exec(l);return m?{n:m[1].trim(),c:+m[2]}:{n:l,c:null}}).filter(Boolean)}
async function trRender(T,brand){
  var W=1650,H=1275,S=1.5,rowsAll=trParseRows(T.text),seq=0;rowsAll.forEach(function(r){r._seq=++seq});var F=trGroup(rowsAll),pages=[];
  var navy=(brand&&brand.on&&brand.color)||'#12233F',onNavy=jbOnColor(navy),lg=brand&&(brand.img||brand.juice);
  var team=((brand&&brand.on&&brand.name)||(typeof teamBranding!=='undefined'&&teamBranding&&teamBranding.teamName)||'').toUpperCase(),opp=String(T.opp||'').toUpperCase();
  var total=F.reduce(function(s,f){return s+f.count},0),title=(team?team+' vs ':'')+(T.opp||'Opponent')+' formation tendencies';
  var mk=function(){var c=document.createElement('canvas');c.width=W;c.height=H;var x=csCtx(c);c._title=csBare(title);x.fillStyle='#fff';x.fillRect(0,0,W,H);pages.push(c);return x};
  var tx=function(x,t,px,py,size,bold,color,align,base){x.font=psFont(size*S,bold);x.fillStyle=color;x.textAlign=align||'left';x.textBaseline=base||'alphabetic';x.fillText(String(t),px*S,py*S)};
  var col=function(code,dflt){return code==='g'?TR_G:code==='r'?TR_R:(dflt||'#1B2430')};
  // cover
  var x=mk();x.fillStyle=navy;x.fillRect(0,0,W,H);
  if(lg&&lg.width){try{var lr=Math.min(150*S/lg.height,260*S/lg.width);x.drawImage(lg,W/2-lg.width*lr/2,120*S,lg.width*lr,lg.height*lr)}catch(_){}}
  if(team)tx(x,team,550,372,46,true,onNavy,'center');
  x.globalAlpha=.6;tx(x,'VS.',550,410,17,true,onNavy,'center');x.globalAlpha=1;
  tx(x,opp||'OPPONENT',550,468,46,true,onNavy,'center');
  x.fillStyle=onNavy;x.globalAlpha=.35;x.fillRect(W/2-90*S,500*S,180*S,2);x.globalAlpha=.85;
  tx(x,String(T.sub||((opp||'OPPONENT')+' OFFENSIVE TENDENCIES')).toUpperCase().split('').join(' '),550,540,15,true,onNavy,'center');
  x.globalAlpha=.6;tx(x,'FORMATION BREAKDOWN  |  '+total+' PLAYS CHARTED  |  '+F.length+' FORMATION'+(F.length===1?'':'S'),550,790,11,false,onNavy,'center');x.globalAlpha=1;
  // one page per formation
  for(var fi=0;fi<F.length;fi++){var f=F[fi];x=mk();var C=pages[pages.length-1];C._form=f.name;
    x.fillStyle=navy;x.fillRect(0,0,W,56*S);
    psRunLine(x,String(f.name).toUpperCase(),33*S,29*S,620*S,{max:30*S,min:14*S,bold:true,color:onNavy});
    x.globalAlpha=.8;tx(x,f.count+' PLAY'+(f.count===1?'':'S')+'   |   '+f.freq+' OF SNAPS'+(f.conf?'   |   '+f.conf+' CONFIDENCE':''),1067,34,13,false,onNavy,'right');x.globalAlpha=1;
    var lab=function(t,px,py,al){tx(x,t,px,py,9.5,true,'#5A6B80',al)};
    lab('PASS / RUN SPLIT',33,77);
    var bx=33,bw=439,by=88,bh=29,pp=Math.max(0,Math.min(100,f.passPct==null?0:f.passPct)),rp=Math.max(0,Math.min(100,f.runPct==null?100-pp:f.runPct)),pw2=bw*pp/((pp+rp)||1);
    x.fillStyle=TR_PASS;x.fillRect(bx*S,by*S,pw2*S,bh*S);x.fillStyle=TR_RUN;x.fillRect((bx+pw2)*S,by*S,(bw-pw2)*S,bh*S);
    if(pw2>95)tx(x,'PASS  '+pp.toFixed(1)+'%',bx+10,by+19.5,12.5,true,'#fff');if(bw-pw2>95)tx(x,'RUN  '+rp.toFixed(1)+'%',bx+pw2+10,by+19.5,12.5,true,'#fff');
    x.fillStyle=TR_PASS;x.fillRect(33*S,128*S,10*S,10*S);tx(x,'PASS  '+pp.toFixed(1)+'%'+(f.passN!=null?'  ('+f.passN+')':''),50,137,10.5,true,'#1B2430');
    x.fillStyle=TR_RUN;x.fillRect(203*S,128*S,10*S,10*S);tx(x,'RUN  '+rp.toFixed(1)+'%'+(f.runN!=null?'  ('+f.runN+')':''),220,137,10.5,true,'#1B2430');
    lab('PLAY DIRECTION   L / M / R',33,172);tx(x,f.dir,33,199,21,true,'#1B2430');lab('YARDS / PLAY',300,172);tx(x,f.yds==null?'-':f.yds,300,199,21,true,'#1B2430');
    var fc=trColorsFor(T,f,f._seq),tiles=[['EFFICIENCY',f.eff,fc.eff,'success rate'],['EXPLOSIVE  (Exp)',f.exp,fc.exp,'explosive index'],['EFF + EXP',f.effEx,fc.effEx,'combined'],['ISO EXPLOSIVE',f.isoExp,fc.isoExp,'isolated']],tw=134,tg=10.3,t0=500;
    tiles.forEach(function(t,k){var px=t0+k*(tw+tg);x.fillStyle='#EEF1F5';x.fillRect(px*S,77*S,tw*S,104*S);x.strokeStyle='#C9D2DD';x.lineWidth=1;x.strokeRect(px*S+.5,77*S+.5,tw*S-1,104*S-1);
      tx(x,t[0],px+tw/2,97,9,true,'#5A6B80','center');tx(x,t[1]==null?'-':t[1],px+tw/2,144,33,true,col(t[2]),'center');tx(x,t[3],px+tw/2,163,8,false,'#8A97A6','center')});
    var cols=[['CALL',33,'left'],['N',160,'center'],['FREQ',244,'right'],['DIR  L/M/R',403,'right'],['YDS/PLAY',536,'right'],['EXP',666,'right'],['EFF',786,'right'],['EFFEX',922,'right'],['ISOEXP',1067,'right']],ty=233;
    cols.forEach(function(c){lab(c[0],c[1],ty,c[2])});x.fillStyle='#C9D2DD';x.fillRect(33*S,(ty+8)*S,1034*S,1.5);
    var subs=f.subs.slice(0,3);
    subs.forEach(function(q,k){var ry=ty+29+k*30,qc=trColorsFor(T,q,q._seq);if(k%2===0){x.fillStyle='#F5F8FB';x.fillRect(33*S,(ry-18)*S,1034*S,27*S)}
      x.fillStyle=q.call==='PASS'?TR_PASS:TR_RUN;x.fillRect(33*S,(ry-14)*S,5*S,19*S);
      tx(x,q.call,50,ry,13.5,true,'#1B2430');tx(x,q.count,160,ry,13,false,'#1B2430','center');tx(x,q.freq,244,ry,13,false,'#1B2430','right');tx(x,q.dir,403,ry,13,false,'#1B2430','right');tx(x,q.yds==null?'-':q.yds,536,ry,13,true,'#1B2430','right');
      tx(x,q.exp==null?'-':q.exp,666,ry,13,true,col(qc.exp),'right');tx(x,q.eff==null?'-':q.eff,786,ry,13,true,col(qc.eff),'right');tx(x,q.effEx==null?'-':q.effEx,922,ry,13,true,col(qc.effEx),'right');tx(x,q.isoExp==null?'-':q.isoExp,1067,ry,13,true,col(qc.isoExp),'right')});
    var dy=(ty+22+Math.max(1,subs.length)*30);x.fillStyle=navy;x.fillRect(0,dy*S,W,2*S);dy+=12;
    // favourite plays down the right, drawing fills the rest
    var plays=trPlays(T.plays[trNorm(f.name)]||'').slice(0,10),pwid=plays.length?270:0,ax=24,aw=1100-48-pwid-(pwid?14:0),ah=850-dy-14;
    if(plays.length){var px0=1100-24-pwid;x.fillStyle='#EEF1F5';x.fillRect(px0*S,dy*S,pwid*S,ah*S);x.fillStyle=navy;x.fillRect(px0*S,dy*S,pwid*S,30*S);tx(x,'FAVORITE PLAYS',px0+12,dy+20,12,true,onNavy);
      plays.forEach(function(p,k){var py=dy+56+k*Math.min(34,(ah-50)/plays.length);psRunLine(x,(k+1)+'.  '+p.n,(px0+12)*S,(py-5)*S,(pwid-70)*S,{max:14*S,min:9*S,bold:true,color:'#1B2430'});
        if(p.c!=null)tx(x,'×'+p.c,px0+pwid-12,py,14,true,navy==='#12233F'?TR_PASS:'#1B2430','right');
        if(p.eff||p.exp)tx(x,[p.eff?'Eff '+p.eff:'',p.exp?'Exp '+p.exp:''].filter(Boolean).join('   '),px0+12,py+13,8.5,false,'#5A6B80')})}
    var card=trCardFor(T,f);C._card=card?card.id:null;
    if(card){try{var cr=psCrop(card),k2=Math.min(aw/cr.w,ah/cr.h),dw=cr.w*k2,dh=cr.h*k2,cv2=await svgToCanvas(psCardSVG(card,cr.x+' '+cr.y+' '+cr.w+' '+cr.h,Math.round(dw*S*1.5),Math.round(dh*S*1.5)),Math.round(dw*S*1.5),Math.round(dh*S*1.5));
        x.drawImage(cv2,(ax+(aw-dw)/2)*S,(dy+(ah-dh)/2)*S,dw*S,dh*S)}catch(_){card=null}}
    if(!card){x.strokeStyle='#C9D2DD';x.lineWidth=2;x.setLineDash([10,8]);x.strokeRect(ax*S,dy*S,aw*S,ah*S);x.setLineDash([]);tx(x,'No card named '+f.name+' in this file',ax+aw/2,dy+ah/2,15,true,'#8A97A6','center');tx(x,'Draw the formation on a card, name it '+f.name+', and it shows here.',ax+aw/2,dy+ah/2+24,11,false,'#8A97A6','center')}
  }
  pages._forms=F;return pages;
}
function trOpen(){
  syncActiveFile();var T=trGet(),old=document.getElementById('trOv');if(old)old.remove();if(!T.opp)T.opp=String(gameTitle||'').replace(/^.*\bvs\.?\s+/i,'');
  var ov=document.createElement('div');ov.id='trOv';ov.className='tr-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Tendency report');
  ov.innerHTML='<div class="tr-card"><div class="tr-top"><h2>Tendency report</h2><span class="tr-sub">One page per formation: the stats you paste, on top of the formation drawn on your card.</span><button class="tr-x" data-tr="close" aria-label="Close">&times;</button></div>'+
    '<div class="tr-body"><div class="tr-left"><div class="tr-row"><label><span>Opponent</span><input id="trOpp" value="'+esc(T.opp||'')+'" placeholder="Timpview"/></label><label><span>Subtitle</span><input id="trSub" value="'+esc(T.sub||'')+'" placeholder="Opponent offensive tendencies"/></label></div>'+
    jbBrandPickerHTML('sheet')+
    '<label class="tr-lab"><span>Formation table</span><textarea id="trText" rows="7" placeholder="In Cover Zero, open every formation so the Pass and Run rows show, select the whole table, copy, and paste it here." spellcheck="false">'+esc(T.text||'')+'</textarea></label>'+
    '<p class="tr-msg" id="trRead" role="status"></p><div id="trForms"></div></div>'+
    '<div class="tr-right"><div class="tr-nav"><button data-tr="prev" aria-label="Previous page">&larr;</button><span id="trPg"></span><button data-tr="next" aria-label="Next page">&rarr;</button></div><canvas id="trCv"></canvas><div class="tr-dl"><button class="tr-pri" data-tr="pdf">Download PDF</button><button data-tr="png">PNG of this page</button></div><div class="tr-msg" id="trMsg"></div></div></div></div>';
  document.body.appendChild(ov);
  var cv=ov.querySelector('#trCv'),pg=0,pages=[],t=null,brand=null,gen=0;
  var forms=function(F){var list=(games[activeGameIdx].cards||[]),h='';
    F.forEach(function(f,i){var k=trNorm(f.name),auto=trCardFor({cards:{}},f),pick=T.cards[k];
      h+='<div class="tr-form" data-f="'+i+'"><div class="tr-form-h"><b>'+esc(f.name)+'</b><span>'+f.count+' play'+(f.count===1?'':'s')+' &middot; '+esc(f.freq)+'</span><button class="tr-go" data-tr="go" data-i="'+i+'">View page</button></div>'+
        '<label><span>Drawing</span><select data-trc="'+esc(k)+'" aria-label="Card for '+esc(f.name)+'"><option value="">'+(auto?'Auto: '+esc(auto.play||'card'):'Auto: no card matches')+'</option>'+list.map(function(c,ci){return '<option value="'+esc(String(c.id))+'"'+(String(pick)===String(c.id)?' selected':'')+'>#'+(ci+1)+' '+esc(c.play||'Untitled')+'</option>'}).join('')+'<option value="none"'+(pick==='none'?' selected':'')+'>No drawing</option></select></label>'+
        '<label><span>Favorite plays</span><textarea data-trp="'+esc(k)+'" rows="2" placeholder="Paste this formation&rsquo;s play table from Cover Zero, or type one play per line (Inside Zone 4)." aria-label="Favorite plays from '+esc(f.name)+'">'+esc(T.plays[k]||'')+'</textarea></label></div>'});
    ov.querySelector('#trForms').innerHTML=h};
  var show=function(){if(!pages.length)return;pg=Math.max(0,Math.min(pg,pages.length-1));var c=pages[pg];cv.width=c.width;cv.height=c.height;cv.getContext('2d').drawImage(c,0,0);ov.querySelector('#trPg').textContent='Page '+(pg+1)+' of '+pages.length};
  var paint=async function(rebuild){var my=++gen;if(!brand)brand=await jbBrandFor('sheet');var p=await trRender(T,brand);if(my!==gen)return;pages=p;var F=p._forms;
    if(rebuild)forms(F);
    var noCard=p.filter(function(c){return c._form&&c._card==null&&T.cards[trNorm(c._form)]!=='none'}).length,anyC=function(r){var c=trColorsFor(T,r,r._seq);return !!(c.exp||c.eff||c.effEx||c.isoExp)},hasCol=F.some(function(f){return anyC(f)||f.subs.some(anyC)});
    ov.querySelector('#trRead').textContent=!T.text.trim()?'':!F.length?'I could not find any formation rows in that. Each row needs a name, a count, a frequency % and a direction like 50 / 0 / 50.':
      'Read '+F.length+' formation'+(F.length===1?'':'s')+', '+F.reduce(function(s,f){return s+f.count},0)+' plays.'+(F.some(function(f){return !f.subs.length})?' Some have no Pass / Run rows: open each formation in Cover Zero before you copy.':'')+(hasCol?'':' No green or red came through with the paste, so the numbers print black.')+(noCard?' '+noCard+' formation'+(noCard===1?' has':'s have')+' no matching card.':'');
    show()};
  var save=function(){T.opp=ov.querySelector('#trOpp').value;T.sub=ov.querySelector('#trSub').value;T.text=ov.querySelector('#trText').value;
    ov.querySelectorAll('[data-trp]').forEach(function(e){var k=e.getAttribute('data-trp');if(e.value.trim())T.plays[k]=e.value;else delete T.plays[k]});
    games[activeGameIdx].updatedAt=Date.now();autoSave()};
  ov.querySelector('#trText').addEventListener('paste',function(e){var cd=e.clipboardData;if(!cd)return;var html=cd.getData('text/html'),got=html&&/<tr[\s>]/i.test(html)?trFromHtml(html):null;
    if(got&&trParseRows(got.text).length){e.preventDefault();this.value=got.text;T.colors=got.colors;save();pg=1;paint(true)}});
  ov.addEventListener('input',function(e){e.stopPropagation();var isText=e.target.id==='trText';clearTimeout(t);t=setTimeout(function(){save();paint(isText)},isText?350:250)});
  ov.addEventListener('change',function(e){var s=e.target.closest&&e.target.closest('[data-trc]');if(s){var k=s.getAttribute('data-trc');if(s.value)T.cards[k]=s.value;else delete T.cards[k];save();paint(false)}});
  ov.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape')close()});
  var close=function(){save();ov.remove()};
  ov.addEventListener('click',async function(e){if(e.target===ov){close();return}
    if(e.target.closest('.jb-bp')){setTimeout(function(){brand=null;paint(false)},60);return}
    var b=e.target.closest('[data-tr]');if(!b)return;var a=b.getAttribute('data-tr'),msg=ov.querySelector('#trMsg');
    if(a==='close')close();else if(a==='prev'){pg--;show()}else if(a==='next'){pg++;show()}
    else if(a==='go'){pg=+b.getAttribute('data-i')+1;show()}
    else if(a==='pdf'||a==='png'){save();if(!pages._forms||!pages._forms.length){msg.textContent='Paste the formation table first.';return}
      msg.textContent='Building…';var nm=psFileName((T.opp||'Opponent')+'_Formation_Tendencies');
      if(a==='png')await jbDownloadCanvas(pages[pg],nm+'_p'+(pg+1)+'.png');else psDownload(psPDF(pages.map(function(pc){var j=psJpeg(pc);j.pw=792;j.ph=612;return j})),nm+'.pdf');
      msg.textContent='';try{jbTrack('tendency_report_export',{kind:a,formations:pages._forms.length})}catch(_){}}});
  paint(true);try{jbTrack('tendency_report_opened')}catch(_){}
}
function csGet(side){var g=games[activeGameIdx];if(!g.callSheets)g.callSheets={};
  if(g.callSheet&&!g.callSheets.off){g.callSheets.off=g.callSheet;if(!g.callSheet.title||g.callSheet.title==='CALL SHEET')g.callSheet.title=CS_SIDES.off.title}delete g.callSheet;
  if(!g.callSheets[side])g.callSheets[side]={title:CS_SIDES[side].title,opp:gameTitle||'',sections:CS_SIDES[side].sections.map(function(n){return {n:n,calls:''}})};
  return g.callSheets[side]}
// Sort a call into a section from its tag, down and distance, field zone or pressure type.
function csSectionFor(side,t,dd,zone,type){
  var x=(String(t||'')+' '+String(dd||'')).toLowerCase(),d=pkDD(dd);
  if(zone==='rz'||/red ?zone|\brz\b/.test(x))return 'Red Zone';if(zone==='gl'||/goal ?line|\bgl\b/.test(x))return 'Goal Line';
  if(side==='off'&&(zone==='bu'||/backed/.test(x)))return 'Backed Up';
  if(/2[- ]?min|two[- ]min/.test(x))return '2-Minute';if(/4th|fourth/.test(x)||(d&&d.down===4))return '4th Down';
  if(side==='def'){if(/trips|3x1/.test(x))return 'Vs Trips';if(/empty/.test(x))return 'Vs Empty';if(/12 ?p|21 ?p|2[- ]back|two back/.test(x))return 'Vs 2-Back (12/21)'}
  else{if(/shot/.test(x))return 'Shots';if(/screen/.test(x)||/screen/i.test(type||''))return 'Screens';if(/rpo|quick/.test(x)||/rpo/i.test(type||''))return 'RPO / Quick Game';if(/open/.test(x))return 'Openers'}
  if(d){if(d.down===1)return '1st & 10';var dist=d.dist==='short'?'Short (1-3)':d.dist==='med'?'Medium (4-6)':'Long (7+)';
    if(side==='def'&&d.down===2&&d.dist==='med')dist='Long (7+)';return pkOrd(d.down)+' & '+dist}
  var m=/(1st|2nd|3rd)\s*(?:&|and)?\s*(long|med|short)?/.exec(x);
  if(m){if(m[1]==='1st')return '1st & 10';var ds=m[2]==='short'?'Short (1-3)':m[2]==='med'?'Medium (4-6)':'Long (7+)';if(side==='def'&&m[1]==='2nd'&&ds==='Medium (4-6)')ds='Long (7+)';return m[1]+' & '+ds}
  if(side==='def'){if(/blitz|pressure/i.test(type||'')||/pressure|blitz/.test(x))return 'Pressures';if(/sim|twist/i.test(type||''))return 'Sims / Change-ups';if(/base/i.test(type||'')||/base/.test(x))return 'Base Calls'}
  return '';
}
// scope: '' fills from every Playbook call, a tag fills only from calls that carry that tag.
async function csAutoFill(cs,side,scope){scope=String(scope||'').trim().toLowerCase();
  var n=0,add=function(name,t){var sec=cs.sections.filter(function(x){return csBare(x.n)===name})[0];if(!sec||!t)return;var L=sec.calls?sec.calls.split('\n'):[];if(L.indexOf(t)<0){L.push(t);n++}sec.calls=L.filter(Boolean).join('\n')};
  if(side==='off')(games[activeGameIdx].cards||[]).forEach(function(c){var nm=(c.play||'').trim();if(!nm)return;
    (c.tags&&c.tags.length?c.tags:['']).forEach(function(t){add(csSectionFor('off',t,c.dd,c.fieldZone),nm)});
    if(!pkDD(c.dd)&&!c.fieldZone)add(csSectionFor('off','',c.dd,''),nm)});
  try{var pb=window.JBPlaybook&&window.JBPlaybook.callsFor?await window.JBPlaybook.callsFor(side):[];
    pb.forEach(function(c){var tags=String(c.tag||'').split(/[,;]/);
      if(scope&&tags.map(function(t){return t.trim().toLowerCase()}).indexOf(scope)<0)return;
      tags.forEach(function(t){var sec=csSectionFor(side,t,'','',c.type);if(sec)add(sec,c.name)});
      if(side==='def'&&/blitz/i.test(c.type||''))add('Pressures',c.name);if(side==='def'&&/sim|twist/i.test(c.type||''))add('Sims / Change-ups',c.name)})}catch(_){}
  return n;
}
async function csRender(cs,brand){
  var W=1650,H=1275,c=document.createElement('canvas');c.width=W;c.height=H;var x=csCtx(c);
  var ink=(brand&&brand.on&&brand.color)||'#161614',m=30,bar=78;
  x.fillStyle='#fff';x.fillRect(0,0,W,H);
  x.fillStyle=ink;x.fillRect(m,m,W-2*m,bar);
  x.fillStyle=(brand&&brand.ink)||'#fff';x.textBaseline='middle';x.textAlign='left';x.font=psFont(40,true);x.fillText(cs.title||'CALL SHEET',m+20,m+bar/2+2);
  csHit(c,'#csTitle',m,m,(W-2*m)*.58,bar);csHit(c,'#csOpp',m+(W-2*m)*.58,m,(W-2*m)*.42,bar);
  x.textAlign='right';x.font=psFont(28,true);var lg=brand&&(brand.img||brand.juice);x.fillText((cs.opp?'VS '+cs.opp.toUpperCase():''),W-m-(lg?bar+30:20),m+bar/2+2);
  if(lg&&lg.width){try{var r=Math.min((bar-14)/lg.height,(bar*1.6)/lg.width);x.drawImage(lg,W-m-10-lg.width*r,m+(bar-lg.height*r)/2,lg.width*r,lg.height*r)}catch(_){}}
  var secs=cs.sections.filter(function(sc){return sc.n.trim()}),cols=4,rows=Math.ceil(secs.length/cols),g=10,top=m+bar+g;
  var bw=(W-2*m-g*(cols-1))/cols,bh=(H-top-m-g*(rows-1))/rows;
  var hotRe=(CS_SIDES[cs.side||'off']||CS_SIDES.off).hot,over=[];
  secs.forEach(function(sc,i){var cx=m+(i%cols)*(bw+g),cy=top+Math.floor(i/cols)*(bh+g),hot=hotRe.test(sc.n);
    x.strokeStyle='#161614';x.lineWidth=2;x.strokeRect(cx,cy,bw,bh);
    var oi=cs.sections.indexOf(sc);csHit(c,'[data-csn="'+oi+'"]',cx,cy,bw,36);csHit(c,'[data-csc="'+oi+'"]',cx,cy+36,bw,bh-36);
    // Money-down boxes. A team color fills the header. The Juice Box brand keeps the header dark and
    // marks it with a purple stripe and underline, so purple stays an accent.
    var teamCol=brand&&brand.on&&brand.color?brand.color:'',stripe=hot&&!teamCol;
    x.fillStyle=hot&&teamCol?teamCol:'#161614';x.fillRect(cx,cy,bw,34);
    if(stripe){x.fillStyle='#8b5cf6';x.fillRect(cx,cy,10,34);x.fillRect(cx,cy+34,bw,4)}
    x.fillStyle=hot&&teamCol?jbOnColor(teamCol):'#fff';x.font=psFont(21,true);x.textAlign='left';x.textBaseline='middle';x.fillText(sc.n.toUpperCase(),cx+(stripe?20:10),cy+18);
    var L=(sc.calls||'').split('\n').map(function(t){return t.trim()}).filter(Boolean),fs=22,lh;
    for(;fs>12;fs--){if(L.length*fs*1.28<=bh-46)break}
    lh=fs*1.28;var cap=Math.max(1,Math.floor((bh-42)/lh)),cut=L.length>cap?L.length-(cap-1):0;
    // More calls than the box holds: print what fits and say how many are missing, on the page itself.
    if(cut){over.push({i:cs.sections.indexOf(sc),n:sc.n,total:L.length,shown:cap-1,cut:cut});
      x.font=psFont(fs,true);x.fillStyle='#b91c1c';x.textBaseline='top';x.fillText('+ '+cut+' more not shown',cx+10,cy+42+(cap-1)*lh);L=L.slice(0,cap-1)}
    x.font=psFont(fs,false);x.fillStyle='#111';x.textBaseline='top';
    L.forEach(function(t,j){var yy=cy+42+j*lh;if(yy+lh>cy+bh)return;var tt=t;while(x.measureText(tt).width>bw-20&&tt.length>3)tt=tt.slice(0,-2);if(tt!==t)tt=tt.slice(0,-1)+'…';
      x.fillStyle='#8a8a85';x.font=psFont(fs,true);x.fillText(String(j+1),cx+10,yy);x.fillStyle='#111';x.font=psFont(fs,false);x.fillText(tt,cx+10+fs*1.4,yy)});
    if(!L.length){x.strokeStyle='#d6d6d0';x.lineWidth=1;for(var yy=cy+64;yy<cy+bh-6;yy+=28){x.beginPath();x.moveTo(cx+10,yy);x.lineTo(cx+bw-10,yy);x.stroke()}}
  });
  c._over=over;c._title=csBare((cs.title||'Call sheet')+(cs.opp?' vs '+cs.opp:''));return c;
}
function csOverText(over){return over.map(function(o){return o.n+' has '+o.total+' calls and '+o.shown+' fit'}).join('. ')+'.'}
function csOpen(side){
  if(!side){try{side=localStorage.getItem('jbCsSide')}catch(_){}if(side!=='off'&&side!=='def')side=viewPerspective==='def'?'def':'off'}
  try{localStorage.setItem('jbCsSide',side)}catch(_){}
  var cs=csGet(side),old=document.getElementById('csOv');if(old)old.remove();cs.side=side;
  var GP=side==='def'&&cs.style==='gp',PG=cs.style==='pers',CB=cs.style==='bands';if(GP&&!cs.gp)cs.gp=gpDefault();if(PG&&!cs.pers)cs.pers=pgDefault(side);if(CB&&!cs.bands)cs.bands=cbDefault(side);
  if(GP&&cs.gp.keys===GP_KEYS_OLD&&!Object.keys(cs.gp.boxes).some(function(k){return k!=='fav'&&(cs.gp.boxes[k].c||'').trim()})&&!/^[^#\n]/m.test(cs.gp.boxes.fav.c||''))cs.gp.keys=GP_KEYS_DEFAULT;
  var ov=document.createElement('div');ov.id='csOv';ov.className='cs-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Call sheet');
  var secHTML=function(){return cs.sections.map(function(sc,i){var n=(sc.calls||'').split('\n').filter(function(t){return t.trim()}).length;
    return '<div class="cs-sec"><div class="cs-sec-h"><input data-csn="'+i+'" value="'+esc(sc.n)+'" aria-label="Section name"/><span>'+n+'</span></div><textarea data-csc="'+i+'" rows="4" placeholder="One call per line" aria-label="'+esc(sc.n)+' calls">'+esc(sc.calls||'')+'</textarea></div>'}).join('')};
  ov.innerHTML='<div class="cs-card"><div class="cs-top"><h2>Call sheet</h2><div class="cs-side" role="tablist" aria-label="Offense or defense"><button role="tab" aria-selected="'+(side==='off')+'" class="'+(side==='off'?'on':'')+'" data-cs="side" data-v="off">Offense</button><button role="tab" aria-selected="'+(side==='def')+'" class="'+(side==='def'?'on':'')+'" data-cs="side" data-v="def">Defense</button></div>'+'<div class="cs-side" role="tablist" aria-label="Layout"><button role="tab" aria-selected="'+(!GP&&!PG&&!CB)+'" class="'+(!GP&&!PG&&!CB?'on':'')+'" data-cs="style" data-v="grid">By situation</button><button role="tab" aria-selected="'+PG+'" class="'+(PG?'on':'')+'" data-cs="style" data-v="pers">By personnel</button><button role="tab" aria-selected="'+CB+'" class="'+(CB?'on':'')+'" data-cs="style" data-v="bands">Color bands</button>'+(side==='def'?'<button role="tab" aria-selected="'+GP+'" class="'+(GP?'on':'')+'" data-cs="style" data-v="gp">Game plan (2 pages)</button>':'')+'</div><span class="cs-sub">'+(CB?'Color-coded sections with a left and a right list. Adds pages as it fills.':GP?'Two pages, color-coded by coverage, saved with this file.':PG?'Two pages: personnel by down and distance, then red zone and situations.':'One page for the sideline, saved with this file.')+'</span><button class="cs-x" data-cs="close" aria-label="Close">&times;</button></div>'+
    '<div class="cs-body"><div class="cs-left"><div class="cs-row"><label><span>Title</span><input id="csTitle" value="'+esc(cs.title||'')+'"/></label><label><span>Opponent</span><input id="csOpp" value="'+esc(cs.opp||'')+'"/></label></div>'+
    (GP||CB?'':'<div class="cs-row cs-scope"><label><span>Fill from</span><select id="csScope" aria-label="Which Playbook calls to fill from"><option value="">Every '+(side==='off'?'offensive':'defensive')+' Playbook call</option></select></label></div>')+
    '<div class="cs-row cs-acts">'+(CB?'':'<button data-cs="fill">'+(side==='off'?'Fill from this file&rsquo;s cards and your offensive Playbook':'Fill from your defensive Playbook')+'</button>')+'<button data-cs="clear">Clear calls</button></div>'+
    (GP?'':'<div class="cs-over" id="csOver" role="alert" hidden></div>')+
    (CB?'<div id="csSecs">'+cbEditorHTML(cs)+'</div>':GP?'<div id="csSecs">'+gpEditorHTML(cs)+'</div>':PG?'<div id="csSecs">'+pgEditorHTML(cs)+'</div>':'<div class="cs-secs" id="csSecs">'+secHTML()+'</div>')+'</div>'+
    '<div class="cs-right"><div class="cs-pages"><canvas id="csCv"></canvas>'+(GP||PG||CB?'<canvas id="csCv2"></canvas>':'')+'</div><div class="cs-dl"><button class="cs-pri" data-cs="pdf">Download PDF</button><button data-cs="png">PNG</button></div><div class="cs-msg" id="csMsg"></div></div></div></div>';
  document.body.appendChild(ov);
  var cv=ov.querySelector('#csCv'),t=null,brand=null;
  var paint=async function(){await paint0();csRtFields(ov);csRtSync(ov);inlPlace()};
  var paint0=async function(){if(!brand)brand=await jbBrandFor('sheet');
    if(GP){var pg=await gpRender(cs,brand);[cv,ov.querySelector('#csCv2')].forEach(function(cc,i){if(cc&&pg[i]){cc.width=pg[i].width;cc.height=pg[i].height;cc.getContext('2d').drawImage(pg[i],0,0);cc._hits=pg[i]._hits||[]}});return}
    var pp=PG?await pgRender(cs,brand):CB?cbRender(cs,brand):null,c=pp?pp[0]:await csRender(cs,brand);cv.width=c.width;cv.height=c.height;cv.getContext('2d').drawImage(c,0,0);cv._hits=c._hits||[];overNow=c._over||[];
    if(pp){var c2=ov.querySelector('#csCv2');if(c2){c2.style.display=pp[1]?'':'none';c2._hits=pp[1]?pp[1]._hits||[]:[];if(pp[1]){c2.width=pp[1].width;c2.height=pp[1].height;c2.getContext('2d').drawImage(pp[1],0,0)}}
      if(CB){var pm=ov.querySelector('#csMsg');if(pm&&!/Building/.test(pm.textContent))pm.textContent=pp.length>2?'This sheet is '+pp.length+' pages. The first two are shown; the PDF has them all.':''}}
    var ob=ov.querySelector('#csOver');if(ob){ob.hidden=!overNow.length;ob.textContent=overNow.length?'Too many calls to print. '+csOverText(overNow)+' Cut the list, or the page prints the first ones and a count of the rest.':''}
    if(PG||CB)return;
    ov.querySelectorAll('.cs-sec').forEach(function(d,i){var o=overNow.filter(function(q){return q.i===i})[0];d.classList.toggle('over',!!o);var sp=d.querySelector('.cs-sec-h span');if(sp){var n=(cs.sections[i].calls||'').split('\n').filter(function(q){return q.trim()}).length;sp.textContent=o?n+' ('+o.cut+' will not print)':n}})};
  var overNow=[];
  // Edit on the page: clicking text on the preview opens a box right on top of it, with the style
  // toolbar. It writes into the same field the form uses, so form, preview and saved sheet stay in step.
  var inl=null,pagesEl=ov.querySelector('.cs-pages');
  function inlClose(){if(!inl)return;var q=inl;inl=null;try{if(q.off)q.off()}catch(_){}q.el.remove()}
  function inlPlace(){if(!inl)return;var cvs=[cv,ov.querySelector('#csCv2')],cc=null,h=null;
    [inl.ci,1-inl.ci].forEach(function(ci){var q=cvs[ci];if(h||!q||q.style.display==='none')return;var best=null;
      (q._hits||[]).forEach(function(r){if(r.sel===inl.sel&&(!best||Math.abs(r.y-inl.y0)+Math.abs(r.x-inl.x0)<Math.abs(best.y-inl.y0)+Math.abs(best.x-inl.x0)))best=r});
      if(best){h=best;cc=q}});
    if(!h||!cc.clientWidth){inlClose();return}
    var k=cc.clientWidth/cc.width,left=cc.offsetLeft+h.x*k,top=cc.offsetTop+h.y*k,w=Math.max(inl.multi?150:110,h.w*k);
    left=Math.max(0,Math.min(left,cc.offsetLeft+cc.clientWidth-w));
    inl.el.style.left=left+'px';inl.el.style.top=top+'px';inl.el.style.width=w+'px';
    var tb=inl.el.querySelector('.ps-rt-bar'),rightHalf=h.x+h.w/2>cc.width/2,below=top-pagesEl.scrollTop<100;
    tb.style.left=rightHalf?'auto':'0';tb.style.right=rightHalf?'0':'auto';tb.style.bottom=below?'auto':'100%';tb.style.top=below?'100%':'auto';tb.style.margin=below?'6px 0 0':'0 0 6px';
    if(inl.multi){inl.f.style.minHeight=Math.max(48,h.h*k)+'px';inl.f.style.fontSize='13px';inl.f.style.lineHeight='1.3';inl.f.style.padding='4px 8px'}
    else{inl.f.style.minHeight=Math.max(26,h.h*k)+'px';inl.f.style.fontSize=Math.max(12,Math.min(h.h*k*.55,24))+'px';inl.f.style.lineHeight=Math.max(22,h.h*k-4)+'px'}
  }
  function inlOpen(ci,h,src){inlClose();var multi=src.tagName==='TEXTAREA',box=document.createElement('div');box.className='ps-inl cs-inl';
    var lab=esc((src._rt&&src._rt.getAttribute('aria-label'))||src.getAttribute('aria-label')||'Text');
    box.innerHTML=psRtBarHtml()+'<div class="ps-rt-ed ps-inl-ed'+(multi?'':' ps-inl-one')+'" data-nostar="1" contenteditable="true" role="textbox"'+(multi?' aria-multiline="true"':'')+' aria-label="'+lab+'"></div>';
    pagesEl.appendChild(box);var f=box.querySelector('.ps-inl-ed');f.setAttribute('data-for',h.sel);
    inl={el:box,sel:h.sel,ci:ci,x0:h.x,y0:h.y,multi:multi,f:f,off:psRtAttach(f,box.querySelector('.ps-rt-bar'),src)};inlPlace();
    f.addEventListener('keydown',function(ev){if(ev.key==='Escape'||(ev.key==='Enter'&&!multi)){ev.preventDefault();ev.stopPropagation();inlClose()}});
    box.addEventListener('pointerdown',function(ev){ev.stopPropagation()});
    box.addEventListener('focusout',function(){var b=box;setTimeout(function(){if(inl&&inl.el===b&&!b.contains(document.activeElement))inlClose()},0)});
    setTimeout(function(){f.focus({preventScroll:true});var rg=document.createRange();rg.selectNodeContents(f);if(multi)rg.collapse(false);var sl=window.getSelection();sl.removeAllRanges();sl.addRange(rg)},0);
  }
  pagesEl.addEventListener('pointerdown',function(e){var q=e.target;if(!q||q.tagName!=='CANVAS'||!q._hits)return;
    var r=q.getBoundingClientRect();if(!r.width)return;var px=(e.clientX-r.left)*q.width/r.width,py=(e.clientY-r.top)*q.height/r.height,h=null;
    for(var i=q._hits.length-1;i>=0;i--){var t0=q._hits[i];if(px>=t0.x&&px<=t0.x+t0.w&&py>=t0.y&&py<=t0.y+t0.h){h=t0;break}}
    var src=h&&ov.querySelector(h.sel);if(!src)return;e.preventDefault();inlOpen(q.id==='csCv2'?1:0,h,src)});
  // The scope list is the tags on this side's Playbook calls, with how many calls carry each.
  (async function(){var sel=ov.querySelector('#csScope');if(!sel)return;try{var pb=window.JBPlaybook&&window.JBPlaybook.callsFor?await window.JBPlaybook.callsFor(side):[],ct={},nm={};
    pb.forEach(function(c){var seen={};String(c.tag||'').split(/[,;]/).forEach(function(t){t=t.trim();var k=t.toLowerCase();if(!k||seen[k])return;seen[k]=1;ct[k]=(ct[k]||0)+1;nm[k]=nm[k]||t})});
    sel.options[0].textContent='Every '+(side==='off'?'offensive':'defensive')+' Playbook call ('+pb.length+')';
    Object.keys(ct).sort().forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent='Only calls tagged '+nm[k]+' ('+ct[k]+')';sel.appendChild(o)});
    if(cs.scope&&ct[cs.scope])sel.value=cs.scope}catch(_){}})();
  var save=function(){cs.title=ov.querySelector('#csTitle').value;cs.opp=ov.querySelector('#csOpp').value;if(GP)gpSave(ov,cs);if(PG)pgSave(ov,cs);if(CB)cbSave(ov,cs);
    ov.querySelectorAll('[data-csn]').forEach(function(e){cs.sections[+e.getAttribute('data-csn')].n=e.value});
    ov.querySelectorAll('[data-csc]').forEach(function(e){cs.sections[+e.getAttribute('data-csc')].calls=e.value});
    games[activeGameIdx].updatedAt=Date.now();autoSave()};
  ov.addEventListener('input',function(e){e.stopPropagation();clearTimeout(t);t=setTimeout(function(){save();paint();
},200)});
  ov.addEventListener('change',function(e){if(e.target.id==='csScope'){cs.scope=e.target.value;autoSave()}
    if(e.target.hasAttribute&&e.target.hasAttribute('data-cbc')){save();var dot=e.target.parentNode.querySelector('.cb-dot');if(dot)dot.style.background=e.target.value;paint();autoSave()}});
  ov.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape'){if(inl){inlClose();return}close()}});
  var close=function(){inlClose();save();ov.remove()};
  ov.addEventListener('click',async function(e){var b=e.target.closest('[data-cs]');if(!b){if(e.target===ov)close();return}var a=b.getAttribute('data-cs'),msg=ov.querySelector('#csMsg');
    if(a==='close'){close();return}
    if(a==='nodl'){msg.textContent='Not downloaded. Cut the lists marked in red, then download again.';return}
    if(a==='side'){var v=b.getAttribute('data-v');if(v!==side){save();ov.remove();csOpen(v)}return}
    if(a==='style'){var st=b.getAttribute('data-v');if(st!==(GP?'gp':PG?'pers':CB?'bands':'grid')){save();cs.style=st;autoSave();ov.remove();csOpen(side);try{jbTrack('call_sheet_style',{style:st})}catch(_){}}return}
    if(a==='fill'&&GP){save();msg.textContent='Looking through your Playbook…';var gn=await gpFill(cs);inlClose();ov.querySelector('#csSecs').innerHTML=gpEditorHTML(cs);paint();autoSave();
      msg.textContent=gn?'Added '+gn+' call'+(gn===1?'':'s')+' from your defensive Playbook by tag, front and pressure type.':'Nothing to add yet. Tag defensive calls in your Playbook (1st down, 2nd and long, 3rd and long, red zone, vs empty), then fill again.';return}
    if(a==='fill'&&PG){save();msg.textContent='Looking through your '+(side==='off'?'cards and Playbook':'Playbook')+'…';var ps0=ov.querySelector('#csScope'),psc=ps0?ps0.value:'';var pn=await pgFill(cs,side,psc);inlClose();ov.querySelector('#csSecs').innerHTML=pgEditorHTML(cs);await paint();autoSave();
      msg.textContent=pn?'Added '+pn+' call'+(pn===1?'':'s')+(psc?' tagged '+psc:'')+'. A call tagged with a personnel group and a down and distance goes in that cell. A call with no personnel tag goes in every group.':'Nothing to add yet. Tag '+(side==='off'?'cards or Playbook plays':'Playbook calls')+' with a down and distance (3rd and long) and a personnel group (11, empty), then fill again.';return}
    if(CB&&(a==='cbadd'||a==='cbdel'||a==='cbup'||a==='clear')){save();var S=cs.bands.secs,ci=+b.getAttribute('data-i');
      if(a==='cbadd')S.push({t:'NEW SECTION',c:CB_COLORS[S.length%CB_COLORS.length][0],l:'',r:''});
      else if(a==='cbdel'){if((S[ci].l+S[ci].r).trim()&&!confirm('Remove '+(S[ci].t||'this section')+' and its calls?'))return;S.splice(ci,1)}
      else if(a==='cbup'){if(ci>0){var mv=S.splice(ci,1)[0];S.splice(ci-1,0,mv)}}
      else{if(!confirm('Clear every call on this sheet? Section names and colors stay.'))return;S.forEach(function(q){q.l='';q.r=''})}
      inlClose();ov.querySelector('#csSecs').innerHTML=cbEditorHTML(cs);paint();autoSave();return}
    if(a==='clear'&&PG){if(!confirm('Clear every call on this sheet? Run percents and names stay.'))return;pgClear(cs);inlClose();ov.querySelector('#csSecs').innerHTML=pgEditorHTML(cs);paint();autoSave();return}
    if(a==='fill'){save();msg.textContent='Looking through your '+(side==='off'?'cards and Playbook':'Playbook')+'…';var sc0=ov.querySelector('#csScope'),scope=sc0?sc0.value:'';var n=await csAutoFill(cs,side,scope);inlClose();ov.querySelector('#csSecs').innerHTML=secHTML();await paint();
      msg.textContent=n?'Added '+n+' call'+(n===1?'':'s')+(scope?' tagged '+scope:'')+'. Calls are sorted by their tag, down and distance'+(side==='def'?' and pressure type':' and field zone')+'.':(side==='def'?'Nothing to add yet. Tag defensive calls in your Playbook (3rd and long, red zone, vs trips) or set Blitz/Sim, then fill again.':'Nothing to add yet. Give cards a down and distance or field zone, or tag Playbook plays.');autoSave();return}
    if(a==='clear'&&GP){if(!confirm('Clear every call on both pages?'))return;Object.keys(cs.gp.boxes).forEach(function(k){cs.gp.boxes[k].c=''});inlClose();ov.querySelector('#csSecs').innerHTML=gpEditorHTML(cs);paint();autoSave();return}
    if(a==='clear'){if(!confirm('Clear every call on this sheet?'))return;cs.sections.forEach(function(x){x.calls=''});inlClose();ov.querySelector('#csSecs').innerHTML=secHTML();paint();autoSave();return}
    if((a==='pdf'||a==='png')&&GP){save();msg.textContent='Building…';var pgs=await gpRender(cs,brand||await jbBrandFor('sheet')),gnm=psFileName(csBare((cs.title||'call_sheet')+(cs.opp?'_vs_'+cs.opp:'')));
      if(a==='png'){for(var pi=0;pi<pgs.length;pi++)await jbDownloadCanvas(pgs[pi],gnm+'_p'+(pi+1)+'.png')}else{psDownload(psPDF(pgs.map(function(pc){var j=psJpeg(pc);j.pw=792;j.ph=612;return j})),gnm+'.pdf')}
      msg.textContent='';try{jbTrack('call_sheet_export',{kind:a,side:side,style:'gp'})}catch(_){}return}
    if(a==='pdf'||a==='png'){save();msg.textContent='Building…';var pp=PG?await pgRender(cs,brand||await jbBrandFor('sheet')):CB?cbRender(cs,brand||await jbBrandFor('sheet')):null,c=pp?pp[0]:await csRender(cs,brand||await jbBrandFor('sheet'));
      if(c._over&&c._over.length&&!b.hasAttribute('data-force')){msg.innerHTML='<span class="cs-ask"><b>Some calls will not print.</b> '+esc(csOverText(c._over))+' The page prints the first ones and a count of the rest. <button data-cs="'+a+'" data-force="1" class="cs-pri">Download anyway</button> <button data-cs="nodl">Cancel</button></span>';return}
      var nm=psFileName(csBare((cs.title||'call_sheet')+(cs.opp?'_vs_'+cs.opp:'')));
      if(pp){if(a==='png'){for(var qi=0;qi<pp.length;qi++)await jbDownloadCanvas(pp[qi],nm+'_p'+(qi+1)+'.png')}else{psDownload(psPDF(pp.map(function(pc){var q=psJpeg(pc);q.pw=792;q.ph=612;return q})),nm+'.pdf')}}
      else if(a==='png'){await jbDownloadCanvas(c,nm+'.png')}else{var j=psJpeg(c);j.pw=792;j.ph=612;psDownload(psPDF([j]),nm+'.pdf')}
      msg.textContent='';jbRwNudge();try{jbTrack('call_sheet_export',PG?{kind:a,side:side,style:'pers'}:CB?{kind:a,side:side,style:'bands'}:{kind:a,side:side})}catch(_){}}
  });
  csRtFields(ov);paint();setTimeout(function(){var f=ov.querySelector('#csTitle');if(f)(f._rt||f).focus()},50);
  try{jbTrack('call_sheet_opened',{side:side})}catch(_){}
}

// ===== Call sheet by personnel =====
// A third layout, modeled on a coordinator's spreadsheet: two landscape pages. On page 1 personnel groups
// run down the side and down and distance runs across the top, so each cell is "what we call against 11 on 3rd
// and long". Every cell carries a run/pass line, typed as the run percent. Page 2: a red zone block
// by field band and situation with a notes box, then short yardage, goal line and 2-minute.
var PG_COLS=['1st & 10','2nd & 1-6','2nd & 7+','3rd & 1-3','3rd & 4-6','3rd & 7+'];
function pgDefault(side){var four=function(){return ['','','','']};
  return {cols:PG_COLS.slice(),rows:(side==='def'?['10','11','12 / 21','Empty']:['11','12','10','Empty']).map(function(n){return {n:n,cells:PG_COLS.map(function(){return {r:'',c:''}})}}),
    rz:{bands:['25-20','20-15','15-10','10-Goal'],run:four(),groups:[{n:'1st & 10 / 2nd & 1-6',c:four()},{n:'2nd & 7+ / 3rd & 4-6',c:four()},{n:'3rd & 7+',c:four()}]},
    notes:'',strip:[{n:'Short Yardage',c:''},{n:'Goal Line',c:''},{n:'2-Minute',c:''}]}}
function pgLines(t){return String(t||'').split('\n').map(function(q){return q.trim()}).filter(Boolean)}
function pgRunPass(v){var s=String(v==null?'':v).trim(),n=parseFloat(s);if(!s||!isFinite(n))return '';n=Math.max(0,Math.min(100,Math.round(n)));return 'R '+n+'%  |  P '+(100-n)+'%'}
// ===== CALL SHEET: COLOR BANDS =====
// Sections under coloured title bands, each with a left list and a right list (left hash / right hash,
// or the Lt and Rt version of each call). Sections flow down two columns of a landscape page and on to
// more pages when they run out of room. A call that starts with a number (11, 12, 21) gets it in a tab.
var CB_COLORS=[['#c8102e','Red'],['#15803d','Green'],['#7c3aed','Purple'],['#facc15','Yellow'],['#1d4ed8','Blue'],['#0e1e40','Navy'],['#c2410c','Orange'],['#0891b2','Teal'],['#161614','Black'],['#6b7280','Gray']];
function cbDefault(side){
  var names=side==='off'?['OPENERS','3RD 1-2','3RD 3-6','3RD 7-10','3RD 11+','HI RED RUNS (30-13)','HI RED PASSES (30-13)','LOW RED (12-4)','GOAL LINE (3-1)','2 POINT PLAYS']
    :['BASE CALLS','1ST & 10','2ND & LONG','3RD & SHORT','3RD & MEDIUM','3RD & LONG','RED ZONE','GOAL LINE','2 MINUTE','PRESSURES'];
  return {lh:'LEFT',rh:'RIGHT',secs:names.map(function(n,i){return {t:n,c:CB_COLORS[i%CB_COLORS.length][0],l:'',r:''}})};
}
function cbEditorHTML(cs){
  var B=cs.bands,h='<p class="gp-help">One call per line. The left and right boxes print side by side, so line 1 on the left sits next to line 1 on the right. Start a call with its personnel number (11, 12) to get it in a tab.</p>'+
    '<div class="cs-row"><label><span>Left list heading</span><input id="cbLh" value="'+esc(B.lh||'')+'" placeholder="LEFT"/></label><label><span>Right list heading</span><input id="cbRh" value="'+esc(B.rh||'')+'" placeholder="RIGHT"/></label></div>';
  B.secs.forEach(function(q,i){
    h+='<div class="pg-row cb-sec"><div class="pg-row-h"><i class="cb-dot" style="background:'+esc(q.c)+'"></i><input data-cbt="'+i+'" value="'+esc(q.t)+'" aria-label="Section '+(i+1)+' name"/>'+
      '<select data-cbc="'+i+'" aria-label="Section '+(i+1)+' color">'+CB_COLORS.map(function(c){return '<option value="'+c[0]+'"'+(c[0]===q.c?' selected':'')+'>'+c[1]+'</option>'}).join('')+'</select>'+
      '<button class="cb-btn" data-cs="cbup" data-i="'+i+'" aria-label="Move '+esc(q.t)+' up"'+(i?'':' disabled')+'>&uarr;</button><button class="cb-btn" data-cs="cbdel" data-i="'+i+'" aria-label="Remove '+esc(q.t)+'">&#x2715;</button></div>'+
      '<div class="pg-cells cb-two"><div class="pg-cell"><textarea data-cbl="'+i+'" rows="3" placeholder="One call per line" aria-label="'+esc(q.t)+', left list">'+esc(q.l||'')+'</textarea></div>'+
      '<div class="pg-cell"><textarea data-cbr="'+i+'" rows="3" placeholder="One call per line" aria-label="'+esc(q.t)+', right list">'+esc(q.r||'')+'</textarea></div></div></div>'});
  return h+'<button class="cb-add" data-cs="cbadd">+ Add section</button>';
}
function cbSave(ov,cs){
  var B=cs.bands,q=function(s){return ov.querySelector(s)};if(q('#cbLh')){B.lh=q('#cbLh').value;B.rh=q('#cbRh').value}
  B.secs.forEach(function(sec,i){var t=q('[data-cbt="'+i+'"]');if(!t)return;sec.t=t.value;sec.c=q('[data-cbc="'+i+'"]').value;sec.l=q('[data-cbl="'+i+'"]').value;sec.r=q('[data-cbr="'+i+'"]').value});
}
function cbRender(cs,brand){
  var B=cs.bands||cbDefault(cs.side),W=1650,H=1275,m=30,bar=70,g=12,teamCol=brand&&brand.on&&brand.color?brand.color:'',IW=W-2*m,top=m+bar+g,colG=16,colW=(IW-colG)/2,hasHd=!!((B.lh||'').trim()||(B.rh||'').trim());
  var lines=function(t){var a=String(t||'').replace(/\r/g,'').split('\n').map(function(v){return v.trim()});while(a.length&&!a[a.length-1])a.pop();return a};
  var secs=B.secs.map(function(q){var l=lines(q.l),r=lines(q.r);return {t:q.t||'',c:q.c||'#161614',l:l,r:r,n:Math.max(l.length,r.length,1)}});
  // Largest text that fits one page; below 13px it stops shrinking and adds pages instead.
  var plan=function(fs){var rowH=Math.round(fs*1.55),bandH=Math.round(fs*1.7),hdH=hasHd?Math.round(fs*1.35):0,avail=H-top-m,cols=[[]],y=0;
    secs.forEach(function(sc,si){var left=sc.n,at=0,first=true;
      while(left>0){var need=bandH+hdH+rowH;if(y+need>avail&&y>0){cols.push([]);y=0}
        var fit=Math.max(1,Math.floor((avail-y-bandH-hdH)/rowH)),take=Math.min(left,fit);
        cols[cols.length-1].push({si:si,y:y,from:at,n:take,cont:!first});y+=bandH+hdH+take*rowH+g;at+=take;left-=take;first=false}});
    return {cols:cols,rowH:rowH,bandH:bandH,hdH:hdH,fs:fs}};
  var P=null;for(var fs=24;fs>=13;fs--){P=plan(fs);if(P.cols.length<=2)break}
  var pages=[],nPages=Math.min(6,Math.ceil(P.cols.length/2));
  var lum=function(hex){var v=parseInt(hex.slice(1),16);return (((v>>16)&255)*299+((v>>8)&255)*587+(v&255)*114)/1000};
  for(var pi=0;pi<nPages;pi++){
    var c=document.createElement('canvas');c.width=W;c.height=H;var x=csCtx(c);
    csHit(c,'#csTitle',m,m,IW*.62,bar);csHit(c,'#csOpp',m+IW*.62,m,IW*.38,bar);
    c._title=csBare((cs.title||'Call sheet')+(cs.opp?' vs '+cs.opp:''));c._over=[];
    x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle=teamCol||'#161614';x.fillRect(m,m,IW,bar);
    psRunLine(x,(cs.title||'CALL SHEET').toUpperCase(),m+22,m+bar/2+1,IW*.6,{max:38,min:18,bold:true,color:'#fff'});
    var rt=(cs.opp?'VS '+String(cs.opp).toUpperCase():'')+(nPages>1?(cs.opp?'   ':'')+'PAGE '+(pi+1)+' OF '+nPages:'');
    if(rt)psRunLine(x,rt,m+IW-22,m+bar/2+1,IW*.34,{max:26,min:14,bold:true,color:'#fff',align:'right'});
    [0,1].forEach(function(k){var col=P.cols[pi*2+k];if(!col)return;var cx=m+k*(colW+colG),half=colW/2,fs=P.fs,tabW=Math.round(fs*2.1);
      col.forEach(function(u){var sc=secs[u.si],y=top+u.y,dark=lum(sc.c)>165;
        x.fillStyle=sc.c;x.fillRect(cx,y,colW,P.bandH);csHit(c,'[data-cbt="'+u.si+'"]',cx,y,colW,P.bandH);
        psRunLine(x,sc.t+(u.cont?' (CONT.)':''),cx+colW/2,y+P.bandH/2+1,colW-20,{max:Math.round(fs*1.05),min:10,bold:true,italic:true,color:dark?'#111':'#fff',align:'center',upper:true});
        y+=P.bandH;
        if(P.hdH){csHit(c,'#cbLh',cx,y,half,P.hdH);csHit(c,'#cbRh',cx+half,y,half,P.hdH);x.fillStyle='#e7e6e1';x.fillRect(cx,y,colW,P.hdH);psRunLine(x,B.lh||'',cx+half/2,y+P.hdH/2+1,half-12,{max:Math.round(fs*.78),min:9,bold:true,color:'#44443f',align:'center',upper:true});
          psRunLine(x,B.rh||'',cx+half+half/2,y+P.hdH/2+1,half-12,{max:Math.round(fs*.78),min:9,bold:true,color:'#44443f',align:'center',upper:true});y+=P.hdH}
        csHit(c,'[data-cbl="'+u.si+'"]',cx,y,half,u.n*P.rowH);csHit(c,'[data-cbr="'+u.si+'"]',cx+half,y,half,u.n*P.rowH);
        for(var r=0;r<u.n;r++){var yy=y+r*P.rowH;if(r%2){x.fillStyle='#f3f2ee';x.fillRect(cx,yy,colW,P.rowH)}
          [sc.l[u.from+r]||'',sc.r[u.from+r]||''].forEach(function(t,h){if(!t)return;var bx=cx+h*half,mm=/^(\d{1,2}[A-Z]?(?:\/[A-Z0-9]{1,3})*)\s+(\S.*)$/.exec(t),tx=bx+8;
            if(mm){x.fillStyle='#161614';x.fillRect(bx+3,yy+3,tabW,P.rowH-6);psRunLine(x,mm[1],bx+3+tabW/2,yy+P.rowH/2+1,tabW-4,{max:Math.round(fs*.82),min:8,bold:true,color:'#fff',align:'center'});tx=bx+tabW+10;t=mm[2]}
            psRunLine(x,t,tx,yy+P.rowH/2+1,bx+half-tx-6,{max:fs,min:8,color:'#111'})})}
        x.strokeStyle='#161614';x.lineWidth=1.5;x.strokeRect(cx+.75,top+u.y+.75,colW-1.5,P.bandH+P.hdH+u.n*P.rowH-1.5);
        x.fillStyle='#161614';x.fillRect(cx+half-.75,y,1.5,u.n*P.rowH)});
    });
    pages.push(c);
  }
  return pages;
}
async function pgRender(cs,brand){
  var P=cs.pers,W=1650,H=1275,teamCol=brand&&brand.on&&brand.color?brand.color:'',m=30,bar=70,g=10,over=[],x,C,IW=W-2*m,top=m+bar+g;
  // Each page is its own canvas with the title bar; text is recorded for the PDF text layer.
  var page=function(sub){var c=document.createElement('canvas');c.width=W;c.height=H;x=csCtx(c);C=c;
    csHit(c,'#csTitle',m,m,IW*.6,bar);csHit(c,'#csOpp',m+IW*.6,m,IW*.4,bar);
    c._title=csBare((cs.title||'Call sheet')+(cs.opp?' vs '+cs.opp:''));
    x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle=teamCol||'#161614';x.fillRect(m,m,IW,bar);
    x.fillStyle=(brand&&brand.ink)||'#fff';x.textBaseline='middle';x.textAlign='left';x.font=psFont(36,true);var tt=cs.title||'CALL SHEET';x.fillText(tt,m+18,m+bar/2+2);
    var tw=x.measureText(tt).width;x.font=psFont(22,false);x.fillText(sub,m+18+tw+22,m+bar/2+3);
    x.textAlign='right';x.font=psFont(26,true);var lg=brand&&(brand.img||brand.juice);x.fillText((cs.opp?'VS '+cs.opp.toUpperCase():''),W-m-(lg?bar+30:18),m+bar/2+2);
    if(lg&&lg.width){try{var lr=Math.min((bar-14)/lg.height,(bar*1.6)/lg.width);x.drawImage(lg,W-m-10-lg.width*lr,m+(bar-lg.height*lr)/2,lg.width*lr,lg.height*lr)}catch(_){}}
    return c};
  var fit=function(t,w){var tt=t;while(x.measureText(tt).width>w&&tt.length>3)tt=tt.slice(0,-2);return tt!==t?tt.slice(0,-1)+'…':tt};
  // Header cell. Money downs: team color fills it, the Juice Box brand marks it with a purple stripe.
  var head=function(hx,hy,hw,hh,t,hot,left){x.fillStyle=hot&&teamCol?teamCol:'#161614';x.fillRect(hx,hy,hw,hh);
    if(hot&&!teamCol){x.fillStyle='#8b5cf6';x.fillRect(hx,hy,8,hh);x.fillRect(hx,hy+hh,hw,3)}
    x.fillStyle=hot&&teamCol?jbOnColor(teamCol):'#fff';x.font=psFont(Math.round(hh*.62),true);x.textBaseline='middle';x.textAlign=left?'left':'center';
    x.fillText(fit(String(t||'').toUpperCase(),hw-22),left?hx+18:hx+hw/2,hy+hh/2+1)};
  var rp=function(rx,ry,rw,v){x.fillStyle='#f1f0ec';x.fillRect(rx,ry,rw,26);x.fillStyle='#55554f';x.font=psFont(16,true);x.textAlign='center';x.textBaseline='middle';x.fillText(pgRunPass(v)||'R ___%  |  P ___%',rx+rw/2,ry+14)};
  var calls=function(txt,bx,by,bw,bh,label,ncol){ncol=ncol||1;var L=pgLines(txt),fs=21;
    for(;fs>13;fs--){if(Math.max(1,Math.floor((bh-6)/(fs*1.26)))*ncol>=L.length)break}
    var lh=fs*1.26,per=Math.max(1,Math.floor((bh-6)/lh)),cap=per*ncol,cut=L.length>cap?L.length-(cap-1):0,cw=bw/ncol;
    if(cut){over.push({n:label,total:L.length,shown:cap-1,cut:cut});L=L.slice(0,cap-1)}
    x.textAlign='left';x.textBaseline='top';x.font=psFont(fs,false);x.fillStyle='#111';
    L.forEach(function(t,j){x.fillText(fit(t,cw-14),bx+Math.floor(j/per)*cw+8,by+4+(j%per)*lh)});
    if(cut){var j=cap-1;x.font=psFont(Math.min(fs,16),true);x.fillStyle='#b91c1c';x.fillText('+ '+cut+' more',bx+Math.floor(j/per)*cw+8,by+4+(j%per)*lh)}
    if(!L.length&&!cut){x.strokeStyle='#d6d6d0';x.lineWidth=1;for(var yy=by+30;yy<by+bh-4;yy+=29){x.beginPath();x.moveTo(bx+8,yy);x.lineTo(bx+bw-8,yy);x.stroke()}}};
  var frame=function(fx,fy,fw,fh){x.strokeStyle='#161614';x.lineWidth=2;x.strokeRect(fx,fy,fw,fh)},vline=function(lx,y0,y1){x.strokeStyle='#161614';x.lineWidth=2;x.beginPath();x.moveTo(lx,y0);x.lineTo(lx,y1);x.stroke()};
  // Page 1: personnel by down and distance
  var p1=page('BY PERSONNEL'),pw=150,nc=P.cols.length,cw=(IW-pw)/nc,hh=30,y=top,rh=(H-m-top-g*(P.rows.length-1))/P.rows.length;
  P.rows.forEach(function(row,ri){head(m,y,pw,hh,'Personnel');csHit(C,'[data-pgn="'+ri+'"]',m,y+hh,pw,rh-hh);
    P.cols.forEach(function(cn,i){var cx=m+pw+i*cw;head(cx,y,cw,hh,cn,/^3rd/i.test(csBare(cn)));csHit(C,'[data-pgcol="'+i+'"]',cx,y,cw,hh);csHit(C,'[data-pgc="'+ri+'.'+i+'"]',cx,y+hh+29,cw,rh-hh-29);rp(cx,y+hh+3,cw,row.cells[i].r);
      calls(row.cells[i].c,cx,y+hh+29,cw,rh-hh-29,(row.n||'Personnel')+', '+cn)});
    var nm=String(row.n||'').trim();
    if(nm){var fs=50;x.font=psFont(fs,true);while(x.measureText(nm).width>pw-14&&fs>14){fs-=2;x.font=psFont(fs,true)}x.fillStyle='#111';x.textAlign='center';x.textBaseline='middle';x.fillText(nm,m+pw/2,y+hh+(rh-hh)/2)}
    else{x.strokeStyle='#d6d6d0';x.lineWidth=1;x.beginPath();x.moveTo(m+16,y+hh+(rh-hh)/2+14);x.lineTo(m+pw-16,y+hh+(rh-hh)/2+14);x.stroke()}
    frame(m,y,IW,rh);for(var i=0;i<nc;i++)vline(m+pw+i*cw,y+hh,y+rh);y+=rh+g});
  // Page 2: red zone and notes, then short yardage, goal line and 2-minute
  var p2=page('RED ZONE AND SITUATIONS');y=top;
  var rz=P.rz,stripH=330,ry0=y,rzH=H-m-stripH-g-y,gw=IW*.72,bw=gw/rz.bands.length,nx=m+gw,nw=IW-gw,rzB=ry0+rzH;
  head(m,y,IW,34,'Red Zone',true,true);y+=37;
  rz.bands.forEach(function(b,i){x.fillStyle='#111';x.font=psFont(19,true);x.textAlign='center';x.textBaseline='middle';x.fillText(fit(b,bw-10),m+i*bw+bw/2,y+15);csHit(C,'[data-pgband="'+i+'"]',m+i*bw,y,bw,30);rp(m+i*bw,y+30,bw,rz.run[i])});
  x.fillStyle='#111';x.font=psFont(19,true);x.textAlign='center';x.textBaseline='middle';x.fillText('NOTES',nx+nw/2,y+15);
  calls(P.notes,nx,y+30,nw,rzB-(y+30),'Notes');csHit(C,'#pgNotes',nx,y+30,nw,rzB-(y+30));
  var gy=y+56,gh=(rzB-gy)/rz.groups.length;
  for(var bi=1;bi<rz.bands.length;bi++)vline(m+bi*bw,y,rzB);
  rz.groups.forEach(function(gp,gi){var ty=gy+gi*gh;x.fillStyle='#d9d9d4';x.fillRect(m+1,ty,gw-2,24);x.fillStyle='#111';x.font=psFont(16,true);x.textAlign='center';x.textBaseline='middle';x.fillText(fit(String(gp.n||'').toUpperCase(),gw-20),m+gw/2,ty+13);csHit(C,'[data-pgzn="'+gi+'"]',m+1,ty,gw-2,24);
    rz.bands.forEach(function(b,i){csHit(C,'[data-pgzc="'+gi+'.'+i+'"]',m+i*bw,ty+24,bw,gh-24);calls(gp.c[i],m+i*bw,ty+24,bw,gh-24,'Red zone '+b+', '+(gp.n||'group '+(gi+1)))})});
  frame(m,ry0,IW,rzH);vline(nx,y,rzB);y=rzB+g;
  var tw=IW/P.strip.length,sh=H-m-y;
  P.strip.forEach(function(s,i){csHit(C,'[data-pgsn="'+i+'"]',m+i*tw,y,tw,hh);csHit(C,'[data-pgsc="'+i+'"]',m+i*tw,y+hh,tw,sh-hh);head(m+i*tw,y,tw,hh,s.n);calls(s.c,m+i*tw,y+hh,tw,sh-hh,s.n||'Box',2)});
  frame(m,y,IW,sh);for(var si=1;si<P.strip.length;si++)vline(m+si*tw,y+hh,y+sh);
  p1._over=over;return [p1,p2];
}
function pgEditorHTML(cs){var P=cs.pers,ta=function(attr,val,label,rows){return '<textarea '+attr+' rows="'+(rows||3)+'" placeholder="One call per line" aria-label="'+esc(label)+'">'+esc(val||'')+'</textarea>'},
  run=function(attr,val,label){return '<input type="number" min="0" max="100" inputmode="numeric" class="pg-run" '+attr+' value="'+esc(val||'')+'" placeholder="Run %" aria-label="'+esc(label)+' run percent"/>'};
  var h='<p class="gp-help">Page 1: personnel groups run down the page and down and distance runs across. Page 2: red zone, notes and the situation boxes. Type the run percent in a cell and the sheet prints the run and pass split above its calls. Leave it blank to write it in by hand.</p>';
  h+=P.rows.map(function(row,r){return '<div class="pg-row"><div class="pg-row-h"><span>Personnel</span><input data-pgn="'+r+'" value="'+esc(row.n)+'" placeholder="11, 12, Empty" aria-label="Personnel group '+(r+1)+'"/></div><div class="pg-cells">'+
    P.cols.map(function(cn,i){return '<div class="pg-cell"><div class="pg-cell-h"><b>'+esc(cn)+'</b>'+run('data-pgr="'+r+'.'+i+'"',row.cells[i].r,(row.n||'Group '+(r+1))+' '+cn)+'</div>'+ta('data-pgc="'+r+'.'+i+'"',row.cells[i].c,(row.n||'Group '+(r+1))+' '+cn+' calls')+'</div>'}).join('')+'</div></div>'}).join('');
  h+='<div class="gp-h">Page 2: red zone</div>'+P.rz.groups.map(function(gp,gi){return '<div class="pg-row"><div class="pg-row-h"><span>Situation</span><input data-pgzn="'+gi+'" value="'+esc(gp.n)+'" aria-label="Red zone situation '+(gi+1)+'"/></div><div class="pg-cells pg-4">'+
    P.rz.bands.map(function(b,i){return '<div class="pg-cell"><div class="pg-cell-h"><b>'+esc(b)+'</b>'+(gi===0?run('data-pgzr="'+i+'"',P.rz.run[i],'Red zone '+b):'')+'</div>'+ta('data-pgzc="'+gi+'.'+i+'"',gp.c[i],'Red zone '+b+' '+gp.n+' calls')+'</div>'}).join('')+'</div></div>'}).join('');
  h+='<div class="cs-sec gp-wide"><div class="cs-sec-h"><input value="Notes" disabled aria-label="Notes box"/></div>'+ta('id="pgNotes"',P.notes,'Notes',3).replace('One call per line','One note per line')+'</div>';
  h+='<div class="gp-h">Bottom of page 2</div><div class="cs-secs">'+P.strip.map(function(s,i){return '<div class="cs-sec"><div class="cs-sec-h"><input data-pgsn="'+i+'" value="'+esc(s.n)+'" aria-label="Box name"/></div>'+ta('data-pgsc="'+i+'"',s.c,s.n+' calls')+'</div>'}).join('')+'</div>';
  h+='<details class="gp-keys"><summary>Rename the columns and field bands</summary><div class="pg-names">'+P.cols.map(function(cn,i){return '<input data-pgcol="'+i+'" value="'+esc(cn)+'" aria-label="Column '+(i+1)+' name"/>'}).join('')+P.rz.bands.map(function(b,i){return '<input data-pgband="'+i+'" value="'+esc(b)+'" aria-label="Red zone band '+(i+1)+' name"/>'}).join('')+'</div></details>';
  return h}
function pgSave(ov,cs){var P=cs.pers,each=function(sel,fn){ov.querySelectorAll('['+sel+']').forEach(function(e){fn(e.getAttribute(sel).split('.').map(Number),e.value)})};
  each('data-pgn',function(k,v){P.rows[k[0]].n=v});each('data-pgr',function(k,v){P.rows[k[0]].cells[k[1]].r=v});each('data-pgc',function(k,v){P.rows[k[0]].cells[k[1]].c=v});
  each('data-pgzn',function(k,v){P.rz.groups[k[0]].n=v});each('data-pgzr',function(k,v){P.rz.run[k[0]]=v});each('data-pgzc',function(k,v){P.rz.groups[k[0]].c[k[1]]=v});
  each('data-pgsn',function(k,v){P.strip[k[0]].n=v});each('data-pgsc',function(k,v){P.strip[k[0]].c=v});
  each('data-pgcol',function(k,v){P.cols[k[0]]=v});each('data-pgband',function(k,v){P.rz.bands[k[0]]=v});
  var nt=ov.querySelector('#pgNotes');if(nt)P.notes=nt.value}
// What a tag says about the situation: {col} for a down and distance column, or rz / gl / sy / two.
function pgSit(t){var s=String(t||'').toLowerCase().trim(),o={};if(!s)return o;
  if(/red ?zone|\brz\b/.test(s))o.rz=1;if(/goal ?line|\bgl\b/.test(s))o.gl=1;if(/2[- ]?min|two[- ]min/.test(s))o.two=1;if(/short yardage|inches|4th|fourth|sneak/.test(s))o.sy=1;
  var d=pkDD(s);if(!d){var w=/(1st|2nd|3rd)\s*(?:&|and)?\s*(long|med|short)?/.exec(s);if(w)d={down:+w[1].charAt(0),dist:w[2]||(w[1]==='1st'?'long':'')}}
  if(d&&d.down>=1&&d.down<=3){if(d.down===1)o.col=0;else if(d.dist){var far=d.dist==='long';o.col=d.down===2?(far?2:1):(d.dist==='short'||d.dist==='goal'?3:d.dist==='med'?4:5)}}
  return o}
// Which personnel rows a tag names: "11", "vs 11", "11 personnel", "12p", "empty".
function pgRowsFor(P,t){var s=String(t||'').toLowerCase().replace(/\b(vs\.?|personnel|pers)\b/g,' ').replace(/(\d)\s*p\b/g,'$1').trim(),hit=[];if(!s)return hit;
  P.rows.forEach(function(row,r){csBare(row.n||'').toLowerCase().split(/[\/&,]|\band\b/).map(function(q){return q.trim()}).filter(Boolean).forEach(function(k){if((k===s||(/[a-z]/.test(k)&&s.indexOf(k)>=0))&&hit.indexOf(r)<0)hit.push(r)})});return hit}
async function pgFill(cs,side,scope){scope=String(scope||'').trim().toLowerCase();var P=cs.pers,n=0;
  var put=function(get,set,t){var L=pgLines(get());if(L.indexOf(t)<0){L.push(t);set(L.join('\n'));n++}};
  var one=function(name,tags){name=String(name||'').trim();if(!name)return;var rows=[],cols=[],o={};
    tags.forEach(function(t){pgRowsFor(P,t).forEach(function(r){if(rows.indexOf(r)<0)rows.push(r)});var q=pgSit(t);if(q.col!=null&&cols.indexOf(q.col)<0)cols.push(q.col);['rz','gl','sy','two'].forEach(function(k){if(q[k])o[k]=1})});
    if(o.gl)put(function(){return P.strip[1].c},function(v){P.strip[1].c=v},name);
    if(o.two)put(function(){return P.strip[2].c},function(v){P.strip[2].c=v},name);
    if(o.sy)put(function(){return P.strip[0].c},function(v){P.strip[0].c=v},name);
    if(o.rz){var gs=cols.length?cols.map(function(c){return c===5?2:c===2||c===4?1:0}):[0];gs.filter(function(v,i,a){return a.indexOf(v)===i}).forEach(function(gi){var G=P.rz.groups[gi];if(!G)return;G.c.forEach(function(_,bi){put(function(){return G.c[bi]},function(v){G.c[bi]=v},name)})});return}
    if(!cols.length)return;
    // No personnel tag: the call goes in every named group, for the coach to trim.
    if(!rows.length)P.rows.forEach(function(row,r){if(String(row.n||'').trim())rows.push(r)});
    rows.forEach(function(r){cols.forEach(function(ci){var cell=P.rows[r].cells[ci];if(cell)put(function(){return cell.c},function(v){cell.c=v},name)})})};
  if(side==='off')(games[activeGameIdx].cards||[]).forEach(function(c){var tg=(c.tags||[]).slice();if(c.dd)tg.push(c.dd);if(c.fieldZone==='rz')tg.push('red zone');if(c.fieldZone==='gl')tg.push('goal line');one(c.play,tg)});
  try{var pb=window.JBPlaybook&&window.JBPlaybook.callsFor?await window.JBPlaybook.callsFor(side):[];
    pb.forEach(function(c){var tags=String(c.tag||'').split(/[,;]/).map(function(t){return t.trim()});if(scope&&tags.map(function(t){return t.toLowerCase()}).indexOf(scope)<0)return;one(c.name,tags)})}catch(_){}
  return n}
function pgClear(cs){var P=cs.pers;P.rows.forEach(function(r){r.cells.forEach(function(c){c.c=''})});P.rz.groups.forEach(function(g){g.c=g.c.map(function(){return ''})});P.strip.forEach(function(s){s.c=''})}

// ===== Game-plan call sheet (defense) =====
// A second layout modeled on a real state-championship defensive call sheet: two landscape pages.
// Page 1: 1st & 10, 2nd & short, 2nd & long, red zone, twist games, a notes box with the week's
// tendencies, and an all-downs strip vs empty. Page 2: numbered 3rd-down favorites by rush type and
// every 3rd-down call grouped by front. Each call gets a colored stripe for its coverage family,
// guessed from the coach's own words (editable keyword list) or set with [c3], [man] and so on at the
// end of the line. A line starting with * gets a red box; a line starting with ## starts a group.
var GP_FAM=[
  ['c468','Cover 4 / 6 / 8','#7c5cc4','#e6def6'],['c3','Cover 3 / Match 3','#3f8f4a','#dbeed8'],['c2','Cover 2 / Tampa','#2f6fd0','#d5e4f8'],
  ['eyes','Eyes / Other','#6b7280','#e2e4e8'],['man','Man / Peel','#e8711a','#fbdfca'],['dog','Dog / Cat','#d6a419','#f9ecbd'],
  ['zero','Zero','#d83a3a','#f8d4d4'],['empty','Empty check / Drop','#6b4a3a','#e8dbd3'],['twist','Twist game','#c0246e','#f5d2e2']];
// Generic football words. A staff adds its own call names to this list in the editor.
var GP_KEYS_DEFAULT=['empty: empty check, drop 8','zero: zero, cover 0','man: man, cover 1, peel, bracket, double','dog: dog, cat','eyes: eyes, spy, rat',
  'c2: cover 2, tampa, trap, cloud, 2','c3: cover 3, match 3, buzz, sky, 3','c468: cover 4, quarters, cover 6, cover 8, palms, 4, 6, 8',
  'twist: twist, stunt, tex, loop, games'].join('\n');
// The first default list used one staff's own call names. A sheet that still has it and no calls typed moves to the generic list.
var GP_KEYS_OLD=['empty: saw, wham, crash','zero: zero','man: man, peel, bracket, turkey, minnesota','dog: dog, cat','eyes: eyes, smoke, wrist',
  'c2: 2, tampa, lurk, invert, web, tilt, ghost, wobble','c3: 3, buzz, manning, favre, brady, match','c468: 4, 6, 8, packer, sosa, barry, bond, flush, trix, red 5',
  'twist: twist, ox, insane, heads, texas, nut, tun, ton, wrap, wizard, blood, jet, rolex, rush','dog: exchange'].join('\n');
function gpKeys(txt){var out=[];String(txt||GP_KEYS_DEFAULT).split('\n').forEach(function(l){var m=/^\s*([a-z0-9]+)\s*:\s*(.+)$/i.exec(l);if(!m)return;
  var f=m[1].toLowerCase();if(!GP_FAM.some(function(x){return x[0]===f}))return;m[2].split(',').forEach(function(w){w=w.trim().toLowerCase();if(w)out.push([f,w])})});return out}
function gpFam(name,keys){name=csBare(name);
  var o=/\[(\w+)\]\s*$/.exec(name);if(o&&GP_FAM.some(function(x){return x[0]===o[1].toLowerCase()}))return o[1].toLowerCase();
  var low=' '+name.toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ';
  for(var i=0;i<keys.length;i++){if(low.indexOf(' '+keys[i][1]+' ')>=0)return keys[i][0]}
  return '';
}
function gpParse(txt,keys){var rows=[];String(txt||'').split('\n').forEach(function(l){var t=l.trim();if(!t)return;
  if(/^##/.test(t)){rows.push({g:t.replace(/^#+\s*/,'')});return}
  var hi=/^\*/.test(csBare(t));t=t.replace(/^\*\s*/,'');var fav=/★$/.test(t)||/\s\*$/.test(t);
  var fam=gpFam(t,keys);t=t.replace(/\s*\[\w+\]\s*$/,'');rows.push({t:t,f:fam,hi:hi})});return rows}
function gpDefault(){return {sub:'',date:'',keys:GP_KEYS_DEFAULT,boxes:{
  b1:{t:'1st & 10',tag:'CONTROL',c:''},b2:{t:'2nd & <6',tag:'CONTROL',c:''},b3:{t:'2nd & 7+',tag:'PASSING',c:''},
  rz:{t:'Red Zone',tag:'25 - GL',c:''},tw:{t:'Twist Games',tag:'RUSH',c:''},em:{t:'Empty',tag:'ALL DOWNS',c:''},
  fav:{t:'3rd Down Favorites',tag:'',c:'## 4 Man Rush\n\n## Sim Pressure\n\n## 5 Man Blitz\n\n## 6 Man Blitz'},fr:{t:'3rd Downs',tag:'BY FRONT',c:''}},
  notes:{head:'',rows:''}}}
async function gpRender(cs,brand){
  var gp=cs.gp,keys=gpKeys(gp.keys),pages=[],W=1650,H=1275,m=26,navy=(brand&&brand.on&&brand.color)||'#0d1f3c';
  var team=(brand&&brand.on&&brand.name)||(teamBranding&&teamBranding.teamName)||'',lg=brand&&(brand.img||brand.juice);
  var famOf=function(k){return GP_FAM.filter(function(x){return x[0]===k})[0]};
  var C;
  function page(){var c=document.createElement('canvas');c.width=W;c.height=H;var x=csCtx(c);C=c;
    c._title=csBare((cs.title||'Call sheet')+(cs.opp?' vs '+cs.opp:''));x.fillStyle='#fff';x.fillRect(0,0,W,H);
    // header
    x.fillStyle=navy;x.fillRect(m,m,W-2*m,92);
    var lx=m+18;if(lg&&lg.width){var r=Math.min(70/lg.height,110/lg.width);x.drawImage(lg,lx,m+11,lg.width*r,lg.height*r);lx+=lg.width*r+20}
    x.textAlign='left';x.textBaseline='alphabetic';x.fillStyle='rgba(255,255,255,.75)';x.font=psFont(15,true);
    x.fillText(csBare(cs.title||'DEFENSIVE CALL SHEET').toUpperCase().split('').join(' '),lx,m+34);csHit(c,'#csTitle',lx-6,m+14,560,26);
    var t1=(team||'').toUpperCase(),t2=(cs.opp||'').toUpperCase();x.font=psFont(40,true);x.fillStyle='#fff';var xx=lx;
    if(t1){x.fillText(t1,xx,m+76);xx+=x.measureText(t1).width+14;x.fillStyle='rgba(255,255,255,.55)';x.fillText('VS.',xx,m+76);xx+=x.measureText('VS.').width+14;x.fillStyle='#fff'}
    else{x.fillStyle='rgba(255,255,255,.55)';x.fillText('VS.',xx,m+76);xx+=x.measureText('VS.').width+14;x.fillStyle='#fff'}
    x.fillText(t2,xx,m+76);csHit(c,'#csOpp',xx-6,m+42,Math.max(160,x.measureText(t2).width+12),44);xx+=x.measureText(t2).width+16;
    if(gp.sub){x.font=psFont(15,true);x.fillStyle='rgba(255,255,255,.75)';x.fillText(gp.sub.toUpperCase(),xx,m+74);csHit(c,'#gpSub',xx-4,m+56,x.measureText(gp.sub.toUpperCase()).width+12,26)}
    if(gp.date){x.textAlign='right';x.font=psFont(30,true);x.fillStyle='#fff';var dw=x.measureText(gp.date).width;x.fillText(gp.date,W-m-20,m+62);csHit(c,'#gpDate',W-m-24-dw,m+32,dw+12,40);x.font=psFont(14,true);x.fillStyle='rgba(255,255,255,.7)';x.fillText('DATE',W-m-30-dw,m+60);x.fillStyle='#fff';x.fillRect(W-m-20-dw,m+68,dw,2)}
    // legend
    var ly=H-m-6,lx2=m;x.textAlign='left';x.textBaseline='middle';x.font=psFont(13,true);
    GP_FAM.forEach(function(f){x.fillStyle=f[2];x.fillRect(lx2,ly-8,5,16);x.fillStyle=f[3];x.fillRect(lx2+5,ly-8,14,16);x.fillStyle='#1b2b4a';x.fillText(f[1].toUpperCase(),lx2+26,ly);lx2+=34+x.measureText(f[1].toUpperCase()).width+24});
    pages.push(c);return x}
  function box(x,bx,y,w,h,title,tag,count,k){
    if(k){csHit(C,'[data-gpt="'+k+'"]',bx,y,w-(count==null&&tag?170:0),40);if(count==null&&tag)csHit(C,'[data-gptag="'+k+'"]',bx+w-170,y,170,40);csHit(C,'[data-gpc="'+k+'"]',bx,y+40,w,h-40)}
    x.strokeStyle=navy;x.lineWidth=2.5;x.strokeRect(bx,y,w,h);x.fillStyle=navy;x.fillRect(bx,y,w,40);
    x.fillStyle='#fff';x.font=psFont(25,true);x.textAlign='left';x.textBaseline='middle';x.fillText(String(title||'').toUpperCase(),bx+12,y+21);
    var tg=count!=null&&count!==''?String(count):String(tag||'').toUpperCase();
    if(tg){x.font=psFont(13,true);var tw=x.measureText(tg).width+18;x.fillStyle='#d9dde4';x.fillRect(bx+w-tw-10,y+11,tw,19);x.fillStyle=navy;x.textAlign='center';x.fillText(tg,bx+w-10-tw/2,y+21)}
    x.textAlign='left';return {x:bx+6,y:y+46,w:w-12,h:h-52}}
  function rowCall(x,r,rx,ry,rw,rh,num,star){
    var f=famOf(r.f),fs=Math.max(10,Math.min(16,rh*.72));
    x.fillStyle=f?f[3]:'#ffffff';x.fillRect(rx,ry+1,rw,rh-2);x.fillStyle=f?f[2]:'#9ca3af';x.fillRect(rx,ry+1,5,rh-2);
    var tx=rx+11;
    if(num!=null){x.fillStyle=navy;x.fillRect(rx+8,ry+3,rh+2,rh-6);x.fillStyle='#fff';x.font=psFont(fs*.8,true);x.textAlign='center';x.textBaseline='middle';x.fillText(String(num),rx+9+rh/2,ry+rh/2+1);x.textAlign='left';tx=rx+rh+16}
    x.fillStyle='#1b2b4a';x.font=psFont(fs,true);x.textBaseline='middle';var t=r.t,maxw=rw-(tx-rx)-(star?24:6);
    while(x.measureText(t).width>maxw&&t.length>3)t=t.slice(0,-1);if(t!==r.t)t=t.slice(0,-1)+'…';x.fillText(t,tx,ry+rh/2+1);
    if(star){x.textAlign='right';x.fillStyle=navy;x.font=psFont(fs,true);x.fillText('★',rx+rw-6,ry+rh/2+1);x.textAlign='left'}
    if(r.hi){x.strokeStyle='#b91c1c';x.lineWidth=2;x.strokeRect(rx+1,ry+1,rw-2,rh-2)}}
  function calls(x,a,rows,cols,opt){opt=opt||{};var list=rows.filter(function(r){return !r.g}),per=Math.max(1,Math.ceil(list.length/cols)),gap=10,cw=(a.w-gap*(cols-1))/cols;
    var minRows=opt.minRows||0,rh=Math.min(opt.maxRh||26,a.h/Math.max(per,minRows,1));
    list.forEach(function(r,i){var col=Math.floor(i/per),ri=i%per;rowCall(x,r,a.x+col*(cw+gap),a.y+ri*rh,cw,rh)});
    // write-in lines under the calls
    x.strokeStyle='#e3e5ea';x.lineWidth=1;for(var col=0;col<cols;col++){for(var ry=a.y+per*rh+rh;ry<a.y+a.h-2;ry+=rh){x.beginPath();x.moveTo(a.x+col*(cw+gap)+4,ry);x.lineTo(a.x+col*(cw+gap)+cw-4,ry);x.stroke()}}}
  var B=gp.boxes;
  // ---------- page 1 ----------
  var x=page(),top=m+104,bw=(W-2*m-2*12)/3,h1=415;
  ['b1','b2','b3'].forEach(function(k,i){var a=box(x,m+i*(bw+12),top,bw,h1,B[k].t,B[k].tag,null,k);calls(x,a,gpParse(B[k].c,keys),2,{minRows:18})});
  var y2=top+h1+12,lw=bw,rzH=330,twH=200;
  var a=box(x,m,y2,lw,rzH,B.rz.t,B.rz.tag,null,'rz');calls(x,a,gpParse(B.rz.c,keys),2,{minRows:12});
  a=box(x,m,y2+rzH+12,lw,twH,B.tw.t,B.tw.tag,null,'tw');calls(x,a,gpParse(B.tw.c,keys),2,{minRows:6});
  var nx=m+lw+12,nw=W-m-nx,nh=rzH+12+twH;a=box(x,nx,y2,nw,nh,'Notes','WRITE-IN');
  var ny=a.y+6;x.textAlign='center';x.fillStyle='#1b2b4a';
  String(gp.notes.head||'').split('\n').filter(function(l){return l.trim()}).forEach(function(l){x.font=psFont(19,true);x.fillText(l.trim(),a.x+a.w/2,ny+10);ny+=26});
  x.textAlign='left';var hdB=Math.max(ny,a.y+40);csHit(C,'#gpHead',a.x,a.y,a.w,hdB-a.y);
  var trs=String(gp.notes.rows||'').split('\n').map(function(l){var p=l.split('|');return p.length>1?{k:p[0].trim(),v:p.slice(1).join('|').trim()}:null}).filter(Boolean);
  if(trs.length){ny+=6;var half=Math.ceil(trs.length/2),cw2=(a.w-20)/2,rowH=0;
    var drawT=function(r,cx,cy){x.font=psFont(12,true);var kw=128;x.fillStyle=navy;x.fillRect(cx,cy,kw,20);x.fillStyle='#fff';x.textBaseline='middle';var kk=r.k;while(x.measureText(kk).width>kw-10&&kk.length>3)kk=kk.slice(0,-1);x.fillText(kk,cx+6,cy+10);
      x.fillStyle='#1b2b4a';x.font=psFont(13,true);x.textBaseline='top';var words=r.v.split(' '),line='',ly2=cy+2,lines=0;
      words.forEach(function(wd){var tt=line?line+' '+wd:wd;if(x.measureText(tt).width>cw2-kw-16&&line){x.fillText(line,cx+kw+8,ly2);ly2+=16;line=wd;lines++}else line=tt});if(line){x.fillText(line,cx+kw+8,ly2);lines++}
      return Math.max(24,lines*16+8)};
    var yL=ny,yR=ny;trs.forEach(function(r,i){if(i<half)yL+=drawT(r,a.x+4,yL);else yR+=drawT(r,a.x+14+cw2,yR)});ny=Math.max(yL,yR)+6}
  csHit(C,'#gpRows',a.x,hdB,a.w,Math.max(70,ny-hdB));
  x.strokeStyle='#d9dde4';x.lineWidth=1.5;x.beginPath();x.moveTo(a.x,ny);x.lineTo(a.x+a.w,ny);x.stroke();
  x.strokeStyle='#e3e5ea';x.lineWidth=1;for(var wy=ny+30;wy<a.y+a.h-4;wy+=30){x.beginPath();x.moveTo(a.x+6,wy);x.lineTo(a.x+a.w-6,wy);x.stroke()}
  // empty strip
  var ey=y2+nh+12,eh=H-m-34-ey;x.strokeStyle=navy;x.lineWidth=2.5;x.strokeRect(m,ey,W-2*m,eh);x.fillStyle='#6b4a3a';x.fillRect(m,ey,150,eh);csHit(C,'[data-gpt="em"]',m,ey,150,eh*.62);csHit(C,'[data-gptag="em"]',m,ey+eh*.62,150,eh*.38);csHit(C,'[data-gpc="em"]',m+150,ey,W-2*m-150,eh);
  x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font=psFont(30,true);x.fillText(String(B.em.t||'EMPTY').toUpperCase(),m+75,ey+eh/2-8);
  x.font=psFont(11,true);x.fillText(String(B.em.tag||'').toUpperCase(),m+75,ey+eh/2+18);x.textAlign='left';
  var er=gpParse(B.em.c,keys).filter(function(r){return !r.g}),ecols=5,erows=Math.max(1,Math.ceil(er.length/ecols)),ecw=(W-2*m-150-12-8*(ecols-1))/ecols,erh=Math.min(24,(eh-10)/erows);
  er.forEach(function(r,i){rowCall(x,r,m+158+(i%ecols)*(ecw+8),ey+5+Math.floor(i/ecols)*erh,ecw,erh)});
  // ---------- page 2 ----------
  x=page();var fw=420,ph=H-m-34-top;
  var fr=gpParse(B.fav.c,keys),fN=fr.filter(function(r){return !r.g}).length;
  a=box(x,m,top,fw,ph,B.fav.t,'',fN||'','fav');
  var lines=fr.length||1,frh=Math.min(26,a.h/Math.max(lines,24)),fy=a.y,n=0;
  fr.forEach(function(r){if(r.g){x.fillStyle='#1b2b4a';x.font=psFont(Math.min(15,frh*.68),true);x.textBaseline='middle';x.fillText(r.g.toUpperCase(),a.x+2,fy+frh/2+1);fy+=frh;return}
    n++;rowCall(x,r,a.x,fy,a.w,frh,n,true);fy+=frh});
  var gx=m+fw+12,gw=W-m-gx;a=box(x,gx,top,gw,ph,B.fr.t,B.fr.tag,null,'fr');
  var groups=[],cur=null;gpParse(B.fr.c,keys).forEach(function(r){if(r.g){cur={n:r.g,r:[]};groups.push(cur)}else{if(!cur){cur={n:'',r:[]};groups.push(cur)}cur.r.push(r)}});
  var gcols=4,gcw=(a.w-10*(gcols-1))/gcols,grh=24,col=0,gy=a.y;
  var total=groups.reduce(function(s,g){return s+(g.n?1.6:0)+g.r.length},0),cap=Math.floor(a.h/grh);
  if(total>cap*gcols)grh=Math.max(15,a.h*gcols/(total+gcols*2));
  // Balance the groups across the columns: start a new column once this one holds its share.
  var share=(groups.reduce(function(t,g){return t+(g.n?grh*1.6:0)+grh*g.r.length+grh*.6},0))/gcols;
  groups.forEach(function(g){var need=(g.n?grh*1.6:0)+grh*Math.min(3,g.r.length);
    if(col<gcols-1&&gy>a.y&&((gy-a.y)+((g.n?grh*1.6:0)+grh*g.r.length)/2>share||gy+need>a.y+a.h)){col++;gy=a.y}
    var gx2=a.x+col*(gcw+10);
    if(g.n){x.fillStyle='#1b2b4a';x.font=psFont(Math.min(20,grh*.85),true);x.textBaseline='middle';x.fillText(g.n.toUpperCase(),gx2+2,gy+grh*.8);
      var cn=String(g.r.length);x.font=psFont(12,true);var cw3=x.measureText(cn).width+12;x.fillStyle=navy;x.fillRect(gx2+gcw-cw3,gy+grh*.8-9,cw3,18);x.fillStyle='#fff';x.textAlign='center';x.fillText(cn,gx2+gcw-cw3/2,gy+grh*.8);x.textAlign='left';
      x.fillStyle=navy;x.fillRect(gx2,gy+grh*1.4,gcw,2);gy+=grh*1.6}
    g.r.forEach(function(r){if(gy+grh>a.y+a.h&&col<gcols-1){col++;gy=a.y;gx2=a.x+col*(gcw+10)}rowCall(x,r,gx2,gy,gcw,grh);gy+=grh});gy+=grh*.6});
  return pages;
}
function gpEditorHTML(cs){var gp=cs.gp,B=gp.boxes,ta=function(k,rows,ph){return '<div class="cs-sec gp-sec"><div class="cs-sec-h"><input data-gpt="'+k+'" value="'+esc(B[k].t)+'" aria-label="Box title"/>'+(k==='fav'?'':'<input class="gp-tag" data-gptag="'+k+'" value="'+esc(B[k].tag||'')+'" aria-label="Box tag" placeholder="TAG"/>')+'</div><textarea data-gpc="'+k+'" rows="'+rows+'" placeholder="'+esc(ph||'One call per line')+'">'+esc(B[k].c||'')+'</textarea></div>'};
  return '<div class="cs-row"><label><span>Game</span><input id="gpSub" value="'+esc(gp.sub||'')+'" placeholder="WEEK 5"/></label><label><span>Date</span><input id="gpDate" value="'+esc(gp.date||'')+'" placeholder="10/2/2026"/></label></div>'+
    '<p class="gp-help">One call per line. Colors come from the words in the call (edit the list at the bottom), or end a line with [c468] [c3] [c2] [eyes] [man] [dog] [zero] [empty] [twist]. Start a line with * to box it in red, ## to start a group.</p>'+
    '<div class="gp-h">Page 1</div><div class="cs-secs">'+ta('b1',8)+ta('b2',8)+ta('b3',8)+ta('rz',6)+ta('tw',5)+ta('em',4)+'</div>'+
    '<div class="cs-sec gp-sec gp-wide"><div class="cs-sec-h"><b>Notes</b></div><textarea id="gpHead" rows="2" placeholder="Big lines across the top, like: Win first down">'+esc(gp.notes.head||'')+'</textarea>'+
    '<textarea id="gpRows" rows="6" placeholder="Tendencies, one per line: 3rd & Short (1-3) | They run it to the sticks.">'+esc(gp.notes.rows||'')+'</textarea></div>'+
    '<div class="gp-h">Page 2</div><div class="cs-secs">'+ta('fav',12,'## 4 Man Rush\nOver Cover 3')+ta('fr',12,'## Over\nOver Cover 4\n## Under\nUnder Cover 3')+'</div>'+
    '<details class="gp-keys"><summary>Coverage colors: words that pick each color</summary><textarea id="gpKeys" rows="10">'+esc(gp.keys||GP_KEYS_DEFAULT)+'</textarea><p class="gp-help">Checked top to bottom; the first word found in a call wins. Families: c468, c3, c2, eyes, man, dog, zero, empty, twist.</p></details>'}
function gpSave(ov,cs){var gp=cs.gp;var v=function(id){var e=ov.querySelector('#'+id);return e?e.value:''};gp.sub=v('gpSub');gp.date=v('gpDate');gp.notes.head=v('gpHead');gp.notes.rows=v('gpRows');var kk=ov.querySelector('#gpKeys');if(kk)gp.keys=kk.value;
  ov.querySelectorAll('[data-gpt]').forEach(function(e){gp.boxes[e.getAttribute('data-gpt')].t=e.value});ov.querySelectorAll('[data-gptag]').forEach(function(e){gp.boxes[e.getAttribute('data-gptag')].tag=e.value});
  ov.querySelectorAll('[data-gpc]').forEach(function(e){gp.boxes[e.getAttribute('data-gpc')].c=e.value})}

async function gpFill(cs){
  var gp=cs.gp,B=gp.boxes,n=0,add=function(k,t,grp){if(!t)return;var L=(B[k].c||'').split('\n');
    if(grp){var gi=-1;L.forEach(function(l,i){if(l.trim().replace(/^#+\s*/,'').toLowerCase()===grp.toLowerCase()&&/^##/.test(l.trim()))gi=i});
      if(L.map(function(l){return l.trim()}).indexOf(t)>=0)return;
      if(gi<0){L.push('## '+grp,t)}else{var j=gi+1;while(j<L.length&&L[j].trim()&&!/^##/.test(L[j].trim()))j++;L.splice(j,0,t)}}
    else{if(L.map(function(l){return l.trim()}).indexOf(t)>=0)return;L.push(t)}
    B[k].c=L.filter(function(l,i,a){return l.trim()||(i>0&&i<a.length-1)}).join('\n');n++};
  var pb=[];try{pb=window.JBPlaybook&&window.JBPlaybook.callsFor?await window.JBPlaybook.callsFor('def'):[]}catch(_){}
  pb.forEach(function(c){var nm=c.name;if(!nm)return;var tags=String(c.tag||'').split(/[,;]/),hit=false;
    tags.forEach(function(t){var sec=csSectionFor('def',t,'','',c.type);
      if(sec==='1st & 10'){add('b1',nm);hit=true}else if(sec==='2nd & Short (1-3)'){add('b2',nm);hit=true}else if(sec==='2nd & Long (7+)'){add('b3',nm);hit=true}
      else if(sec==='Red Zone'||sec==='Goal Line'){add('rz',nm);hit=true}else if(sec==='Vs Empty'){add('em',nm);hit=true}
      else if(/^3rd/.test(sec)){add('fr',nm,c.front||'Other');hit=true}});
    if(/twist/i.test(c.type||'')){add('tw',nm);hit=true}
    if(/blitz/i.test(c.type||'')&&tags.some(function(t){return /3rd/i.test(t)}))add('fav',nm,'Pressure');
    if(/sim/i.test(c.type||'')&&tags.some(function(t){return /3rd/i.test(t)}))add('fav',nm,'Sim Pressure')});
  return n;
}

// ===== Editable PowerPoint export =====
// One slide per card. The field (yard lines, hashes, numbers) goes in as one background picture; every
// player, route, block, drawing, zone and label on top of it becomes a real PowerPoint shape, so a
// coach can drag players, bend routes with Edit Points, recolor and retype in PowerPoint or Keynote.
// It works by walking the same SVG every other export draws, so the slide matches the card.
var _jbPxP=null;
function jbPptxLib(){
  if(window.PptxGenJS)return Promise.resolve();
  if(!_jbPxP)_jbPxP=new Promise(function(ok,no){var sc=document.createElement('script');sc.src='vendor/pptxgen.bundle.js';
    sc.onload=function(){window.PptxGenJS?ok():no(new Error('PowerPoint maker did not load'))};sc.onerror=function(){_jbPxP=null;no(new Error('PowerPoint maker did not load'))};document.head.appendChild(sc)});
  return _jbPxP;
}
var _jbPxCtx=null;
function jbPxColor(v){ // any CSS color -> {hex:'RRGGBB',a:0..1} or null for none/transparent
  if(!v||v==='none'||v==='transparent')return null;
  if(!_jbPxCtx)_jbPxCtx=document.createElement('canvas').getContext('2d');
  _jbPxCtx.fillStyle='#000';_jbPxCtx.fillStyle=v;var s=_jbPxCtx.fillStyle;
  if(s.charAt(0)==='#')return {hex:s.slice(1).toUpperCase(),a:1};
  var m=/rgba?\(([^)]+)\)/.exec(s);if(!m)return null;var p=m[1].split(',').map(parseFloat);if(p[3]===0)return null;
  return {hex:[p[0],p[1],p[2]].map(function(n){return ('0'+Math.round(n).toString(16)).slice(-2)}).join('').toUpperCase(),a:p[3]==null?1:p[3]};
}
function jbPxPathPts(d){ // SVG path -> [{x,y,moveTo}|{x,y,curve}|{close}] in SVG units, or null if it uses commands we don't map
  var tk=d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g)||[],i=0,out=[],cx=0,cy=0,sx=0,sy=0,cmd='';
  var num=function(){return parseFloat(tk[i++])};
  while(i<tk.length){if(/[a-zA-Z]/.test(tk[i]))cmd=tk[i++];
    var rel=cmd===cmd.toLowerCase()&&cmd!=='z',C=cmd.toUpperCase(),ox=rel?cx:0,oy=rel?cy:0;
    if(C==='M'){cx=ox+num();cy=oy+num();sx=cx;sy=cy;out.push({x:cx,y:cy,moveTo:true});cmd=rel?'l':'L'}
    else if(C==='L'){cx=ox+num();cy=oy+num();out.push({x:cx,y:cy})}
    else if(C==='H'){cx=ox+num();out.push({x:cx,y:cy})}
    else if(C==='V'){cy=oy+num();out.push({x:cx,y:cy})}
    else if(C==='C'){var x1=ox+num(),y1=oy+num(),x2=ox+num(),y2=oy+num();cx=ox+num();cy=oy+num();out.push({x:cx,y:cy,curve:{type:'cubic',x1:x1,y1:y1,x2:x2,y2:y2}})}
    else if(C==='Q'){var qx=ox+num(),qy=oy+num();cx=ox+num();cy=oy+num();out.push({x:cx,y:cy,curve:{type:'quadratic',x1:qx,y1:qy}})}
    else if(C==='Z'){out.push({close:true});cx=sx;cy=sy}
    else return null}
  return out;
}
function jbPxSample(d){ // fallback for arcs and smooth commands: trace the real path
  var ns='http://www.w3.org/2000/svg',sv=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');p.setAttribute('d',d);sv.appendChild(p);
  sv.style.cssText='position:absolute;left:-9999px;width:0;height:0';document.body.appendChild(sv);var out=[];
  try{var L=p.getTotalLength(),n=Math.max(8,Math.min(120,Math.round(L/6)));for(var k=0;k<=n;k++){var q=p.getPointAtLength(L*k/n);out.push(k?{x:q.x,y:q.y}:{x:q.x,y:q.y,moveTo:true})}}catch(_){}
  sv.remove();return out;
}
function jbPxRot(el){var m=/rotate\(\s*(-?[\d.]+)(?:[ ,]+(-?[\d.]+)[ ,]+(-?[\d.]+))?\s*\)/.exec(el.getAttribute('transform')||'');return m?{a:parseFloat(m[1]),cx:parseFloat(m[2]||0),cy:parseFloat(m[3]||0)}:null}
function jbPxRotPt(r,x,y){var t=r.a*Math.PI/180,c=Math.cos(t),s=Math.sin(t),dx=x-r.cx,dy=y-r.cy;return {x:r.cx+dx*c-dy*s,y:r.cy+dx*s+dy*c}}
// Draw one card's play layer onto a slide. box = {x,y,w,h} in inches where the 720x520 field goes.
function jbPxDrawCard(pp,slide,svgStr,box){
  var doc=new DOMParser().parseFromString(svgStr,'image/svg+xml'),k=box.w/FW,X=function(v){return box.x+v*k},Y=function(v){return box.y+v*k};
  var els=[].slice.call(doc.querySelectorAll('line,path,polyline,polygon,rect,ellipse,circle,text')).filter(function(e){return !e.closest('defs')&&!e.closest('clipPath')&&!e.classList.contains('jb-bg')});
  var A=function(e,n,d){var v=e.getAttribute(n);return v==null?d:v},N=function(e,n,d){var v=parseFloat(e.getAttribute(n));return isNaN(v)?(d||0):v};
  var styleOf=function(e){var op=N(e,'opacity',1),f=jbPxColor(A(e,'fill','#000')),s=jbPxColor(A(e,'stroke',null)),sw=N(e,'stroke-width',1),o={};
    if(f){var fa=f.a*op*N(e,'fill-opacity',1);o.fill={color:f.hex};if(fa<1)o.fill.transparency=Math.round((1-fa)*100)}
    if(s){var sa=s.a*op*N(e,'stroke-opacity',1);o.line={color:s.hex,width:Math.max(.25,Math.round(sw*k*72*100)/100)};if(sa<1)o.line.transparency=Math.round((1-sa)*100);
      var da=A(e,'stroke-dasharray','');if(da&&da!=='none'){var d0=parseFloat(da);o.line.dashType=d0<=sw*1.6?'sysDot':'dash'}}
    return o};
  // Arrowheads are drawn as small filled triangles at a route's end. Fold each into its line as a real
  // PowerPoint arrowhead so it follows the line when the coach moves the end point.
  var tris=els.filter(function(e){return e.tagName==='polygon'}).map(function(e){var p=(A(e,'points','').trim().split(/[\s,]+/)).map(parseFloat),pts=[];for(var i=0;i+1<p.length;i+=2)pts.push({x:p[i],y:p[i+1]});return {e:e,pts:pts,used:false}});
  // A line either runs to the triangle's tip or stops at its base; either way the line is stretched to the tip.
  var arrowFor=function(pt){for(var i=0;i<tris.length;i++){var t=tris[i];if(t.used||t.pts.length!==3)continue;var tip=t.pts[0],bm={x:(t.pts[1].x+t.pts[2].x)/2,y:(t.pts[1].y+t.pts[2].y)/2};
    if(Math.hypot(tip.x-pt.x,tip.y-pt.y)<1.5||Math.hypot(bm.x-pt.x,bm.y-pt.y)<3){t.used=true;pt.x=tip.x;pt.y=tip.y;return true}}return false};
  var free=function(pts,st,name,closed){ // custom-geometry shape from absolute SVG points
    var xs=[],ys=[];pts.forEach(function(p){if(p.close)return;xs.push(p.x);ys.push(p.y);if(p.curve){xs.push(p.curve.x1);ys.push(p.curve.y1);if(p.curve.x2!=null){xs.push(p.curve.x2);ys.push(p.curve.y2)}}});
    if(xs.length<2)return;var x0=Math.min.apply(null,xs),y0=Math.min.apply(null,ys),w=Math.max(Math.max.apply(null,xs)-x0,.5),h=Math.max(Math.max.apply(null,ys)-y0,.5);
    var rel=pts.map(function(p){if(p.close)return {close:true};var o={x:(p.x-x0)*k,y:(p.y-y0)*k};if(p.moveTo)o.moveTo=true;
      if(p.curve){o.curve={type:p.curve.type,x1:(p.curve.x1-x0)*k,y1:(p.curve.y1-y0)*k};if(p.curve.x2!=null){o.curve.x2=(p.curve.x2-x0)*k;o.curve.y2=(p.curve.y2-y0)*k}}return o});
    var o={x:X(x0),y:Y(y0),w:w*k,h:h*k,points:rel,objectName:name};if(st.line)o.line=st.line;if(st.fill&&closed)o.fill=st.fill;else o.fill={type:'none'};
    slide.addShape(pp.ShapeType.custGeom,o)};
  var dps=[];els.forEach(function(e){if((e.tagName==='ellipse'||e.tagName==='circle'||e.tagName==='rect')&&e.getAttribute('data-dp')){
    var b=e.tagName==='rect'?{x:N(e,'x'),y:N(e,'y'),w:N(e,'width'),h:N(e,'height')}:{x:N(e,'cx')-N(e,e.tagName==='circle'?'r':'rx'),y:N(e,'cy')-N(e,e.tagName==='circle'?'r':'ry'),w:2*N(e,e.tagName==='circle'?'r':'rx'),h:2*N(e,e.tagName==='circle'?'r':'ry')};
    dps.push({e:e,b:b,txt:null})}});
  // Pair each player letter with its marker so the letter lives inside the shape and moves with it.
  var paired=new Set();
  els.forEach(function(e){if(e.tagName!=='text'||jbPxRot(e))return;var tx=N(e,'x'),ty=N(e,'y')-N(e,'font-size',12)*.35,best=null;
    dps.forEach(function(d){if(d.txt)return;if(tx>=d.b.x-1&&tx<=d.b.x+d.b.w+1&&ty>=d.b.y-1&&ty<=d.b.y+d.b.h+1&&(!best||d.b.w*d.b.h<best.b.w*best.b.h))best=d});
    if(best){best.txt=e;paired.add(e)}});
  var n=0;
  els.forEach(function(e){var tag=e.tagName,st=styleOf(e),rot=jbPxRot(e),dp=e.getAttribute('data-dp')||'';
    if(e.getAttribute('data-routehit'))return;
    if(tag==='text'){if(paired.has(e))return;var t=(e.textContent||'').trim();if(!t)return;var fs=N(e,'font-size',12),col=jbPxColor(A(e,'fill','#000'))||{hex:'000000',a:1};
      var lsp=N(e,'letter-spacing',0),w=t.length*(fs*.62+lsp)+fs*.8,anc=A(e,'text-anchor','start'),x=N(e,'x'),y=N(e,'y'),mid=A(e,'dominant-baseline','')==='middle'||A(e,'dominant-baseline','')==='central';
      var bx=anc==='middle'?x-w/2:anc==='end'?x-w:x-fs*.1,by=mid?y-fs*.65:y-fs*1.0,h=fs*1.3,o={x:X(bx),y:Y(by),w:w*k,h:h*k,fontSize:Math.max(5,Math.round(fs*k*72*10)/10),color:col.hex,fontFace:'Arial',
        bold:/bold|[6-9]00/.test(A(e,'font-weight','')),italic:A(e,'font-style','')==='italic',align:anc==='middle'?'center':anc==='end'?'right':'left',valign:'middle',margin:0,wrap:false,fit:'none',objectName:'Label '+(++n)};
      var op=N(e,'opacity',1)*col.a;if(op<1)o.transparency=Math.round((1-op)*100);if(rot)o.rotate=((rot.a%360)+360)%360;
      slide.addText(t,o);return}
    if(tag==='ellipse'||tag==='circle'||tag==='rect'){
      var d=dps.filter(function(q){return q.e===e})[0],b=d?d.b:(tag==='rect'?{x:N(e,'x'),y:N(e,'y'),w:N(e,'width'),h:N(e,'height')}:{x:N(e,'cx')-N(e,tag==='circle'?'r':'rx'),y:N(e,'cy')-N(e,tag==='circle'?'r':'ry'),w:2*N(e,tag==='circle'?'r':'rx'),h:2*N(e,tag==='circle'?'r':'ry')});
      if(!st.fill&&!st.line&&!(d&&d.txt))return;
      var o2={x:X(b.x),y:Y(b.y),w:Math.max(b.w,.5)*k,h:Math.max(b.h,.5)*k,objectName:dp?((dp.charAt(0)==='d'?'Defense ':'Offense ')+dp.slice(2)):((e.getAttribute('class')||'').indexOf('zone')>=0?'Zone ':'Shape ')+(++n)};
      if(st.fill)o2.fill=st.fill;else o2.fill={type:'none'};if(st.line)o2.line=st.line;if(rot)o2.rotate=((rot.a%360)+360)%360;
      var shp=tag==='rect'?(N(e,'rx')>2?pp.ShapeType.roundRect:pp.ShapeType.rect):pp.ShapeType.ellipse;
      if(d&&d.txt){var te=d.txt,fs2=N(te,'font-size',12),c2=jbPxColor(A(te,'fill','#000'))||{hex:'000000'};
        o2.shape=shp;o2.fontSize=Math.max(5,Math.round(fs2*k*72*10)/10);o2.color=c2.hex;o2.fontFace='Arial';o2.bold=/bold|[6-9]00/.test(A(te,'font-weight',''));o2.align='center';o2.valign='middle';o2.margin=0;o2.wrap=false;o2.fit='none';
        slide.addText((te.textContent||'').trim(),o2)}
      else slide.addShape(shp,o2);return}
    if(tag==='line'){if(!st.line)return;var p1={x:N(e,'x1'),y:N(e,'y1')},p2={x:N(e,'x2'),y:N(e,'y2')};if(rot){p1=jbPxRotPt(rot,p1.x,p1.y);p2=jbPxRotPt(rot,p2.x,p2.y)}
      if(arrowFor(p2))st.line.endArrowType='triangle';if(arrowFor(p1))st.line.beginArrowType='triangle';
      free([{x:p1.x,y:p1.y,moveTo:true},{x:p2.x,y:p2.y}],st,'Line '+(++n),false);return}
    if(tag==='polyline'||tag==='polygon'){var tr=tris.filter(function(q){return q.e===e})[0];if(tr&&tr.used)return;
      var pv=(A(e,'points','').trim().split(/[\s,]+/)).map(parseFloat),pts=[];for(var i=0;i+1<pv.length;i+=2){var q={x:pv[i],y:pv[i+1]};if(rot)q=jbPxRotPt(rot,q.x,q.y);if(!pts.length)q.moveTo=true;pts.push(q)}
      if(tag==='polygon')pts.push({close:true});if(!st.fill&&!st.line)return;free(pts,st,(tag==='polygon'?'Shape ':'Line ')+(++n),tag==='polygon');return}
    if(tag==='path'){if(!st.line&&!st.fill)return;var dd=A(e,'d',''),pp2=jbPxPathPts(dd)||jbPxSample(dd);if(!pp2||pp2.length<2)return;
      if(rot)pp2.forEach(function(q){if(q.close)return;var r=jbPxRotPt(rot,q.x,q.y);q.x=r.x;q.y=r.y;if(q.curve){var c1=jbPxRotPt(rot,q.curve.x1,q.curve.y1);q.curve.x1=c1.x;q.curve.y1=c1.y;if(q.curve.x2!=null){var c3=jbPxRotPt(rot,q.curve.x2,q.curve.y2);q.curve.x2=c3.x;q.curve.y2=c3.y}}});
      var closed=pp2.some(function(q){return q.close}),moves=pp2.filter(function(q){return q.moveTo}).length;
      if(!closed&&moves===1&&st.line){var last=pp2[pp2.length-1],first=pp2[0];if(arrowFor(last))st.line.endArrowType='triangle';if(arrowFor(first))st.line.beginArrowType='triangle'}
      var rk=e.getAttribute('data-route');free(pp2,st,rk?'Route '+rk:(closed?'Shape ':'Line ')+(++n),closed&&!!st.fill);return}
  });
  // any arrowhead that wasn't matched to a line stays as its own little triangle
  tris.forEach(function(t){if(t.used)return;var st=styleOf(t.e),pts=t.pts.map(function(p,i){return i?{x:p.x,y:p.y}:{x:p.x,y:p.y,moveTo:true}});pts.push({close:true});if(st.fill||st.line)free(pts,st,'Arrow '+(++n),true)});
}
var _jbPxField='';
async function jbExportPptx(list,name){
  list=(list||[]).filter(Boolean);if(!list.length){showToast('No cards to export');return}
  showToast('Building PowerPoint'+(list.length>1?' ('+list.length+' slides)':'')+'…');
  try{await jbPptxLib()}catch(e){showToast('PowerPoint export could not load. Check your connection and try again.');return}
  var pp=new window.PptxGenJS();pp.layout='LAYOUT_WIDE';pp.title=name||'Juice Box Football';pp.company='Juice Box Football';
  var SW=13.333,SH=7.5,top=.95,fh=SH-top-.3,fw=fh*FW/FH,fx=.35,nx=fx+fw+.3,nw=SW-nx-.35,pd=appMode==='playdesign';
  for(var i=0;i<list.length;i++){var card=list[i],slide=pp.addSlide();slide.background={color:'FFFFFF'};
    var svg=tcDiagramSVG(card,true),field=_jbPxField, // no header strip: the slide has its own editable title
        open=svg.slice(0,svg.indexOf('>')+1),rest=field&&svg.indexOf(field)>=0?svg.replace(field,''):svg;
    // field as one picture underneath
    if(field){var cv=await svgToCanvas(open+field+'</svg>',FW*3,FH*3);if(cv)slide.addImage({data:cv.toDataURL('image/png'),x:fx,y:top,w:fw,h:fh,objectName:'Field'})}
    var info=[card.fk&&card.fk!=='none'&&FORMATIONS[card.fk]?FORMATIONS[card.fk].name:'',card.dfk&&card.dfk!=='none'&&DEF_FRONTS[card.dfk]?'vs '+DEF_FRONTS[card.dfk].name:'',card.dd||'',(card.tags||[]).join(', ')].filter(Boolean).join('  ·  ');
    slide.addText(card.play||('Card '+(i+1)),{x:fx,y:.22,w:fw,h:.45,fontSize:24,bold:true,color:'161614',fontFace:'Arial',margin:0,objectName:'Play name'});
    if(info)slide.addText(info,{x:fx,y:.62,w:fw,h:.26,fontSize:11,color:'6A6A66',fontFace:'Arial',margin:0,objectName:'Details'});
    slide.addText('#'+(i+1),{x:nx,y:.22,w:nw,h:.45,fontSize:14,bold:true,color:'8B5CF6',fontFace:'Arial',align:'right',margin:0,objectName:'Card number'});
    slide.addShape(pp.ShapeType.rect,{x:nx,y:top,w:nw,h:fh,fill:{color:'F6F5F2'},line:{color:'E2E0DA',width:.75},objectName:'Notes panel'});
    slide.addText([{text:'NOTES',options:{fontSize:10,bold:true,color:'6A6A66',breakLine:true}},{text:card.notes||'',options:{fontSize:13,color:'161614'}}],{x:nx+.15,y:top+.12,w:nw-.3,h:fh-.24,fontFace:'Arial',valign:'top',margin:0,objectName:'Notes'});
    if(card.notes)slide.addNotes(card.notes);
    try{jbPxDrawCard(pp,slide,open+rest,{x:fx,y:top,w:fw,h:fh})}catch(e){console.warn('pptx card',e)}
  }
  try{var blob=await pp.write({outputType:'blob'}),a=document.createElement('a'),fn=psFileName(name||'cards')+'.pptx';a.download=fn;a.href=URL.createObjectURL(blob);document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(a.href)},5000);showToast('Saved '+fn+' to your Downloads. Every player and route is editable.');
    try{jbTrack('pptx_export',{cards:list.length});jbObMark('export')}catch(_){}}
  catch(e){showToast('Couldn\'t build the PowerPoint. Try again or use PDF.')}
}

// ===== First-run onboarding =====
// A brand-new account (one blank card, signed up in the last 14 days) gets a goal picker that loads an
// editable sample, then a small checklist: change the look, put on a route, name it, export it, then a
// goal-specific next step. Progress is read from the card itself (compared to the sample) plus export
// and sheet hooks, and each step is sent to PostHog with the seconds since the coach started.
var JB_OB_GOALS={
  scout:{t:'Scout an opponent',d:'Draw the plays your scout team will run this week.',play:'Dagger',next:'pb',nextT:'Add it to your Playbook'},
  install:{t:'Install a play',d:'Draw your play and print an install sheet with rules by position.',play:'Inside Zone',next:'sheet',nextT:'Make a play sheet with rules by position'},
  gameday:{t:'Get ready for Friday',d:'Build play sheets and find your calls fast on game day.',play:'Dagger',next:'sheet',nextT:'Make a play sheet'}
};
function jbObKey(){return 'jbOb_'+(currentUser?currentUser.id:'x')}
function jbObGet(){try{return JSON.parse(localStorage.getItem(jbObKey())||'null')}catch(_){return null}}
function jbObSet(o){try{localStorage.setItem(jbObKey(),JSON.stringify(o))}catch(_){}}
function jbObSig(c){return {f:(c.fk||'')+'|'+(c.dfk||''),r:JSON.stringify(c.asgn||{})+JSON.stringify(c.routePts||{}),n:(c.play||'')}}
function jbObFresh(){
  if(!currentUser||demoMode)return false;
  var created=Date.parse(currentUser.created_at||'')||0;if(created&&Date.now()-created>14*864e5)return false;
  var all=[];games.forEach(function(g){all=all.concat(g.cards||[],g.playDesigns||[])});
  if(all.length>1)return false;var c=all[0];
  return !c||(!c.play&&!Object.keys(c.asgn||{}).length&&!(c.lines||[]).length&&!(c.textBoxes||[]).length);
}
function jbObCheck(){
  var st=jbObGet();
  if(st){if(!st.closed)jbObUpdate();return}
  if(!jbObFresh())return;
  jbObPicker();
}
function jbObPicker(){
  var old=document.getElementById('jbObPick');if(old)old.remove();
  var m=document.createElement('div');m.id='jbObPick';m.className='jbask-bg';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','jbObH');
  var h='<div class="jbob-pick"><div class="jbob-kick">Welcome to Juice Box</div><h2 id="jbObH">What are you working on this week?</h2><p>We&rsquo;ll open a sample card you can edit, then walk you through your first one. Takes about two minutes.</p><div class="jbob-goals">';
  Object.keys(JB_OB_GOALS).forEach(function(k){var g=JB_OB_GOALS[k];h+='<button type="button" data-obgoal="'+k+'"><b>'+esc(g.t)+'</b><span>'+esc(g.d)+'</span></button>'});
  h+='</div><button type="button" class="jbob-skip" data-obgoal="blank">Start with a blank card instead</button></div>';
  m.innerHTML=h;document.body.appendChild(m);
  var f=m.querySelector('[data-obgoal]');if(f)f.focus();
  m.querySelectorAll('[data-obgoal]').forEach(function(b){b.addEventListener('click',function(){m.remove();jbObStart(b.getAttribute('data-obgoal'))})});
}
function jbObStart(goal){
  try{jbTrack('onboard_goal',{goal:goal})}catch(_){}
  var c=cards[activeIdx];
  if(goal!=='blank'){
    var all=[];getDemoData().games.forEach(function(g){all=all.concat(g.cards)});
    var src=all.filter(function(x){return x.play===JB_OB_GOALS[goal].play})[0];
    if(src){var nc=JSON.parse(JSON.stringify(src));nc.id=nid++;nc.play='Sample: '+src.play;cards[activeIdx]=nc;c=nc;
      if(appMode!=='playdesign')games[activeGameIdx].cards=cards}
  }
  var sig=jbObSig(c);
  jbObSet({goal:goal,t0:Date.now(),cardId:c.id,base:sig,done:{},closed:false,min:false});
  render();
}
function jbObMark(step){
  var st=jbObGet();if(!st||st.closed||st.done[step])return;
  st.done[step]=Math.round((Date.now()-st.t0)/1000);jbObSet(st);
  try{jbTrack('onboard_step',{step:step,secs:st.done[step],goal:st.goal})}catch(_){}
  jbObUpdate();
}
function jbObSteps(st){
  var g=JB_OB_GOALS[st.goal]||{next:'sheet',nextT:'Make a play sheet'};
  return [
    ['look','Change the formation or the front','Setup panel on the left: tap a formation (Doub R, Trips R...) or a front (Odd, Nickel...).'],
    ['route','Change a route or block','Click a player and open Routes. Tap + New route to build one on the yard grid; after that it&rsquo;s one tap on any player.'],
    ['name','Name the card','Click the title in the top bar and type the play name.'],
    ['export','Export it','Export &rarr; PNG, Print / PDF or Editable PowerPoint. It lands in your Downloads.'],
    [g.next,g.nextT,g.next==='pb'?'Playbook &#9662; &rarr; Add this card to Playbook, so you can find it in three taps.':'Create &rarr; Play sheet. Pick a layout and fill in the rules.']
  ];
}
function jbObUpdate(){
  var st=jbObGet(),el=document.getElementById('jbObList');
  if(!st||st.closed||!currentUser||demoMode){if(el)el.remove();return}
  // Read progress off the card the coach started on
  var c=null;games.forEach(function(gm){(gm.cards||[]).forEach(function(x){if(x.id===st.cardId)c=x})});
  if(!c)c=cards[activeIdx];
  if(c){var sg=jbObSig(c),now=Math.round((Date.now()-st.t0)/1000),ch=false;
    if(!st.done.look&&sg.f!==st.base.f){st.done.look=now;ch=true;try{jbTrack('onboard_step',{step:'look',secs:now,goal:st.goal})}catch(_){}}
    if(!st.done.route&&sg.r!==st.base.r){st.done.route=now;ch=true;try{jbTrack('onboard_step',{step:'route',secs:now,goal:st.goal})}catch(_){}}
    if(!st.done.name&&sg.n&&sg.n!==st.base.n&&!/^Sample:/i.test(sg.n)){st.done.name=now;ch=true;st.libHint=true;try{jbTrack('onboard_step',{step:'name',secs:now,goal:st.goal})}catch(_){}}
    if(ch)jbObSet(st)}
  var steps=jbObSteps(st),n=steps.filter(function(x){return st.done[x[0]]}).length,all=n===steps.length;
  if(all&&!st.completeSent){st.completeSent=true;jbObSet(st);try{jbTrack('onboard_complete',{secs:Math.round((Date.now()-st.t0)/1000),goal:st.goal})}catch(_){}}
  if(!el){el=document.createElement('aside');el.id='jbObList';el.className='jbob-list';el.setAttribute('aria-label','Getting started checklist');document.body.appendChild(el);
    el.addEventListener('click',function(e){var b=e.target.closest('[data-ob]');if(!b)return;var a=b.getAttribute('data-ob'),s2=jbObGet();if(!s2)return;
      if(a==='close'){s2.closed=true;jbObSet(s2);try{jbTrack(all?'onboard_closed':'onboard_dismissed',{done:Object.keys(s2.done).length,goal:s2.goal})}catch(_){}el.remove();return}
      if(a==='min'){s2.min=!s2.min;jbObSet(s2);jbObUpdate();return}
      if(a==='lib'){if(libCollapsed){libCollapsed=false;try{localStorage.setItem('v2libCollapsed','0')}catch(_){}render()}s2.libHint=false;jbObSet(s2);jbObUpdate();return}
      if(a==='sheet'){openPlaySheet();return}
      if(a==='install'){if(typeof jbOpenInstallSheet==='function')jbOpenInstallSheet();return}
      if(a==='pb'){cardToPlaybook();return}
      if(a==='export'){var tm=document.getElementById('btnExportMenu');if(tm)tm.click();return}
    });
  }
  var h='<div class="jbob-h"><b>'+(all?'You&rsquo;re set up':'Your first card')+'</b><span>'+n+' of '+steps.length+'</span>'+
    '<button type="button" data-ob="min" aria-label="'+(st.min?'Expand':'Collapse')+' checklist">'+(st.min?'&#9650;':'&#9660;')+'</button><button type="button" data-ob="close" aria-label="Close checklist">&times;</button></div>'+
    '<div class="jbob-bar"><i style="width:'+Math.round(100*n/steps.length)+'%"></i></div>';
  if(!st.min){
    if(all){h+='<p class="jbob-done">Nice work. Your card is saved in the Library on the right. Next time, start with <b>+ Card</b> at the bottom or <b>+ File</b> for a new opponent.</p>'+
      '<div class="jbob-next"><button type="button" data-ob="sheet">Make a play sheet</button><button type="button" data-ob="install">Make an install sheet</button><button type="button" data-ob="pb">Add to Playbook</button></div>'}
    else{h+='<ol>';var first=true;steps.forEach(function(x){var d=!!st.done[x[0]],cur=!d&&first;if(cur)first=false;
      h+='<li class="'+(d?'done':cur?'cur':'')+'"><span class="jbob-ck" aria-hidden="true">'+(d?'&#10003;':'')+'</span><div><b>'+x[1]+'</b>'+(cur?'<small>'+x[2]+'</small>':'')+
        (cur&&(x[0]==='sheet'||x[0]==='pb'||x[0]==='export')?'<button type="button" class="jbob-go" data-ob="'+x[0]+'">'+(x[0]==='export'?'Open Export':'Do it now')+'</button>':'')+'</div></li>'});
      h+='</ol>';
      if(st.libHint)h+='<p class="jbob-tip">Saved automatically. Your files and cards live in the <button type="button" data-ob="lib">Library</button> on the right.</p>'}
  }
  el.innerHTML=h;el.classList.toggle('min',!!st.min);
}

// Check for ?share= URL parameter — render share viewer instead of normal app
var shareParam=new URLSearchParams(window.location.search).get('share');
if(shareParam&&supabase){
  // Hide auth screen and landing page immediately for share links
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('landing-page').classList.add('hidden');
  supabase.from('shares').select('data').eq('id',shareParam).single().then(function(res){
    if(res.error||!res.data){
      document.body.innerHTML='<div style="text-align:center;padding:80px 20px;font-family:Arial,sans-serif;color:#333"><h2>Share not found</h2><p style="color:#888;margin-top:8px">This link may have expired or been removed.</p><a href="'+window.location.pathname+'" style="display:inline-block;margin-top:16px;color:#8b5cf6;font-weight:600">← Back to Juice Box Football</a></div>';
      return;
    }
    renderShareViewer(res.data.data);
  });
}else{
  initAuth();
  // Don't render app until auth resolves — landing page shows for logged-out users
}
})();
