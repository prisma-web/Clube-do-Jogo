import { expect, test, type Page } from '@playwright/test';
import { createServer, request as ask, type ServerResponse } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { hydrated } from './hydration';

test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'parallel' });
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function visitLosingScripts(page: Page, isLost: (visits: number) => boolean) {
  const seen = { visits: 0 };
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.visits += 1; });
  await page.route('**/_next/static/**/*.js*', route => (isLost(seen.visits) ? route.abort('aborted') : route.continue()));
  await page.goto('/sobre');
  return seen;
}

const appStarted = (page: Page) => page.evaluate(() => 'appStarted' in (document.documentElement?.dataset ?? {}));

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
  await expect.poll(() => appStarted(page), { timeout: 100_000 }).toBe(true);
  expect(Date.now() - started).toBeGreaterThan(25_000);
  expect(visits).toBe(1);
});

type Answer = { document: boolean; path: string; headers: () => ServerResponse; body: Buffer };

async function behindProxy(baseURL: string, change: (answer: Answer) => boolean, visit: (origin: string) => Promise<void>) {
  const target = new URL(baseURL);
  const server = createServer((incoming, response) => {
    const forwarded = ask(new URL(incoming.url!, target), { method: incoming.method, headers: { ...incoming.headers, host: target.host, 'accept-encoding': 'identity' } }, answer => {
      const parts: Buffer[] = [];
      answer.on('data', (part: Buffer) => parts.push(part));
      answer.on('end', () => {
        const body = Buffer.concat(parts);
        const headers = { ...answer.headers };
        delete headers['content-length'];
        delete headers['transfer-encoding'];
        const start = () => response.writeHead(answer.statusCode!, headers);
        const handled = change({ document: incoming.headers['sec-fetch-dest'] === 'document', path: incoming.url!, headers: start, body });
        if (!handled) start().end(body);
      });
    });
    forwarded.on('error', () => response.destroy());
    incoming.pipe(forwarded);
  });
  server.on('upgrade', (incoming, socket) => {
    const upstream = connect(Number(target.port), target.hostname, () => {
      upstream.write(`GET ${incoming.url} HTTP/1.1\r\n${Object.entries(incoming.headers).map(([name, value]) => `${name}: ${value}`).join('\r\n')}\r\n\r\n`);
      upstream.pipe(socket).pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await visit(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('a page whose HTML was cut in the middle loads again and works', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  let visits = 0;
  await behindProxy(baseURL!, answer => {
    if (!answer.document || (visits += 1) > 1) return false;
    const response = answer.headers();
    response.write(answer.body.subarray(0, answer.body.indexOf('</script>', answer.body.indexOf('id="theme-init"')) + '</script>'.length));
    setTimeout(() => response.destroy(), 500);
    return true;
  }, async origin => {
    await page.goto(`${origin}/sobre`, { waitUntil: 'commit' });
    await expect.poll(() => visits, { timeout: 60_000 }).toBe(2);
    await hydrated(page.locator('body a').first());
    expect(visits).toBe(2);
  });
});

test('a page with one large file still arriving byte by byte is never loaded again', async ({ page, baseURL }) => {
  test.setTimeout(150_000);
  let visits = 0;
  let slow = '';
  await behindProxy(baseURL!, answer => {
    if (answer.document) visits += 1;
    if (!/_next\/static\/.*\.js/.test(answer.path)) return false;
    slow ||= answer.path;
    if (answer.path !== slow) return false;
    const response = answer.headers();
    const step = Math.ceil(answer.body.length / 40);
    let sent = 0;
    const drip = setInterval(() => {
      response.write(answer.body.subarray(sent, (sent += step)));
      if (sent < answer.body.length) return;
      clearInterval(drip);
      response.end();
    }, 1_000);
    return true;
  }, async origin => {
    const started = Date.now();
    await page.goto(`${origin}/sobre`, { waitUntil: 'commit' });
    await expect.poll(() => appStarted(page), { timeout: 100_000 }).toBe(true);
    expect(Date.now() - started).toBeGreaterThan(35_000);
    expect(visits).toBe(1);
  });
});

async function holdOneScript(page: Page, onCopy: (copies: number) => boolean = () => true) {
  const seen = { visits: 0, copies: 0 };
  let stuck = '';
  page.on('request', request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.visits += 1; });
  await page.route('**/_next/static/**/*.js*', route => {
    const request = route.request();
    if (seen.visits > 1) return route.continue();
    if (request.resourceType() === 'script') {
      stuck ||= request.url();
      return stuck === request.url() ? undefined : route.continue();
    }
    if (request.url() !== stuck) return route.continue();
    return onCopy((seen.copies += 1)) ? route.continue() : route.abort('failed');
  });
  return seen;
}

test('a page with a script that never answers loads again, even when the first check of the network fails', async ({ page }) => {
  test.setTimeout(150_000);
  const seen = await holdOneScript(page, copies => copies > 1);
  await page.goto('/sobre', { waitUntil: 'commit' });
  await expect.poll(() => seen.visits, { timeout: 100_000 }).toBe(2);
  expect(seen.copies).toBe(2);
  await hydrated(page.locator('body a').first());
  expect(seen.visits).toBe(2);
});

test('a stuck page keeps what the member typed and loads again once the field is empty', async ({ page }) => {
  test.setTimeout(150_000);
  const seen = await holdOneScript(page);
  await page.goto('/sobre', { waitUntil: 'commit' });
  await page.locator('body').evaluate(body => body.append(Object.assign(document.createElement('input'), { id: 'typed' })));
  await page.locator('#typed').fill('ana@example.com');
  await expect.poll(() => seen.copies, { timeout: 60_000 }).toBe(1);
  await page.waitForTimeout(12_000);
  expect(seen.visits).toBe(1);
  await page.locator('#typed').fill('');
  await expect.poll(() => seen.visits, { timeout: 20_000 }).toBe(2);
});
