const CACHE = 'dholfeqar-pwa-v103';
const ASSETS = ['./', './index.html', './style.css', './app.js', './push-notifications.js', './manifest.webmanifest', './assets/academy-icon.svg', './assets/app-icon.svg', './assets/academy-banner.svg', './assets/academy-logo.svg'];

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch (_) { payload = { title: 'منصة أ. ذوالفقار التعليمية', body: event.data ? event.data.text() : '' }; }
  const title = payload.title || 'منصة أ. ذوالفقار التعليمية';
  const options = {
    body: payload.body || 'لديك إشعار جديد من الأكاديمية.',
    icon: './assets/app-icon.svg',
    badge: './assets/academy-icon.svg',
    tag: payload.tag || 'academy-announcement',
    renotify: true,
    data: { url: payload.url || '/' },
    dir: 'rtl',
    lang: 'ar'
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ('navigate' in client && client.url !== target) await client.navigate(target);
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(event.request, copy));
    }
    return response;
  }).catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html'))));
});
