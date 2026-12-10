import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devBuildMayUse, isLocalHost } from '../../apps/mobile-next/src/platform/config';

test('a dev build only talks to a Supabase stack on this machine or the local network', () => {
  for (const host of ['localhost', '127.0.0.1', '10.0.2.2', '192.168.1.20', '172.20.0.5', 'ppm-pc.taild9a8d4.ts.net', 'mac.local'])
    assert.equal(devBuildMayUse(host, true), true, host);
  for (const host of ['qyfksjbfyzgnwdgvacls.supabase.co', 'clubedojogo.prismasoft.net', '172.32.0.1', '8.8.8.8'])
    assert.equal(devBuildMayUse(host, true), false, host);
});

test('release builds keep their configured server', () => {
  assert.equal(devBuildMayUse('qyfksjbfyzgnwdgvacls.supabase.co', false), true);
  assert.equal(isLocalHost('qyfksjbfyzgnwdgvacls.supabase.co'), false);
});
