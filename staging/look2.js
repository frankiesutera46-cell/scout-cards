/* TEST: Borders On / Off switch. Remembered per browser. */
(function(){
var K='jbBorders2';function get(){try{return localStorage.getItem(K)||'bars'}catch(e){return 'bars'}}
var SEL='button,select,textarea,[role="button"],input:not([type]),input[type="text"],input[type="search"],input[type="number"],input[type="email"],input[type="password"],input[type="url"],input[type="tel"],input[type="date"]';
var done=new WeakSet();
function alpha(c){var m=c.match(/rgba?\(([^)]+)\)/);if(!m)return c==='transparent'?0:1;var p=m[1].split(',');return p.length>3?parseFloat(p[3]):1}
function lum(c){var m=c.match(/rgba?\(([^)]+)\)/);if(!m)return 0;var p=m[1].split(',').map(parseFloat);return (0.2126*p[0]+0.7152*p[1]+0.0722*p[2])/255}
function lightBehind(el){for(var e=el.parentElement;e&&e!==document.documentElement;e=e.parentElement){var b=getComputedStyle(e).backgroundColor;if(alpha(b)>0.5)return lum(b)>0.6}return false}
function isOn(el){return /(^| )(on|active|sel)( |$)/.test(el.className)||['aria-pressed','aria-checked','aria-selected'].some(function(a){return el.getAttribute(a)==='true'})}
// Each control is looked at once, in its resting (not picked) look, so nothing flickers on hover or when it is picked.
function sweep(){
  if(get()!=='off')return;
  document.querySelectorAll(SEL).forEach(function(el){
    if(done.has(el)||!el.offsetParent||el.closest('#jbCol'))return;
    if(el.style.background||el.style.backgroundColor||el.style.borderColor)return; // swatches and anything colored by hand
    var s=getComputedStyle(el),had=el.classList.contains('jb-nb');
    if(!had&&!(parseFloat(s.borderTopWidth)>=1&&s.borderTopStyle==='solid'&&alpha(s.borderTopColor)>0.05))return;
    var lt=lightBehind(el);el.classList.add('jb-nb');
    if(isOn(el)){if(alpha(s.backgroundColor)<0.08)el.classList.add(lt?'jb-nfl':'jb-nf');return}  // look again once it is not picked
    done.add(el);
    if(alpha(s.backgroundColor)<0.08||(lt&&lum(s.backgroundColor)>0.97))el.classList.add(lt?'jb-nfl':'jb-nf');
  });
}
function apply(){var v=get();document.documentElement.classList.toggle('jb-nob',v==='off');document.documentElement.classList.toggle('jb-bars',v==='bars');var w=document.getElementById('jbCol');if(w)w.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.b===v)});sweep()}
function add(){if(!document.body||document.getElementById('jbCol'))return;var w=document.createElement('div');w.id='jbCol';
  w.innerHTML='<span>BORDERS</span><button type="button" data-b="on">On</button><button type="button" data-b="off">Off</button><button type="button" data-b="bars">Bars</button>';
  w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;try{localStorage.setItem(K,b.dataset.b)}catch(x){}apply()});document.body.appendChild(w);apply()}
var t=null;new MutationObserver(function(){if(t)return;t=setTimeout(function(){t=null;sweep()},80)}).observe(document.documentElement,{childList:true,subtree:true});
apply();document.addEventListener('DOMContentLoaded',add);setInterval(function(){add();sweep()},1500);
})();
