import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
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

const REST = 'https://project.supabase.co/rest/v1/club_cycles_public';

function streaming(chunks: Uint8Array[], { every, end }: { every: number; end: boolean }): { fetch: typeof fetch; signals: AbortSignal[] } {
  const signals: AbortSignal[] = [];
  return {
    signals,
    fetch: async (_input, init) => {
      if (init?.signal) signals.push(init.signal);
      let next = 0;
      return new Response(
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            await new Promise((resolve) => setTimeout(resolve, every));
            if (next < chunks.length) controller.enqueue(chunks[next++]);
            else if (end) controller.close();
            else await new Promise(() => undefined);
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    },
  };
}

const outcome = (work: Promise<unknown>, ms = 1_000) =>
  Promise.race([work.then(() => 'answered', (error: unknown) => String(error)), new Promise<string>((resolve) => setTimeout(() => resolve('still waiting'), ms))]);

test('an answer that stops halfway is abandoned after the timeout and its connection is dropped', async () => {
  const network = streaming([new TextEncoder().encode('[{"id":')], { every: 1, end: false });
  const response = await scopedFetch(null, network.fetch, 40)(REST);
  assert.match(await outcome(response.text()), /timeout/);
  assert.equal(network.signals[0].aborted, true);
});

test('a long answer that keeps arriving is read whole, however long it takes in total', async () => {
  const body = JSON.stringify([{ title: 'Pokémon Édition 🔥 — ação' }]);
  const chunks = Array.from(new TextEncoder().encode(body), (byte) => Uint8Array.of(byte));
  const started = Date.now();
  const response = await scopedFetch(null, streaming(chunks, { every: 5, end: true }).fetch, 100)(REST);
  assert.equal(await response.text(), body);
  assert.ok(Date.now() - started > 200, 'the answer took longer than the timeout');
});

test('the caller can still cancel while the body arrives', async () => {
  const caller = new AbortController();
  const network = streaming([new TextEncoder().encode('[')], { every: 1, end: false });
  const response = await scopedFetch(null, network.fetch, 60_000)(REST, { signal: caller.signal });
  const reading = outcome(response.text());
  caller.abort(new Error('left the screen'));
  assert.match(await reading, /left the screen/);
});

test('a read that times out fails once instead of being repeated by the database client', async () => {
  const network = hanging();
  const client = createClient('https://project.supabase.co', 'anon-key', { global: { fetch: scopedFetch(null, network.fetch, 30) }, auth: { persistSession: false } });
  const read = Promise.resolve(client.from('games').select('id')).then(({ error }) => Promise.reject(new Error(error?.message)));
  assert.match(await outcome(read, 800), /timeout/);
  assert.equal(network.signals.length, 1);
});
