import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mock, test, type TestContext } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ClientSession } from '@clube-do-jogo/client';
import { createDataClient } from '@clube-do-jogo/data';

const CLUB = 'club-1';
const nothing = () => null;

mock.module('../../apps/web/src/components/club-provider.tsx', { namedExports: { useClub: () => ({ clubId: CLUB }) } });
mock.module('../../apps/web/src/components/ui/poster.tsx', { namedExports: { Poster: nothing } });
mock.module('../../apps/web/src/components/ui/popover.tsx', { namedExports: { Popover: nothing, PopoverContent: nothing, PopoverTrigger: nothing } });
mock.module('../../apps/web/src/components/ui/skeleton.tsx', { namedExports: { DelayedSkeleton: nothing, Skeleton: nothing } });

Object.assign(globalThis, { React });
const load = createRequire(import.meta.url);
const { ClientProvider, createQueryClient, keys } = load('@clube-do-jogo/client') as typeof import('@clube-do-jogo/client');
const { QueryClientProvider } = load('@tanstack/react-query') as typeof import('@tanstack/react-query');

const session: ClientSession = {
  ready: true,
  userId: 'bia',
  isDemo: false,
  sessionEpoch: 1,
  dataClient: createDataClient({ clubId: CLUB }),
  dataPort: () => null,
  newId: () => 'id',
  notify: { show: () => undefined, dismiss: () => undefined },
};

async function shelfAfterFailedRead(t: TestContext, saved?: unknown): Promise<string> {
  const { BadgeShelf } = await import('../../apps/web/src/components/club-badges');
  const queryClient = createQueryClient();
  t.after(() => queryClient.clear());
  const queryKey = keys.clubBadges(session, CLUB);
  if (saved !== undefined) queryClient.setQueryData(queryKey, saved);
  await assert.rejects(queryClient.fetchQuery({ queryKey, queryFn: () => Promise.reject(new TypeError('Failed to fetch')), retry: false, staleTime: 0 }));
  const shelf = React.createElement(BadgeShelf, { userId: 'bia', own: true });
  return renderToStaticMarkup(React.createElement(QueryClientProvider, { client: queryClient }, React.createElement(ClientProvider, { value: session }, shelf)));
}

test('the badges already read stay on the shelf when their reread fails', async (t) => {
  const badge = { id: 'b1', kind: 'first_finisher', month: '2026-11', game: { id: 'g1', title: 'Hades', image_url: null } };
  assert.match(await shelfAfterFailedRead(t, { bia: [badge] }), /Hades/);
  assert.equal(await shelfAfterFailedRead(t), '');
});
