/* TEST: Live / Linear color switch. Remembered per browser. */
(function(){var K='jbColors';function get(){try{return localStorage.getItem(K)||'linear'}catch(e){return 'linear'}}
function apply(){var v=get();document.documentElement.classList.toggle('jb-lin',v==='linear');var w=document.getElementById('jbCol');if(w)w.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.c===v)})}
function add(){if(!document.body||document.getElementById('jbCol'))return;var w=document.createElement('div');w.id='jbCol';
w.innerHTML='<span>COLORS</span><button type="button" data-c="live">Live</button><button type="button" data-c="linear">Linear</button>';
w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;try{localStorage.setItem(K,b.dataset.c)}catch(x){}apply()});document.body.appendChild(w);apply()}
apply();document.addEventListener('DOMContentLoaded',add);setInterval(add,1500)})();
