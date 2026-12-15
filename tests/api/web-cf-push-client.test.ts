import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { ANA, API, BRUNO, CURRENT_KEY, installBrowser, OLD_KEY } from '../fixtures/browser-push';

process.env.NEXT_PUBLIC_CF_API_URL = API;
process.env.NEXT_PUBLIC_NEON_DATA_API_URL = 'https://neon.test/rest/v1';
const browser = installBrowser();
const { state } = browser;
const push = await import('../../apps/web/src/lib/push-client');
const { webCf } = await import('../../apps/web/src/lib/cf-ports');

after(() => webCf()?.auth.close());
beforeEach(() => browser.reset());

const SUBSCRIBE = `${API}/v1/push/subscribe`;
const sent = () => state.calls.map(({ method, path, body }) => [method, path, (body as { endpoint?: string } | undefined)?.endpoint]);

const NEW = 'https://fcm.googleapis.com/fcm/send/new-1';
const statusOf = (endpoint: string) => ['GET', `${SUBSCRIBE}/status?endpoint=${encodeURIComponent(endpoint)}`, undefined];

test('a subscription the Worker knows as of this member is kept as it is, and asked about once', async () => {
  const endpoint = browser.holds(CURRENT_KEY);
  await push.syncBrowserPush(ANA);
  assert.deepEqual(sent(), [statusOf(endpoint)]);
  assert.equal(state.calls[0].authorization, 'Bearer access');
  await push.syncBrowserPush(ANA);
  assert.equal(state.calls.length, 1, 'later starts make no request');
  assert.deepEqual(state.dropped, []);
});

test('two callers at the same start share one check', async () => {
  browser.holds(CURRENT_KEY);
  await Promise.all([push.syncBrowserPush(ANA), push.syncBrowserPush(ANA)]);
  assert.equal(state.calls.length, 1);
});

test('a check the Worker did not answer is tried again at the next start', async () => {
  const endpoint = browser.holds(OLD_KEY);
  state.status = 503;
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.dropped, state.storage.size], [[], 0]);
  state.status = 200;
  await push.syncBrowserPush(ANA);
  assert.deepEqual(sent(), [statusOf(endpoint), statusOf(endpoint), ['POST', SUBSCRIBE, NEW], ['DELETE', SUBSCRIBE, endpoint]]);
});

for (const [name, key] of [['with the current key', CURRENT_KEY], ['with a retired key', OLD_KEY]] as const)
  test(`without a saved marker, the subscription ${name} another member left in the browser is not handed to who signs in`, async () => {
    const endpoint = browser.holds(key);
    state.owned = false;
    await push.syncBrowserPush(BRUNO);
    assert.deepEqual(sent(), [statusOf(endpoint)]);
    assert.deepEqual([state.dropped, state.made, state.storage.size], [[], 0, 0]);

    await push.subscribeBrowserPush(BRUNO, CURRENT_KEY);
    assert.equal(sent().filter(([method]) => method === 'POST').length, 1, 'turning push on is what takes the browser over');
  });

test('a subscription made with another server key is renewed, and the old one is dropped', async () => {
  const old = browser.holds(OLD_KEY);
  await push.syncBrowserPush(ANA);
  assert.deepEqual(state.dropped, [old]);
  assert.equal(state.made, 1);
  assert.deepEqual(sent(), [statusOf(old), ['POST', SUBSCRIBE, NEW], ['DELETE', SUBSCRIBE, old]]);
});

test('a renewal the push service refused is finished at a later start', async () => {
  const old = browser.holds(OLD_KEY);
  state.refuses = true;
  await push.syncBrowserPush(ANA);
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.subscription, state.dropped], [null, [old]]);

  state.refuses = false;
  state.calls = [];
  await push.syncBrowserPush(BRUNO);
  assert.equal(state.made, 0, 'only the member who had push gets it back');
  await push.syncBrowserPush(ANA);
  assert.deepEqual(sent(), [['POST', SUBSCRIBE, NEW], ['DELETE', SUBSCRIBE, old]]);
  await push.syncBrowserPush(ANA);
  assert.equal(state.calls.length, 2, 'a finished renewal makes no more requests');
});

test('a renewal the Worker did not save is finished at a later start', async () => {
  const old = browser.holds(OLD_KEY);
  await push.syncBrowserPush(ANA);
  browser.reset();
  browser.holds(OLD_KEY);
  state.refuses = true;
  await push.syncBrowserPush(ANA);
  Object.assign(state, { refuses: false, status: 503, calls: [] });
  await push.syncBrowserPush(ANA);
  state.status = 200;
  await push.syncBrowserPush(ANA);
  assert.deepEqual(sent(), [['POST', SUBSCRIBE, NEW], ['POST', SUBSCRIBE, NEW], ['DELETE', SUBSCRIBE, old]]);
});

test('signing out in the middle of a renewal leaves nothing to finish', async () => {
  browser.holds(OLD_KEY);
  state.refuses = true;
  await push.syncBrowserPush(ANA);
  await push.releaseBrowserPush();
  state.refuses = false;
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.made, state.storage.size], [0, 0]);
});

test('a key change after the cut renews a subscription that was already saved', async () => {
  browser.holds(CURRENT_KEY);
  await push.syncBrowserPush(ANA);
  browser.holds(OLD_KEY);
  state.calls = [];
  await push.syncBrowserPush(ANA);
  assert.equal(state.made, 1);
  assert.equal(state.calls.length, 2);
});

test('a browser that hides the key keeps its subscription', async () => {
  browser.holds(null);
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.dropped, state.made, state.calls.length], [[], 0, 1]);
});

test('another member on the same browser does not take over the subscription', async () => {
  browser.holds(CURRENT_KEY);
  await push.syncBrowserPush(ANA);
  state.calls = [];
  await push.syncBrowserPush(BRUNO);
  browser.holds(OLD_KEY);
  await push.syncBrowserPush(BRUNO);
  assert.deepEqual([state.calls, state.dropped], [[], []]);
});

test('nobody is subscribed without having asked', async () => {
  await push.syncBrowserPush(ANA);
  browser.holds(CURRENT_KEY);
  state.permission = 'denied';
  await push.syncBrowserPush(ANA);
  assert.deepEqual([state.made, state.calls], [0, []]);
});

test('turning push on saves a new subscription in the Worker', async () => {
  await push.subscribeBrowserPush(ANA, CURRENT_KEY);
  assert.deepEqual(sent(), [['POST', SUBSCRIBE, 'https://fcm.googleapis.com/fcm/send/new-1']]);
  await push.syncBrowserPush(ANA);
  assert.equal(state.calls.length, 1);
});

test('turning push on does not reuse a subscription made with another server key', async () => {
  const old = browser.holds(OLD_KEY);
  await push.subscribeBrowserPush(ANA, CURRENT_KEY);
  assert.deepEqual(state.dropped, [old]);
  assert.equal(sent()[0][2], 'https://fcm.googleapis.com/fcm/send/new-1');
});

test('turning push on fails when the Worker refuses', async () => {
  state.status = 500;
  await assert.rejects(push.subscribeBrowserPush(ANA, CURRENT_KEY));
});

test('the Worker says whether the subscription is of this member', async () => {
  assert.equal(await push.ownsPushSubscription('https://fcm.googleapis.com/fcm/send/a b'), true);
  assert.deepEqual(sent(), [['GET', `${SUBSCRIBE}/status?endpoint=https%3A%2F%2Ffcm.googleapis.com%2Ffcm%2Fsend%2Fa%20b`, undefined]]);
  state.status = 500;
  assert.equal(await push.ownsPushSubscription('x'), null);
});

test('signing out releases the subscription in the Worker and in the browser', async () => {
  const endpoint = browser.holds(CURRENT_KEY);
  await push.syncBrowserPush(ANA);
  state.calls = [];
  await push.releaseBrowserPush();
  assert.deepEqual(sent(), [['DELETE', SUBSCRIBE, endpoint]]);
  assert.deepEqual(state.dropped, [endpoint]);
  assert.equal(state.storage.size, 0);
});
