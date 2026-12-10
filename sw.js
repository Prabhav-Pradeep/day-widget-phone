// Offline support for the phone app: network first (so updates arrive), cache as fallback.
const CACHE = 'day-widget-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'assets/icon.png',
  'js/core.js', 'js/today.js', 'js/focus.js', 'js/sos.js', 'js/rituals.js', 'js/progress.js',
  'js/vendor/qrcode.js', 'js/sync.js', 'js/app.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // GitHub API calls go straight to the network
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((ws) => (ws[0] ? ws[0].focus() : self.clients.openWindow('./'))));
});
