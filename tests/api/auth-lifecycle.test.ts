import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signOutCurrentDevice } from '../../apps/mobile/src/platform/auth';
import {
  createInitialSessionGate,
  shouldHydrateAuthSession,
} from '../../apps/mobile/src/state/auth-lifecycle';

test('evento de auth invalida a leitura inicial que começou antes dele', () => {
  const gate = createInitialSessionGate();
  assert.equal(gate.shouldApplyInitialRead(), true);
  gate.observeAuthEvent();
  assert.equal(gate.shouldApplyInitialRead(), false);
});

test('somente mudança de identidade ou estado ainda não carregado hidratam', () => {
  const current = { ready: true, userId: 'user-a', isDemo: false };
  assert.equal(shouldHydrateAuthSession('user-b', current), true);
  assert.equal(shouldHydrateAuthSession('user-a', current), false);
  assert.equal(shouldHydrateAuthSession(null, { ...current, ready: false, userId: null }), true);
});

test('logout do aparelho usa somente o escopo local', async () => {
  let receivedOptions: unknown;
  const client = {
    auth: {
      signOut: async (options: unknown) => {
        receivedOptions = options;
        return { error: null };
      },
    },
  } as unknown as SupabaseClient;

  await signOutCurrentDevice(client);

  assert.deepEqual(receivedOptions, { scope: 'local' });
});
