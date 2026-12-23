// TEST SITE ONLY: the Look switch (Today / New) and the New look's size setting (Compact / Comfortable / Large).
// The choice is kept on this device. Large is the starting size on a touch screen, Comfortable on a laptop.
(function(){
  var K='jbLook2',KD='jbLook2Size',root=document.documentElement,touch=matchMedia('(pointer:coarse)').matches;
  function get(k,d){try{return localStorage.getItem(k)||d}catch(e){return d}}
  function set(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function apply(){var lk=get(K,'today'),on=lk==='new',sz=get(KD,touch?'large':'comfortable');root.classList.toggle('jb-look3',lk==='picked');var tl=get('jbLook2Pal','today');['figma','procreate','linear','raycast','linacc'].forEach(function(n){root.classList.toggle('jb-pal-'+n,tl===n)});var sel=get('jbLook2Sel','gray');['white','gray','line','bar'].forEach(function(k){root.classList.toggle('jb-sel-'+k,sel===k)});
    root.classList.toggle('jb-look2',on);root.classList.toggle('jb-d-compact',on&&sz==='compact');root.classList.toggle('jb-d-large',on&&sz==='large');
    var w=document.getElementById('jbLook');if(!w)return;w.classList.toggle('min',!on);w.classList.toggle('pk',lk==='picked');w.querySelectorAll('[data-t]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-t')===tl)});w.querySelectorAll('[data-sel]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-sel')===sel)});
    w.querySelectorAll('[data-l]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-l')===lk)});
    w.querySelectorAll('[data-s]').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-s')===sz)});
    try{window.dispatchEvent(new Event('resize'))}catch(e){}}
  function build(){if(document.getElementById('jbLook')||!document.body)return;var w=document.createElement('div');w.id='jbLook';w.setAttribute('role','group');w.setAttribute('aria-label','Design test');
    w.innerHTML='<div class="r t"><span>Colors</span><button type="button" data-t="today">Today</button><button type="button" data-t="figma">Figma</button><button type="button" data-t="procreate">Procreate</button><button type="button" data-t="linear">Linear</button><button type="button" data-t="linacc">Linear accent</button><button type="button" data-t="raycast">Raycast</button></div><div class="r"><span>Look</span><button type="button" data-l="today">Today</button><button type="button" data-l="picked">Picked</button><button type="button" data-l="new">Full</button></div>'+
      '<div class="r sel"><span>Selected</span><button type="button" data-sel="white">White</button><button type="button" data-sel="gray">Gray</button><button type="button" data-sel="line">Outline</button><button type="button" data-sel="bar">Bar</button></div>'+
      '<div class="r"><span>Size</span><button type="button" data-s="compact">Compact</button><button type="button" data-s="comfortable">Comfortable</button><button type="button" data-s="large">Large</button></div>';
    w.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if(b.dataset.l)set(K,b.dataset.l);if(b.dataset.s)set(KD,b.dataset.s);if(b.dataset.sel)set('jbLook2Sel',b.dataset.sel);if(b.dataset.t)set('jbLook2Pal',b.dataset.t);apply()});
    document.body.appendChild(w);apply()}
  apply();document.addEventListener('DOMContentLoaded',build);setInterval(build,2000);
})();
