/* TEST: Top bar Live / New. Remembered per browser. Phones keep their own bar. */
(function(){var K='jbTopBar';function get(){try{return localStorage.getItem(K)||'new'}catch(e){return 'new'}}
window.JB_TOPBAR=get();
function paint(){var w=document.getElementById('jbCol');if(w)w.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.t===window.JB_TOPBAR)})}
function add(){if(!document.body||document.getElementById('jbCol'))return;var w=document.createElement('div');w.id='jbCol';
w.innerHTML='<span>TOP BAR</span><button type="button" data-t="live">Live</button><button type="button" data-t="new">New</button>';
w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;window.JB_TOPBAR=b.dataset.t;try{localStorage.setItem(K,b.dataset.t)}catch(x){}paint();window.dispatchEvent(new Event('jb-topbar'))});document.body.appendChild(w);paint()}
document.addEventListener('DOMContentLoaded',add);setInterval(add,1500)})();
