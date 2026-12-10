import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchGameClubRelations, type GameClubRelation } from '@clube-do-jogo/data';
import { gameNeedsMedia, type DiscoverItem, type DiscoverSource, type Game, type GameMugshot, type UserPlatform } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { account, useClientSession } from './session';

export function useGame(gameId: string) {
  const session = useClientSession();
  return useQuery<Game | null, Error>({
    queryKey: keys.game(session, gameId),
    enabled: session.ready && !!gameId,
    queryFn: () => session.dataClient.readGame({ gameId, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

const mediaRequested = new Set<string>();

export function useGameMediaEnrichment(game: Game | null | undefined) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const latest = useRef(session);
  useEffect(() => {
    latest.current = session;
  });
  const id = game?.id;
  const needs = Boolean(game && gameNeedsMedia(game));
  useEffect(() => {
    const current = latest.current;
    if (!id || !needs || current.isDemo || !current.userId || mediaRequested.has(id)) return;
    mediaRequested.add(id);
    void current.dataClient.readGameMedia({ gameId: id, userId: current.userId, isDemo: false }).then(
      (updated) => {
        if (updated?.id === id && updated.title) queryClient.setQueryData<Game | null>(keys.game(current, id), updated);
      },
      () => undefined,
    );
  }, [id, needs, queryClient]);
}

export function useGameClubRelations(gameId: string, enabled = true) {
  const session = useClientSession();
  return useQuery<GameClubRelation[], Error>({
    queryKey: keys.gameClubs(session, gameId),
    enabled: enabled && session.ready && !!session.userId && !!gameId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : fetchGameClubRelations(account(session), gameId)),
  });
}

export function useMyPlatforms() {
  const session = useClientSession();
  return useQuery<UserPlatform[], Error>({
    queryKey: keys.userPlatforms(session),
    enabled: session.ready && (!!session.userId || session.isDemo),
    queryFn: () => session.dataClient.readUserPlatforms(session.userId ?? '', session.isDemo),
    staleTime: 60_000,
  });
}

export function useGameMugshots(gameId: string, enabled = true) {
  const session = useClientSession();
  return useQuery<GameMugshot[], Error>({
    queryKey: keys.mugshots(session, gameId),
    enabled: enabled && session.ready && !!gameId,
    queryFn: () => session.dataClient.readGameMugshots({ gameId, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 5 * 60_000,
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
