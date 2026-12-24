const CACHE_NAME = 'clube-do-jogo-v8';
const APP_SHELL = ['/offline.html', '/manifest.webmanifest', '/icons/club-do-jogo-192.png', '/icons/club-do-jogo-512.png'];

self.addEventListener('install', event => {
  if (event.addRoutes) event.waitUntil(event.addRoutes({ condition: { urlPattern: '/_next/static/*' }, source: 'network' }).catch(() => {}));
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

const cacheVersion = key => Number(/^clube-do-jogo-v(\d+)$/.exec(key)?.[1]);

function dropCaches(unwanted) {
  return caches.keys().then(keys => Promise.all(keys.filter(unwanted).map(key => caches.delete(key))));
}

self.addEventListener('activate', event => {
  event.waitUntil(
    dropCaches(key => key.startsWith('clube-do-jogo-') && key !== CACHE_NAME).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/') || url.pathname.startsWith('/api/') || url.searchParams.has('_rsc')) return;

  if (request.mode === 'navigate') {
    event.waitUntil(dropCaches(key => cacheVersion(key) < cacheVersion(CACHE_NAME)));
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
    return;
  }

  const publicAsset = /^\/(icons|themes|patterns)\//.test(url.pathname) || ['/game-placeholder.svg','/reward-unlock.svg'].includes(url.pathname);
  if (publicAsset && request.destination === 'image') {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(async cache => {
            await cache.put(request, copy);
            const keys=await cache.keys();
            const removable=keys.filter(key=>!APP_SHELL.includes(new URL(key.url).pathname));
            await Promise.all(removable.slice(0,Math.max(0,keys.length-128)).map(key=>cache.delete(key)));
          }));
        }
        return response;
      })),
    );
  }
});

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = payload.title || 'Clube do Jogo';
  const options = {
    body: payload.body || 'Ha uma novidade no clube.',
    icon: '/icons/club-do-jogo-192.png',
    badge: '/icons/club-do-jogo-badge.png',
    tag: payload.tag || 'clube-do-jogo',
    renotify: true,
    data: { url: payload.url || '/jogo-do-mes?section=timeline' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/inicio', self.location.origin);
  const targetUrl = target.origin === self.location.origin ? target.href : self.location.origin + '/inicio';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      const openClient = clientList.find(client => 'focus' in client);
      if (openClient) {
        const focused = openClient.focus();
        if (openClient.url === targetUrl || typeof openClient.navigate !== 'function') return focused;
        return focused.then(client => client.navigate(targetUrl)).catch(() => {});
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
