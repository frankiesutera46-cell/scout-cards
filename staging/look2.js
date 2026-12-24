/* TEST: Colors (Live / Linear) and Sidebar (Live / New) switches. Remembered per browser. */
(function(){function g(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}}function st(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function fold(){if(g('jbSb2Folded','')||g('jbSidebar','new')!=='new')return;var done=0;['look','field'].forEach(function(k){var b=document.querySelector('.setup-panel .sp-fold[data-spsec="'+k+'"][aria-expanded="true"]');if(b){b.click();done++}});
  if(document.querySelector('.setup-panel .sp-fold[data-spsec="look"]'))st('jbSb2Folded','1')}
function apply(){var c=g('jbColors','linear'),s=g('jbSidebar','new'),r=document.documentElement;r.classList.toggle('jb-lin',c==='linear');r.classList.toggle('jb-sb2',s==='new');
  var w=document.getElementById('jbCol');if(w)w.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',(b.dataset.c&&b.dataset.c===c)||(b.dataset.s&&b.dataset.s===s))})}
function add(){fold();if(!document.body||document.getElementById('jbCol'))return;var w=document.createElement('div');w.id='jbCol';
w.innerHTML='<div class="rw"><span>COLORS</span><button type="button" data-c="live">Live</button><button type="button" data-c="linear">Linear</button></div><div class="rw"><span>DESIGN</span><button type="button" data-s="live">Live</button><button type="button" data-s="new">New</button></div>';
w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if(b.dataset.c)st('jbColors',b.dataset.c);if(b.dataset.s){st('jbSidebar',b.dataset.s);if(b.dataset.s==='new')st('jbSb2Folded','')}apply();fold()});document.body.appendChild(w);apply()}
apply();document.addEventListener('DOMContentLoaded',add);setInterval(add,1500)})();

/* ---- New sidebar, round 2 (only when Sidebar = New) ---- */
(function(){
var ptOpen=false,styleOpen=false,busy=false,mo=null,prog=false;
function on(){return document.documentElement.classList.contains('jb-sb2')}
var IC={oval:'<svg class="jbic" viewBox="0 0 16 12"><ellipse cx="8" cy="6" rx="6.5" ry="4.5"/></svg>',circle:'<svg class="jbic" viewBox="0 0 16 12"><circle cx="8" cy="6" r="4.8"/></svg>',letters:'<span class="jbtx">A</span>'};
var DIC={'':'<span class="jbtx">A</span>',circle:IC.circle,x:'<span class="jbtx">&#x2715;</span>'};
function icons(p){
  p.querySelectorAll('[data-sposhape]').forEach(function(b){var k=b.getAttribute('data-sposhape');if(IC[k]&&!b.dataset.jbic){b.dataset.jbic=b.textContent;b.innerHTML=IC[k];b.setAttribute('aria-label',b.dataset.jbic)}});
  p.querySelectorAll('[data-spdshape]').forEach(function(b){var k=b.getAttribute('data-spdshape')||'';if(DIC[k]!=null&&!b.dataset.jbic){b.dataset.jbic=b.textContent;b.innerHTML=DIC[k];b.setAttribute('aria-label',b.dataset.jbic)}});
}
function playType(p){
  var tags=p.querySelectorAll('.tag-btn');if(!tags.length)return;
  var grid=tags[0].closest('.sp-pills');if(!grid)return;grid.classList.add('jb-hide');
  var w=p.querySelector('.jb-pt');if(!w){w=document.createElement('div');w.className='jb-pt';grid.parentNode.insertBefore(w,grid.nextSibling)}
  var sel=[].filter.call(tags,function(t){return t.classList.contains('on')}).map(function(t){return t.textContent.trim()});
  var h='<button type="button" class="jb-pt-btn" aria-haspopup="true" aria-expanded="'+ptOpen+'"><span class="k">Type</span><span class="v'+(sel.length?'':' none')+'">'+(sel.length?sel.join(' · '):'Pick play type')+'</span><span class="cv">&#9662;</span></button>';
  if(ptOpen){h+='<div class="jb-pt-menu" role="menu">';[].forEach.call(tags,function(t,i){var o=t.classList.contains('on');h+='<button type="button" role="menuitemcheckbox" aria-checked="'+o+'" data-jbi="'+i+'" class="'+(o?'on':'')+'"><span class="bx">'+(o?'&#10003;':'')+'</span>'+t.textContent.trim()+'</button>'});h+='</div>'}
  if(w.innerHTML!==h)w.innerHTML=h;
  if(!w.dataset.b){w.dataset.b=1;w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;e.stopPropagation();
    if(b.classList.contains('jb-pt-btn')){ptOpen=!ptOpen;run();return}
    var i=b.getAttribute('data-jbi');if(i!=null){var t=document.querySelectorAll('#setupPanel .tag-btn')[+i];if(t){prog=true;try{t.click()}finally{prog=false}}setTimeout(run,0)}})}
}
function flipReset(p){var f=p.querySelector('#bFlip');if(f){var r=f.closest('.sp-row');if(r)r.classList.add('jb-hide')}}
function style(p){
  var look=p.querySelector('.sp-sec[data-sec="look"]'),field=p.querySelector('.sp-sec[data-sec="field"]');if(!look&&!field)return;
  var first=look||field,row=p.querySelector('.jb-style-row');
  if(!row){row=document.createElement('div');row.className='jb-style-row';first.parentNode.insertBefore(row,first)}
  var sum=[look,field].map(function(s){var x=s&&s.querySelector('.sp-sum');return x?x.textContent:''}).filter(Boolean).join(' · ')||'Markers, shape, header, field';
  var rh='<button type="button" class="jb-style-btn'+(styleOpen?' open':'')+'" aria-expanded="'+styleOpen+'"><span class="k">STYLE</span><span class="v">'+sum.replace(/</g,'&lt;')+'</span><span style="opacity:.6">&#9656;</span></button>';if(row.innerHTML!==rh)row.innerHTML=rh;
  row.firstChild.onclick=function(e){e.stopPropagation();styleOpen=!styleOpen;run()};
  var pop=document.getElementById('jbStylePop');
  if(!styleOpen){[look,field].forEach(function(s){if(s){s.classList.add('jb-hide');if(pop&&s.parentNode===pop)row.parentNode.insertBefore(s,row.nextSibling)}});if(pop)pop.remove();return}
  // open: make sure both sections are unfolded (one click each, the app re-renders), then float them
  var shut=[look,field].filter(function(s){return s&&s.classList.contains('shut')});
  if(shut.length){var b=shut[0].querySelector('.sp-fold');if(b){prog=true;busy=false;try{b.click()}finally{prog=false}return}}
  if(!pop){pop=document.createElement('div');pop.id='jbStylePop';p.appendChild(pop)}
  [look,field].forEach(function(s){if(s){s.classList.remove('jb-hide');if(s.parentNode!==pop)pop.appendChild(s)}});
  var r=p.getBoundingClientRect(),br=row.getBoundingClientRect();pop.style.left=(r.right+8)+'px';pop.style.top=Math.max(96,Math.min(br.top-8,window.innerHeight-pop.offsetHeight-40))+'px';
}
function run(){if(busy)return;busy=true;try{var p=document.getElementById('setupPanel');
  if(!p)return;
  if(!on()){var pp=document.getElementById('jbStylePop');if(pp){var sr=p.querySelector('.jb-style-row');[].slice.call(pp.children).forEach(function(s){p.insertBefore(s,sr?sr.nextSibling:null)});pp.remove()}
    p.querySelectorAll('.jb-pt,.jb-style-row').forEach(function(x){x.remove()});p.querySelectorAll('.jb-hide').forEach(function(x){x.classList.remove('jb-hide')});
    p.querySelectorAll('[data-jbic]').forEach(function(b){b.textContent=b.dataset.jbic;delete b.dataset.jbic});ptOpen=styleOpen=false;return}
  icons(p);playType(p);flipReset(p)}finally{busy=false;if(mo)mo.takeRecords()}}
document.addEventListener('click',function(e){if(prog)return;var ch=false;
  if(ptOpen&&!e.target.closest('.jb-pt')){ptOpen=false;ch=true}
  if(styleOpen&&!e.target.closest('#jbStylePop')&&!e.target.closest('.jb-style-row')&&!e.target.closest('#jbCol')){styleOpen=false;ch=true}
  if(ch)run()},true);
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&(ptOpen||styleOpen)){ptOpen=styleOpen=false;run()}});
mo=new MutationObserver(function(){if(!busy)setTimeout(run,0)});mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
window.addEventListener('resize',run);setInterval(run,1000);
})();

/* ---- New design sweep: every outlined control outside the toolbars gets the same treatment ---- */
(function(){
var SEL='button,select,textarea,[role="button"],input:not([type]),input[type="text"],input[type="search"],input[type="number"],input[type="email"],input[type="password"],input[type="url"],input[type="tel"]';
function alpha(c){var m=c.match(/rgba?\(([^)]+)\)/);if(!m)return c==='transparent'?0:1;var p=m[1].split(',');return p.length>3?parseFloat(p[3]):1}
function lum(c){var m=c.match(/rgba?\(([^)]+)\)/);if(!m)return 0;var p=m[1].split(',').map(parseFloat);return (0.2126*p[0]+0.7152*p[1]+0.0722*p[2])/255}
function lightBehind(el){for(var e=el.parentElement;e&&e!==document.documentElement;e=e.parentElement){var b=getComputedStyle(e).backgroundColor;if(alpha(b)>0.5)return lum(b)>0.6}return false}
function isOn(el){return el.classList.contains('on')||el.classList.contains('active')||el.classList.contains('sel')||el.getAttribute('aria-pressed')==='true'||el.getAttribute('aria-checked')==='true'||el.getAttribute('aria-selected')==='true'}
var CL=['jb-nb','jb-nf','jb-onf','jb-nfl','jb-acc'];
function sweep(){
  var root=document.documentElement;
  if(!root.classList.contains('jb-sb2')&&!root.classList.contains('jb-lin')){document.querySelectorAll('.jb-nb,.jb-nf,.jb-onf,.jb-nfl,.jb-acc').forEach(function(e){e.classList.remove.apply(e.classList,CL)});return}
  document.querySelectorAll(SEL).forEach(function(el){
    if(!el.offsetParent||el.closest('#jbCol,.fc-btn,.jb-pt,.jb-pt-menu')||el.classList.contains('fc-btn'))return;
    if(el.style.background||el.style.backgroundColor)return;            // color swatches keep their look
    var had=CL.filter(function(c){return el.classList.contains(c)});
    if(had.length)el.classList.remove.apply(el.classList,had);
    var s=getComputedStyle(el),w=parseFloat(s.borderTopWidth)||0,bc=s.borderTopColor,bg=s.backgroundColor;
    var add=[];
    var lt=lightBehind(el);
    if(w>=1&&s.borderTopStyle==='solid'&&alpha(bc)>0.05){
      add.push('jb-nb');
      if(isOn(el)){if(alpha(bg)<0.55||/rgba\(13[0-9], ?9[0-9], ?24[0-9], ?0\.[0-4]/.test(bg))add.push('jb-onf')}
      else if(lt){if(alpha(bg)<0.08||lum(bg)>0.97)add.push('jb-nfl')}
      else if(alpha(bg)<0.08)add.push('jb-nf');
    }
    if(/rgb\((139, 92, 246|157, 115, 248|124, 58, 237)\)/.test(bg))add.push('jb-acc');
    if(add.length)el.classList.add.apply(el.classList,add);
  });
}
var t=null;function soon(){if(t)return;t=setTimeout(function(){t=null;sweep()},120)}
new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==='attributes'&&m.target.classList&&(m.attributeName==='class')&&/jb-(nb|nfl|nf|onf|acc)/.test(m.target.className)&&m.oldValue&&m.oldValue.replace(/ ?jb-(nb|nfl|nf|onf|acc)/g,'')===m.target.className.replace(/ ?jb-(nb|nfl|nf|onf|acc)/g,''))continue;soon();return}})
  .observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['class','aria-pressed','aria-checked','aria-selected']});
setInterval(sweep,1500);document.addEventListener('DOMContentLoaded',sweep);
})();
