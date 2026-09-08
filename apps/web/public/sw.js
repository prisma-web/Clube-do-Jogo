const CACHE_NAME = 'clube-do-jogo-v6';
const APP_SHELL = ['/offline.html', '/manifest.webmanifest', '/icons/club-do-jogo-192.png', '/icons/club-do-jogo-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('clube-do-jogo-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/webpack-hmr') || url.pathname.startsWith('/api/') || url.searchParams.has('_rsc')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
    return;
  }

  const publicAsset = url.pathname.startsWith('/_next/static/') || /^\/(icons|themes|patterns)\//.test(url.pathname) || ['/game-placeholder.svg','/reward-unlock.svg'].includes(url.pathname);
  if (publicAsset && ['script', 'style', 'image', 'font'].includes(request.destination)) {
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
    badge: '/icons/club-do-jogo-192.png',
    tag: payload.tag || 'clube-do-jogo',
    renotify: true,
    data: { url: payload.url || '/jogo-do-mes?section=timeline' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/clubes', self.location.origin);
  const targetUrl = target.origin === self.location.origin ? target.href : self.location.origin + '/clubes';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      const openClient = clientList.find(client => 'focus' in client);
      if (openClient) {
        const focused = openClient.focus();
        // Só navega se a aba não estiver já na URL alvo, evitando recarregar e
        // perder o estado da página.
        if (openClient.url === targetUrl || typeof openClient.navigate !== 'function') return focused;
        return focused.then(client => client.navigate(targetUrl)).catch(() => {});
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
