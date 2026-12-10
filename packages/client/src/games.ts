import { useQuery } from '@tanstack/react-query';
import type { DiscoverItem, DiscoverSource, Game } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

export function useGame(gameId: string) {
  const session = useClientSession();
  return useQuery<Game | null, Error>({
    queryKey: keys.game(session, gameId),
    enabled: session.ready && !!gameId,
    queryFn: () => session.dataClient.readGame({ gameId, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

export function useDiscovery(source: DiscoverSource) {
  const session = useClientSession();
  return useQuery<DiscoverItem[], Error>({
    queryKey: [...keys.discovery(session, source)],
    enabled: session.ready,
    queryFn: () => session.dataClient.readDiscovery({ source, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

export function useGameSearch(query: string) {
  const session = useClientSession();
  const q = query.trim();
  return useQuery<Game[], Error>({
    queryKey: [...keys.search(session, q)],
    enabled: session.ready && q.length > 1,
    queryFn: () => session.dataClient.searchGames({ query: q, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}
