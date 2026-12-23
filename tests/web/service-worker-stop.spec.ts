import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const SCRIPTS = 12;
const page = `<!doctype html><title>clube</title>${Array.from({ length: SCRIPTS }, (_, index) => `<script async src="/_next/static/chunks/${index}.js"></script>`).join('')}`;

test('scripts still arrive when the browser stops the service worker in the middle of a load', async ({ browser }) => {
  const halfSent: ServerResponse[] = [];
  let holding = false;
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://clube.test').pathname;
    if (path === '/sw.js') return void response.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync('apps/web/public/sw.js'));
    if (path === '/') return void response.writeHead(200, { 'content-type': 'text/html' }).end(page);
    if (!path.startsWith('/_next/static/')) return void response.writeHead(200).end('ok');
    response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
    response.write(`/*${'x'.repeat(4096)}*/`);
    if (holding) halfSent.push(response);
    else response.end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const first = await context.newPage();
    await first.goto(`${origin}/manifest.webmanifest`);
    await first.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    const devtools = await context.newCDPSession(first);
    await devtools.send('ServiceWorker.enable');

    holding = true;
    const visit = await context.newPage();
    const lost: string[] = [];
    let arrived = 0;
    visit.on('requestfailed', request => lost.push(`${new URL(request.url()).pathname} ${request.failure()?.errorText}`));
    visit.on('requestfinished', request => { if (request.url().includes('/_next/static/')) arrived += 1; });
    await visit.goto(origin, { waitUntil: 'commit' });
    await expect.poll(() => visit.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toContain('/sw.js');
    await expect.poll(() => halfSent.length).toBeGreaterThan(0);
    await visit.waitForTimeout(300);
    await devtools.send('ServiceWorker.stopAllWorkers');
    await visit.waitForTimeout(300);
    holding = false;
    for (const response of halfSent) response.end();

    await expect.poll(() => arrived + lost.length).toBe(SCRIPTS);
    expect(lost).toEqual([]);
  } finally {
    await context.close();
    server.closeAllConnections();
    server.close();
  }
});
