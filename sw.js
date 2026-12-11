// Hybrid Athlete service worker: network-first so updates show up immediately,
// with a cached copy for the gym when there's no signal. It never touches your data.
// Bump VERSION with every release (it must match APP_VERSION and the ?v= on the script tags in index.html).
const VERSION = '3.3.0';
const CACHE = 'hybrid-athlete-v' + VERSION;
const SCRIPTS = ['library', 'engine', 'app', 'editor', 'templates', 'profiles', 'ai', 'paste', 'sync'].map(n => `./js/${n}.js?v=${VERSION}`);
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', ...SCRIPTS];
// sign-in/sync library (pinned version). Cached when possible; the app works without it (sync just waits).
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).then(() => c.add(new Request(SUPABASE_JS, { mode: 'cors' })).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.url === SUPABASE_JS) { // versioned, never changes: cache first
    e.respondWith(caches.match(req).then(m => m || fetch(req).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) } return res })));
    return;
  }
  if (new URL(req.url).origin !== self.location.origin) return; // Supabase API calls etc. go straight to the network
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(m => m || caches.match(req, { ignoreSearch: true })).then(m => m || caches.match('./index.html')))
  );
});
