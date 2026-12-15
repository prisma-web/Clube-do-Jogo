import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GOOGLE_ACCOUNT_DELETION } from '@clube-do-jogo/domain';

type Row = { title: ReactNode; onPress?: () => void };

const rows: Row[] = [];
const app = { userId: 'demo-user', isDemo: true, signOut: async () => undefined };
const cf = { backend: { apiUrl: 'https://api.clube.test', dataApiUrl: 'https://neon.test/rest/v1' }, auth: {} };
const passthrough = ({ children }: { children?: ReactNode }) => children;
const nothing = () => null;

mock.module('expo-router', { namedExports: { useLocalSearchParams: () => ({}) } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '' } } });
mock.module('expo-sharing', { namedExports: { shareAsync: async () => undefined } });
mock.module('../../apps/mobile/src/boot/app-provider.tsx', { namedExports: { useApp: () => app } });
mock.module('../../apps/mobile/src/lib/nav.ts', { namedExports: { go: () => undefined } });
mock.module('../../apps/mobile/src/platform/index.ts', {
  namedExports: { getMobileCf: () => cf, getMobileSupabaseClient: () => null, getMobileApiTransport: () => ({}), createMobileApiTransport: () => ({}) },
});
mock.module('../../apps/mobile/src/ui/base.tsx', { namedExports: { Icon: nothing, Text: passthrough, haptic: { done: () => undefined } } });
mock.module('../../apps/mobile/src/ui/screen.tsx', { namedExports: { Screen: passthrough } });
mock.module('../../apps/mobile/src/ui/form.tsx', { namedExports: { Notice: passthrough } });
mock.module('../../apps/mobile/src/ui/overlayStore.ts', { namedExports: { confirm: async () => false, toast: () => undefined } });
mock.module('../../apps/mobile/src/ui/list.tsx', {
  namedExports: {
    ListSection: passthrough,
    ListRow: (row: Row) => {
      rows.push(row);
      return null;
    },
  },
});
mock.module('../../apps/mobile/src/areas/account/security/CredentialCards.tsx', { namedExports: { EmailCard: nothing, PasswordCard: nothing } });
mock.module('../../apps/mobile/src/areas/account/security/TwoFactor.tsx', { namedExports: { TwoFactor: nothing } });

const screen = import('../../apps/mobile/src/areas/account/SecurityScreen');
const ACTIONS = ['Encerrar outras sessões', 'Baixar meus dados', GOOGLE_ACCOUNT_DELETION.row];

async function pressable(session: { userId: string; isDemo: boolean }) {
  const { SecurityScreen } = await screen;
  Object.assign(app, session);
  rows.length = 0;
  renderToStaticMarkup(createElement(SecurityScreen));
  assert.deepEqual(rows.map((row) => row.title), ACTIONS);
  return rows.filter((row) => row.onPress).map((row) => row.title);
}

test('a Google member can end other sessions, export their data and delete the account', async () => {
  assert.deepEqual(await pressable({ userId: 'member-1', isDemo: false }), ACTIONS);
});

test('the demo keeps every account action of a Cloudflare build inert', async () => {
  assert.deepEqual(await pressable({ userId: 'demo-user', isDemo: true }), []);
});
