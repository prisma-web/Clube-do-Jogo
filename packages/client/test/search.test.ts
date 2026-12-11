import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { setImmediate as settled } from 'node:timers/promises';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { debouncedSearch, SEARCH, settle } from '../src/search';

function fakeTimers(t: { after: (fn: () => void) => void }) {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
}

async function elapse(ms: number) {
  mock.timers.tick(ms);
  await settled();
  await settled();
}

test('a pause waits its time, and an abort ends it at once', async (t) => {
  fakeTimers(t);
  let done = false;
  void settle(300, new AbortController().signal).then(() => (done = true));
  await elapse(299);
  assert.equal(done, false);
  await elapse(1);
  assert.equal(done, true);

  const controller = new AbortController();
  const waiting = settle(300, controller.signal);
  controller.abort(new Error('typed again'));
  await assert.rejects(waiting, /typed again/);
});

function searchFor(calls: { term: string; signal: AbortSignal }[], pending = false) {
  return (term: string) => ({
    queryKey: ['search', term],
    queryFn: debouncedSearch((signal) => {
      calls.push({ term, signal });
      return pending ? new Promise<string>(() => undefined) : Promise.resolve(term);
    }),
  });
}

test('typing quickly sends one search, for the last term only', async (t) => {
  fakeTimers(t);
  const client = new QueryClient();
  const calls: { term: string; signal: AbortSignal }[] = [];
  const options = searchFor(calls);
  const observer = new QueryObserver(client, options('ha'));
  const off = observer.subscribe(() => undefined);
  await elapse(SEARCH.debounceMs - 100);
  observer.setOptions(options('had'));
  await elapse(SEARCH.debounceMs - 100);
  observer.setOptions(options('hades'));
  await elapse(SEARCH.debounceMs - 1);
  assert.deepEqual(calls, []);
  await elapse(1);
  assert.deepEqual(calls.map((call) => call.term), ['hades']);
  assert.equal(observer.getCurrentResult().data, 'hades');
  off();
});

test('a request already sent is aborted when the term changes', async (t) => {
  fakeTimers(t);
  const client = new QueryClient();
  const calls: { term: string; signal: AbortSignal }[] = [];
  const options = searchFor(calls, true);
  const observer = new QueryObserver(client, options('hades'));
  const off = observer.subscribe(() => undefined);
  await elapse(SEARCH.debounceMs);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, false);
  observer.setOptions(options('hades 2'));
  await elapse(0);
  assert.equal(calls[0].signal.aborted, true);
  off();
});
