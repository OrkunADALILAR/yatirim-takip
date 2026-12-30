/* Dosyalar ilk açılışta cihaza alınır, sonra internet olmadan da açılır. Kayıtlar buradan geçmez. */
const V = 'yatirim-c9dd1d4f66', FILES = ["./", "app.js", "hesap.js", "icon-180.png", "icon-192.png", "icon-512.png", "kurlar.json", "manifest.webmanifest", "uygulama.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('yatirim-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(V).then(c => c.match(key, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
