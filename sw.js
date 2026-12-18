/* Juice Box Football — offline service worker.
   Strategy:
   - Same-origin app shell (index.html / styles.css / app.js / icons): network-first, so a fresh
     deploy is always picked up when online, falling back to the cached copy when offline. On a weak
     signal (a practice field) the network gets 4 seconds; past that the cached copy is used and the
     network answer, when it comes, still refreshes the cache for next time.
   - Cross-origin fonts / CDN libs (supabase, pdf.js, Google Fonts): cache-first.
   - Supabase API (auth + data): never touched — always straight to the network.
   Bump CACHE when this file's logic changes to drop old caches. */
var CACHE = 'jbf-v7';
var CORE = ['./', './index.html', './styles.css', './app.js', './playbook.js', './playbook.css',
            './jb-icon.svg', './jb-icon-white-256.png', './manifest.json', './icon-192.png', './vendor/bebas-neue-latin-400.woff2'];
var WAIT = 4000; // ms the network gets before a cached copy is used
// Asset URLs carry ?v=<deploy> (see the build script): a copy cached under another ?v= is still the right file offline.
function cached(req){ return caches.match(req).then(function(m){ return m || caches.match(req, { ignoreSearch: true }); }); }

self.addEventListener('install', function(e){
  self.skipWaiting();
  // Cache core files individually so one missing asset can't abort the whole precache.
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(CORE.map(function(u){ return c.add(u).catch(function(){}); }));
  }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){ if(k !== CACHE) return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch(_) { return; }
  // Supabase auth/data must always hit the network — never serve a cached session or rows.
  if(/supabase\.co$/.test(url.hostname)) return;

  if(url.origin === location.origin){
    // App shell: network-first → fresh when online, cached when offline or when the network is too slow.
    if(req.headers.get('range')) return; // video byte ranges: straight to the network
    var net = fetch(req).then(function(res){
      if(res && res.status === 200 && res.type === 'basic'){
        var copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(function(c){ return c.put(req, copy); }));
      }
      return res;
    });
    var fallback = function(){
      return cached(req).then(function(m){ return m || (req.mode === 'navigate' ? cached(new Request('./index.html')) : undefined); });
    };
    e.respondWith(new Promise(function(resolve){
      var done = false;
      function give(r){ if(!done && r){ done = true; resolve(r); } }
      var t = setTimeout(function(){ fallback().then(give); }, WAIT);
      net.then(function(res){ clearTimeout(t); give(res); })
        .catch(function(){ clearTimeout(t); fallback().then(function(m){ if(m) give(m); else if(!done){ done = true; resolve(Response.error()); } }); });
    }));
  } else {
    // Fonts / CDN libs: cache-first → instant offline once seen.
    e.respondWith(
      caches.match(req).then(function(m){
        return m || fetch(req).then(function(res){
          if(res && (res.status === 200 || res.type === 'opaque')){
            var copy = res.clone();
            caches.open(CACHE).then(function(c){ c.put(req, copy); });
          }
          return res;
        }).catch(function(){ return m; });
      })
    );
  }
});

// ----- Push notifications -----
// A coach sent plays, a message or a friend request (sent by the notify-email function). Show it, and
// tell any open Juice Box window so its lists refresh. A tap opens Juice Box at the right place.
self.addEventListener('push', function(e){
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch(_) { try { d = { body: e.data.text() }; } catch(__) {} }
  var opts = { body: String(d.body || ''), icon: 'icon-192.png', badge: 'icon-192.png', data: { url: String(d.url || '/') } };
  if(d.tag) opts.tag = String(d.tag);
  e.waitUntil(Promise.all([
    self.registration.showNotification(String(d.title || 'Juice Box Football'), opts),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
      list.forEach(function(c){ try { c.postMessage({ type: 'jb-push' }); } catch(_) {} });
    }).catch(function(){})
  ]));
});
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  var url = '/';
  try { var u = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin); if(u.origin === self.location.origin) url = u.pathname + u.search; } catch(_) {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
    for(var i = 0; i < list.length; i++){
      var c = list[i];
      if('focus' in c){ try { c.postMessage({ type: 'jb-open', url: url }); } catch(_) {} return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
