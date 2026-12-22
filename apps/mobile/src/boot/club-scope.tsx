import { useState, type ReactNode } from 'react';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { fetchCycles, keys, type ClubScope as CycleScope } from '@clube-do-jogo/client';
import { GameMenuScope } from '@/components/game-menu';
import { nativeStorage } from '@/platform';
import { clubScopeTarget, resolveCycleSelection, scopedClubSession, selectedMonthStorageKey, type ClubScopeLoad } from '@/state/club-session';
import { AppValueProvider, useAppInternal, type AppContextValue } from './app-provider';
import { ClientSessionBridge } from './AppData';

async function readClubScope(queryClient: QueryClient, scope: CycleScope & { userId: string }, clubId: string): Promise<ClubScopeLoad> {
  await queryClient.cancelQueries({ queryKey: keys.cycles(scope) });
  const [account, cycles, stored] = await Promise.all([
    scope.dataClient.readSessionProfile(scope.userId, false),
    fetchCycles(queryClient, scope),
    nativeStorage.getItem(selectedMonthStorageKey(clubId)).catch(() => null),
  ]);
  return { clubRole: account.clubRole, isAdmin: account.isAdmin, ...resolveCycleSelection(cycles, stored) };
}

export function ClubScope({ slug, children }: { slug: string; children: ReactNode }) {
  const root = useAppInternal();
  const target = clubScopeTarget(root, slug);
  const club = target.kind === 'scoped' ? target.club : null;
  const clubId = club?.id ?? null;
  const userId = root.userId;
  const client = root.dataClientFor(clubId);
  const query = useQuery({
    queryKey: ['club-scope', root.sessionEpoch, userId ?? '', clubId ?? ''],
    enabled: !!clubId && !!userId && root.ready && !root.isDemo,
    queryFn: () => readClubScope(root.queryClient, { sessionEpoch: root.sessionEpoch, userId: userId ?? '', isDemo: false, dataClient: client }, clubId ?? ''),
    staleTime: 60_000,
  });
  const [month, setMonth] = useState<string | null>(null);
  const value: AppContextValue = club
    ? {
        ...scopedClubSession(root, club, { data: query.data, failed: query.isError, month }),
        dataClient: client,
        setSelectedMonth: (next: string) => {
          if (!query.data?.months.includes(next)) return;
          setMonth(next);
          void nativeStorage.setItem(selectedMonthStorageKey(club.id), next);
        },
        refresh: async (options?: { selectedMonth?: string }) => {
          await Promise.all([root.refresh(options), query.refetch()]);
        },
      }
    : root;
  return (
    <AppValueProvider value={value}>
      <ClientSessionBridge>
        <GameMenuScope>{children}</GameMenuScope>
      </ClientSessionBridge>
    </AppValueProvider>
  );
}
