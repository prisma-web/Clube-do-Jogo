import { useEffect, useRef } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchGameClubRelations, type GameClubRelation, type GameSearchQuery } from '@clube-do-jogo/data';
import { gameNeedsMedia, type DiscoverItem, type DiscoverSource, type Game, type GameMugshot } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { writeQuery } from './query-cache';
import { useDebouncedSearch } from './search';
import { account, useClientSession, type ClientSession } from './session';

export function gameQuery(session: ClientSession, gameId: string) {
  return queryOptions<Game | null, Error>({
    queryKey: keys.game(session, gameId),
    enabled: session.ready && !!gameId,
    queryFn: () => session.dataClient.readGame({ gameId, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

export function useGame(gameId: string) {
  return useQuery(gameQuery(useClientSession(), gameId));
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
    if (!id || !needs || current.isDemo || !current.userId || current.dataClient.localCatalog || mediaRequested.has(id)) return;
    mediaRequested.add(id);
    void current.dataClient.readGameMedia({ gameId: id, userId: current.userId, isDemo: false }).then(
      (updated) => {
        if (updated?.id === id && updated.title) writeQuery<Game | null>(queryClient, keys.game(current, id), updated);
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
    queryKey: keys.discovery(session, source),
    enabled: session.ready,
    queryFn: () => session.dataClient.readDiscovery({ source, userId: session.userId ?? '', isDemo: session.isDemo }),
    staleTime: 60_000,
  });
}

export function useGameSearch(text: string) {
  const session = useClientSession();
  return useDebouncedSearch<Game[]>({
    text,
    enabled: session.ready,
    queryKey: (term) => keys.search(session, term),
    search: (term, signal) => {
      const input: GameSearchQuery = { query: term, userId: session.userId ?? '', isDemo: session.isDemo, signal };
      return session.dataClient.searchGames(input);
    },
  });
}
