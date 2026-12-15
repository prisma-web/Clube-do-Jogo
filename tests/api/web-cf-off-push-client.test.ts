import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ANA, CURRENT_KEY, installBrowser, OLD_KEY } from '../fixtures/browser-push';

const browser = installBrowser();
const { state } = browser;
const push = await import('../../apps/web/src/lib/push-client');

beforeEach(() => browser.reset());

test('outside Cloudflare mode a signed-in start makes no push request', async () => {
  browser.holds(OLD_KEY);
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.calls, state.dropped, state.storage.size], [[], [], 0]);
});

test('outside Cloudflare mode push uses the site routes, as before', async () => {
  const endpoint = browser.holds(OLD_KEY);
  await push.subscribeBrowserPush(null, CURRENT_KEY);
  await push.ownsPushSubscription(endpoint);
  await push.releaseBrowserPush();
  assert.deepEqual(state.calls, [
    { method: 'POST', path: '/api/push/subscribe', body: { endpoint, expirationTime: null, keys: { p256dh: 'p256dh', auth: 'auth' } }, authorization: null },
    { method: 'POST', path: '/api/push/subscribe/status', body: { endpoint }, authorization: null },
    { method: 'DELETE', path: '/api/push/subscribe', body: { endpoint }, authorization: null },
  ]);
  assert.deepEqual([state.made, state.storage.size], [0, 0]);
});
