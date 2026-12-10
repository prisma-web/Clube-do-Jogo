import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devBuildMayUse, getSupabaseConfig, isLocalHost } from '../../apps/mobile-next/src/platform/config';

test('a dev build only talks to a Supabase stack on this machine or the local network', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]', '10.0.2.2', '192.168.1.20', '172.20.0.5', 'ppm-pc.taild9a8d4.ts.net', 'mac.local'])
    assert.equal(devBuildMayUse(host, true), true, host);
  for (const host of ['qyfksjbfyzgnwdgvacls.supabase.co', 'clubedojogo.prismasoft.net', '172.32.0.1', '8.8.8.8'])
    assert.equal(devBuildMayUse(host, true), false, host);
});

test('release builds keep their configured server', () => {
  assert.equal(devBuildMayUse('qyfksjbfyzgnwdgvacls.supabase.co', false), true);
  assert.equal(isLocalHost('qyfksjbfyzgnwdgvacls.supabase.co'), false);
});

function configWith(url: string, isDev: boolean) {
  Object.assign(globalThis, { __DEV__: isDev });
  process.env.EXPO_PUBLIC_SUPABASE_URL = url;
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  return getSupabaseConfig();
}

test('a dev build reaches a local stack over plain http on the emulator or the LAN', () => {
  for (const url of ['http://10.0.2.2:54321', 'http://192.168.1.20:54321', 'http://localhost:54321', 'http://[::1]:54321'])
    assert.deepEqual(configWith(url, true), { url, publishableKey: 'sb_publishable_test' }, url);
});

test('a dev build never gets the production project', () => {
  assert.equal(configWith('https://qyfksjbfyzgnwdgvacls.supabase.co', true), null);
  assert.equal(configWith('http://8.8.8.8:54321', true), null);
});

test('a release build needs https outside this machine', () => {
  assert.deepEqual(configWith('https://qyfksjbfyzgnwdgvacls.supabase.co', false), { url: 'https://qyfksjbfyzgnwdgvacls.supabase.co', publishableKey: 'sb_publishable_test' });
  assert.equal(configWith('http://192.168.1.20:54321', false), null);
  assert.equal(configWith('http://qyfksjbfyzgnwdgvacls.supabase.co', false), null);
});
