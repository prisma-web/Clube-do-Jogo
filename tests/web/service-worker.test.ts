import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

type Route = { condition: { urlPattern: string }; source: string };
type Listener = (event: {
  request?: Request;
  respondWith?(response: Promise<Response>): void;
  waitUntil(promise: Promise<unknown>): void;
  addRoutes?(route: Route): Promise<void>;
}) => void;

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
    keys: async () => [],
  };
  const context = {
    self: {
      location: { origin: 'https://clube.test' },
      addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
      skipWaiting: async () => undefined,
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
  const handles = (path: string, destination: RequestDestination) => {
    const request = new Request(`https://clube.test${path}`);
    Object.defineProperty(request, 'destination', { value: destination });
    let handled = false;
    listeners.get('fetch')!({ request, respondWith: () => { handled = true; }, waitUntil: () => undefined });
    return handled;
  };
  const install = async (addRoutes?: (route: Route) => Promise<void>) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.get('install')!({ waitUntil: promise => { done = Promise.all([done, promise]); }, ...(addRoutes ? { addRoutes } : {}) });
    await done;
  };
  return { handles, install, navigate, puts };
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

test('the browser loads build files without the worker, and the worker still keeps the club art', () => {
  const sw = loadServiceWorker(async () => new Response('file'));
  expect(sw.handles('/_next/static/chunks/app.js', 'script')).toBe(false);
  expect(sw.handles('/_next/static/chunks/app.css', 'style')).toBe(false);
  expect(sw.handles('/_next/static/media/geist.woff2', 'font')).toBe(false);
  expect(sw.handles('/icons/club-do-jogo-192.png', 'image')).toBe(true);
});

test('a browser with static routing never wakes the worker for build files', async () => {
  const routes: Route[] = [];
  await loadServiceWorker(async () => new Response('')).install(async route => { routes.push(route); });
  expect(routes).toEqual([{ condition: { urlPattern: '/_next/static/*' }, source: 'network' }]);
});

test('the worker installs without static routing, or when the browser refuses the route', async () => {
  const sw = loadServiceWorker(async () => new Response(''));
  await sw.install();
  await sw.install(async () => { throw new TypeError('refused'); });
});
