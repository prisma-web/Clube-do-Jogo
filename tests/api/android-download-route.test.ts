import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { GET } from '../../apps/web/src/app/baixar/android/route';

const releases = 'https://github.com/prisma-web/Clube-do-Jogo/releases';
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function github(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer();
  }) as typeof fetch;
  return calls;
}

test('the Android link hands out the APK of the latest release without the GitHub API', async () => {
  const calls = github(() => new Response(null, { status: 302, headers: { location: `${releases}/tag/v4.5.0` } }));
  const response = await GET();
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), `${releases}/download/v4.5.0/clube-do-jogo-v4.5.0.apk`);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=600, stale-while-revalidate=86400');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${releases}/latest`);
  assert.equal(calls[0].init?.redirect, 'manual');
  assert.doesNotMatch(calls[0].url, /api\.github\.com/);
});

test('when GitHub cannot name the release, the visitor lands on the releases page', async () => {
  const answers: (() => Response | Promise<Response>)[] = [
    () => new Response('Not Found', { status: 404 }),
    () => new Response(null, { status: 302, headers: { location: `${releases}/tag/nightly` } }),
    () => Promise.reject(new TypeError('fetch failed')),
  ];
  for (const answer of answers) {
    github(answer);
    const response = await GET();
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), `${releases}/latest`);
    assert.equal(response.headers.get('cache-control'), 'public, s-maxage=60');
  }
});
