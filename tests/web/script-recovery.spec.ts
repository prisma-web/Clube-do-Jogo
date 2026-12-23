import { expect, test, type Page } from '@playwright/test';
import { createServer, request as ask } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { hydrated } from './hydration';

test.use({ serviceWorkers: 'block' });
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function visitLosingScripts(page: Page, isLost: (visits: number) => boolean) {
  const seen = { visits: 0 };
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.visits += 1; });
  await page.route('**/_next/static/**/*.js*', route => (isLost(seen.visits) ? route.abort('aborted') : route.continue()));
  await page.goto('/sobre');
  return seen;
}

test('a page that lost its scripts loads again and works', async ({ page }) => {
  const seen = await visitLosingScripts(page, visits => visits === 1);
  await expect.poll(() => seen.visits, { timeout: 15_000 }).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(seen.visits).toBe(2);
});

test('a page that lost one script before its styles arrived loads again and works', async ({ page }) => {
  let visits = 0;
  let onLost = () => {};
  const lost = new Promise<void>(resolve => { onLost = resolve; });
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) visits += 1; });
  await page.exposeFunction('scriptLost', () => onLost());
  await page.addInitScript(() => document.addEventListener('error', event => {
    if (event.target instanceof HTMLScriptElement) (window as unknown as { scriptLost: () => void }).scriptLost();
  }, true));
  await page.route('**/_next/static/chunks/turbopack-*.js*', route => (visits === 1 ? route.abort('aborted') : route.continue()));
  await page.route('**/_next/static/**/*.css*', async route => { if (visits === 1) await lost; await route.continue(); });
  await page.goto('/sobre');
  await expect.poll(() => visits, { timeout: 20_000 }).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(visits).toBe(2);
});

test('a page whose scripts never arrive loads again only once', async ({ page }) => {
  const seen = await visitLosingScripts(page, () => true);
  await expect.poll(() => seen.visits, { timeout: 15_000 }).toBe(2);
  await page.waitForTimeout(12_000);
  expect(seen.visits).toBe(2);
});

test('a running page stays put when a late script is lost', async ({ page }) => {
  const seen = await visitLosingScripts(page, () => false);
  await hydrated(page.locator('body a').first());
  await page.route('**/_next/static/lost.js', route => route.abort('aborted'));
  await page.evaluate(() => new Promise(resolve => {
    const script = document.createElement('script');
    script.src = '/_next/static/lost.js';
    script.onerror = resolve;
    document.head.append(script);
  }));
  await page.waitForTimeout(12_000);
  expect(seen.visits).toBe(1);
});

test('a page with a script that never answers loads again and works', async ({ page }) => {
  let visits = 0;
  let stuck = '';
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) visits += 1; });
  await page.route('**/_next/static/**/*.js*', route => {
    if (visits > 1 || route.request().resourceType() !== 'script') return route.continue();
    stuck ||= route.request().url();
    return stuck === route.request().url() ? undefined : route.continue();
  });
  await page.goto('/sobre', { waitUntil: 'commit' });
  await expect.poll(() => visits, { timeout: 40_000 }).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(visits).toBe(2);
});

test('a page on a slow network, whose files keep arriving, is never loaded again', async ({ page }) => {
  test.setTimeout(120_000);
  let visits = 0;
  let held = 0;
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) visits += 1; });
  await page.route('**/_next/static/**/*.js*', async route => {
    if (held < 8) await new Promise(resolve => setTimeout(resolve, (held += 1) * 4_000));
    await route.continue();
  });
  const started = Date.now();
  await page.goto('/sobre', { waitUntil: 'commit' });
  await expect.poll(() => page.evaluate(() => 'appStarted' in document.documentElement.dataset), { timeout: 100_000 }).toBe(true);
  expect(Date.now() - started).toBeGreaterThan(25_000);
  expect(visits).toBe(1);
});

test('a page whose HTML was cut in the middle loads again and works', async ({ page, baseURL }) => {
  let visits = 0;
  const server = createServer((incoming, response) => {
    const forwarded = ask(new URL(incoming.url!, baseURL), { method: incoming.method, headers: { ...incoming.headers, host: new URL(baseURL!).host, 'accept-encoding': 'identity' } }, answer => {
      const cut = incoming.headers['sec-fetch-dest'] === 'document' && (visits += 1) === 1;
      if (!cut) return void answer.pipe(response.writeHead(answer.statusCode!, answer.headers));
      const parts: Buffer[] = [];
      answer.on('data', (part: Buffer) => parts.push(part));
      answer.on('end', () => {
        const html = Buffer.concat(parts);
        const bootEnd = html.indexOf('</script>', html.indexOf('id="theme-init"')) + '</script>'.length;
        const headers = { ...answer.headers };
        delete headers['content-length'];
        response.writeHead(200, headers).write(html.subarray(0, bootEnd));
        setTimeout(() => response.destroy(), 500);
      });
    });
    forwarded.on('error', () => response.destroy());
    incoming.pipe(forwarded);
  });
  server.on('upgrade', (incoming, socket) => {
    const { hostname, port } = new URL(baseURL!);
    const upstream = connect(Number(port), hostname, () => {
      upstream.write(`GET ${incoming.url} HTTP/1.1\r\n${Object.entries(incoming.headers).map(([name, value]) => `${name}: ${value}`).join('\r\n')}\r\n\r\n`);
      upstream.pipe(socket).pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/sobre`, { waitUntil: 'commit' });
    await expect.poll(() => visits, { timeout: 40_000 }).toBe(2);
    await hydrated(page.locator('body a').first());
    expect(visits).toBe(2);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
