import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// apps/web/public/sw.js: page navigations go to the network first (a cached page would keep
// running the previous deploy's code) and, offline, fall back to the offline page. Personalized
// pages are never cached.

type Listener = (event: { request: Request; respondWith(response: Promise<Response>): void; waitUntil(promise: Promise<unknown>): void }) => void;

function loadServiceWorker(network: () => Promise<Response>) {
  const listeners = new Map<string, Listener>();
  const store = new Map<string, Response>([
    ['https://clube.test/ranking', new Response('old deploy')],
    ['https://clube.test/offline.html', new Response('offline page')],
  ]);
  const puts: string[] = [];
  const cache = {
    put: async (request: Request) => { puts.push(request.url); },
    addAll: async () => undefined,
  };
  const context = {
    self: {
      location: { origin: 'https://clube.test' },
      addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    },
    caches: {
      open: async () => cache,
      match: async (request: Request | string) =>
        store.get(typeof request === 'string' ? `https://clube.test${request}` : request.url)?.clone(),
    },
    fetch: network,
    Response,
    URL,
  };
  vm.runInNewContext(readFileSync('apps/web/public/sw.js', 'utf8'), context);
  const navigate = async (url: string) => {
    const request = new Request(url);
    Object.defineProperty(request, 'mode', { value: 'navigate' });
    let response: Promise<Response> | undefined;
    listeners.get('fetch')!({ request, respondWith: value => { response = value; }, waitUntil: () => undefined });
    return (await response!).text();
  };
  return { navigate, puts };
}

test('page navigations serve the latest deploy when the network answers', async () => {
  const sw = loadServiceWorker(async () => new Response('new deploy'));
  expect(await sw.navigate('https://clube.test/ranking')).toBe('new deploy');
  expect(sw.puts).toEqual([]);
});

test('offline, a navigation shows the offline page, never a stale copy', async () => {
  const sw = loadServiceWorker(async () => { throw new TypeError('offline'); });
  expect(await sw.navigate('https://clube.test/ranking')).toBe('offline page');
});
