import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock, test, type TestContext } from 'node:test';
import { createElement, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { QueryKey } from '@tanstack/react-query';
import type { ClientSession } from '@clube-do-jogo/client';
import { createDataClient, DataError } from '@clube-do-jogo/data';

const CLUB = 'club-1';
const app = { userId: 'bia', clubRole: 'member', isDemo: false, clubId: CLUB, club: null, selectedMonth: '2026-12', refresh: async () => undefined };
const box = ({ children }: { children?: ReactNode }) => children ?? null;
const nothing = () => null;

type Titled = { title?: ReactNode; aside?: ReactNode; children?: ReactNode };
const titled = ({ title, aside, children }: Titled) => [title, aside, children].map((part, index) => createElement('p', { key: index }, part));

type PageListProps = { data: unknown[]; renderItem: (row: { item: unknown; index: number }) => ReactNode; header?: ReactNode; footer?: ReactNode; ListEmptyComponent?: ReactNode };
const pageList = ({ data, renderItem, header, footer, ListEmptyComponent }: PageListProps) =>
  createElement('main', null, header, data.length ? data.map((item, index) => createElement('div', { key: index }, renderItem({ item, index }))) : ListEmptyComponent, footer);

mock.module('react-native', { namedExports: { View: box } });
mock.module('../../apps/mobile/src/boot/app-provider.tsx', { namedExports: { useApp: () => app } });
mock.module('../../apps/mobile/src/lib/nav.ts', { namedExports: { go: () => undefined } });
mock.module('../../apps/mobile/src/ui/base.tsx', { namedExports: { Icon: nothing, Text: box } });
mock.module('../../apps/mobile/src/ui/bounded.ts', { namedExports: { bounded: (items: unknown[]) => items } });
mock.module('../../apps/mobile/src/ui/button.tsx', { namedExports: { Button: titled, IconButton: nothing } });
mock.module('../../apps/mobile/src/ui/card-rows.tsx', { namedExports: { CardRow: box, useCardRowLook: () => ({ color: '', radius: 0, edge: null }) } });
mock.module('../../apps/mobile/src/ui/feedback.tsx', {
  namedExports: { EmptyState: titled, Skeleton: nothing, useReveal: (holding: boolean) => ({ holding, hold: () => 'carregando' }) },
});
mock.module('../../apps/mobile/src/ui/list.tsx', { namedExports: { Card: box, ListRow: titled, ListSection: titled, ListTitle: titled, SectionHeader: titled } });
mock.module('../../apps/mobile/src/ui/media.tsx', { namedExports: { Avatar: nothing, Poster: nothing } });
mock.module('../../apps/mobile/src/ui/overlayStore.ts', { namedExports: { confirm: async () => false, toast: () => undefined } });
mock.module('../../apps/mobile/src/ui/rating.tsx', { namedExports: { Stars: nothing } });
mock.module('../../apps/mobile/src/ui/screen.tsx', { namedExports: { PageList: pageList } });
mock.module('../../apps/mobile/src/components/GameCollection.tsx', { namedExports: { GameDisplayMenu: nothing } });
mock.module('../../apps/mobile/src/components/registro-store.ts', { namedExports: { toRegistroGame: nothing } });
mock.module('../../apps/mobile/src/areas/club/ProgressBits.tsx', { namedExports: { ProgressCounts: nothing, ProgressLabel: nothing } });

const { ClientProvider, createQueryClient, keys } = createRequire(import.meta.url)('@clube-do-jogo/client') as typeof import('@clube-do-jogo/client');
const { QueryClientProvider } = createRequire(import.meta.url)('@tanstack/react-query') as typeof import('@tanstack/react-query');

const session: ClientSession = {
  ready: true,
  userId: app.userId,
  isDemo: false,
  sessionEpoch: 1,
  dataClient: createDataClient({ clubId: CLUB }),
  dataPort: () => null,
  newId: () => 'id',
  notify: { show: () => undefined, dismiss: () => undefined },
};

async function afterFailedRead(t: TestContext, screen: ComponentType, queryKey: QueryKey, saved?: unknown): Promise<string> {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retryOnMount: false } });
  t.after(() => queryClient.clear());
  queryClient.setQueryData(keys.cycles(session), { cycles: [], months: [], activeMonth: '' });
  if (saved !== undefined) queryClient.setQueryData(queryKey, saved);
  const failure = new DataError('ler', 'Não foi possível carregar.', new TypeError('Network request failed'));
  await assert.rejects(queryClient.fetchQuery({ queryKey, queryFn: () => Promise.reject(failure), retry: false, staleTime: 0 }));
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: queryClient }, createElement(ClientProvider, { value: session }, createElement(screen))));
}

const MEMBERS = [
  { user_id: 'bia', name: 'Bia', role: 'member', status: 'active' },
  { user_id: 'caio', name: 'Caio', role: 'owner', status: 'active' },
];
const BADGE = { id: 'b1', kind: 'first_finisher', month: '2026-11', game: { id: 'g1', title: 'Hades', image_url: null } };

test('the members saved on the phone stay on screen when their reread fails', async (t) => {
  const { MembersTab } = await import('../../apps/mobile/src/areas/club/MembersTab');
  const screen = () => createElement(MembersTab, { slug: 'clube' });
  const kept = await afterFailedRead(t, screen, keys.members(session, false), MEMBERS);
  assert.match(kept, /2 membros/);
  assert.match(kept, /Caio/);
  assert.match(kept, /Sair do clube/);
  assert.doesNotMatch(kept, /Não foi possível/);

  const empty = await afterFailedRead(t, screen, keys.members(session, false));
  assert.match(empty, /Não foi possível carregar os membros/);
  assert.doesNotMatch(empty, /Sair do clube/);
});

test('the badges saved on the phone stay on the shelf when their reread fails', async (t) => {
  const { BadgeShelf } = await import('../../apps/mobile/src/areas/library/Estante');
  const screen = () => createElement(BadgeShelf, { userId: 'bia', own: true });
  assert.match(await afterFailedRead(t, screen, keys.clubBadges(session, CLUB), { bia: [BADGE] }), /Hades/);
  assert.equal(await afterFailedRead(t, screen, keys.clubBadges(session, CLUB)), '');
});
