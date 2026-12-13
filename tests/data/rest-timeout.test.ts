import assert from 'node:assert/strict';
import test from 'node:test';
import { scopedFetch } from '@clube-do-jogo/data/club-scope';

function hanging(): { fetch: typeof fetch; signals: AbortSignal[] } {
  const signals: AbortSignal[] = [];
  return {
    signals,
    fetch: (_input, init) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal) {
        signals.push(signal);
        signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true });
      }
    }),
  };
}

test('a database request that hangs is abandoned after the timeout instead of waiting for the OS', async () => {
  const network = hanging();
  const started = Date.now();
  await assert.rejects(scopedFetch(null, network.fetch, 30)('https://project.supabase.co/rest/v1/games?select=id'), /timeout/);
  assert.ok(Date.now() - started < 1_000);
  assert.equal(network.signals.length, 1);
});

test('storage uploads and auth calls keep no timeout of ours', async () => {
  const seen: Array<AbortSignal | null | undefined> = [];
  const quick: typeof fetch = async (_input, init) => {
    seen.push(init?.signal);
    return new Response('{}');
  };
  await scopedFetch(null, quick, 30)('https://project.supabase.co/storage/v1/object/notes/a.webp', { method: 'POST' });
  await scopedFetch(null, quick, 30)('https://project.supabase.co/auth/v1/token');
  assert.deepEqual(seen, [undefined, undefined]);
});

test("the caller's own abort still cancels the request, and a quick answer clears the timer", async () => {
  const network = hanging();
  const caller = new AbortController();
  const pending = scopedFetch(null, network.fetch, 60_000)('https://project.supabase.co/rest/v1/games', { signal: caller.signal });
  caller.abort(new Error('left the screen'));
  await assert.rejects(pending, /left the screen/);
  const answered = await scopedFetch(null, async () => new Response('[]'), 60_000)('https://project.supabase.co/rest/v1/games');
  assert.equal(await answered.text(), '[]');
});
