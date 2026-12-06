// Hybrid Athlete service worker: network-first so updates show up immediately,
// with a cached copy for the gym when there's no signal. It never touches your data.
// Bump VERSION with every release (it must match APP_VERSION and the ?v= on the script tags in index.html).
const VERSION = '3.0.0';
const CACHE = 'hybrid-athlete-v' + VERSION;
const SCRIPTS = ['library', 'engine', 'app', 'editor'].map(n => `./js/${n}.js?v=${VERSION}`);
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', ...SCRIPTS];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(m => m || caches.match(req, { ignoreSearch: true })).then(m => m || caches.match('./index.html')))
  );
});
