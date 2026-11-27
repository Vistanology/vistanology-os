/* global self, caches, URL, fetch, Response, __VISTA_STATIC_BUILD__ */
const { version, assets } = __VISTA_STATIC_BUILD__;
const prefix = 'vista-public-';
const cacheName = prefix + version;
const staticPaths = new Set(assets);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith(prefix) && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'install-update') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return await cache.match('/index.html') ?? Response.error();
    }));
    return;
  }
  if (!url.search && staticPaths.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      await cache.match(url.pathname) ?? fetch(request)));
  }
});
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Vista Saúde', {
    body: 'Há um novo aviso na sua central.',
    icon: '/vista-192.png',
    badge: '/vista-192.png',
    tag: 'vista-saude-avisos',
    renotify: false,
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin && new URL(client.url).pathname === '/');
    if (!existing) return self.clients.openWindow('/?central=avisos');
    await existing.focus();
    existing.postMessage({ type: 'open-notices' });
    return existing;
  }));
});
