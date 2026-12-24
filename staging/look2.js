/* TEST: Colors (Live / Linear) and Sidebar (Live / New) switches. Remembered per browser. */
(function(){function g(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}}function st(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function fold(){if(g('jbSb2Folded','')||g('jbSidebar','new')!=='new')return;var done=0;['look','field'].forEach(function(k){var b=document.querySelector('.setup-panel .sp-fold[data-spsec="'+k+'"][aria-expanded="true"]');if(b){b.click();done++}});
  if(document.querySelector('.setup-panel .sp-fold[data-spsec="look"]'))st('jbSb2Folded','1')}
function apply(){var c=g('jbColors','linear'),s=g('jbSidebar','new'),r=document.documentElement;r.classList.toggle('jb-lin',c==='linear');r.classList.toggle('jb-sb2',s==='new');
  var w=document.getElementById('jbCol');if(w)w.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',(b.dataset.c&&b.dataset.c===c)||(b.dataset.s&&b.dataset.s===s))})}
function add(){fold();if(!document.body||document.getElementById('jbCol'))return;var w=document.createElement('div');w.id='jbCol';
w.innerHTML='<div class="rw"><span>COLORS</span><button type="button" data-c="live">Live</button><button type="button" data-c="linear">Linear</button></div><div class="rw"><span>SIDEBAR</span><button type="button" data-s="live">Live</button><button type="button" data-s="new">New</button></div>';
w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if(b.dataset.c)st('jbColors',b.dataset.c);if(b.dataset.s){st('jbSidebar',b.dataset.s);if(b.dataset.s==='new')st('jbSb2Folded','')}apply();fold()});document.body.appendChild(w);apply()}
apply();document.addEventListener('DOMContentLoaded',add);setInterval(add,1500)})();
