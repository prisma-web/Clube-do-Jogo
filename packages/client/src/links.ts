import { queryOptions, useQuery, type QueryObserverResult } from '@tanstack/react-query';
import type { LinkResolution } from '@clube-do-jogo/data';
import { parseLinkSegment, rememberedLink, rememberLink, type LinkKind, type LinkTarget } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession, type ClientSession } from './session';

type LinkSession = Pick<ClientSession, 'ready' | 'isDemo' | 'userId' | 'sessionEpoch' | 'dataClient'>;

export function linkQuery(session: LinkSession, kind: LinkKind, segment: string) {
  return queryOptions<LinkResolution | null, Error>({
    queryKey: keys.link(session, kind, segment),
    enabled: session.ready && !session.isDemo && Boolean(segment),
    queryFn: async () => {
      const found = await session.dataClient.resolveLink({ kind, segment, isDemo: session.isDemo });
      if (found) rememberLink(kind, found);
      return found;
    },
    staleTime: 10 * 60_000,
  });
}

export interface RouteLink {
  id: string | null;
  target: LinkTarget | null;
  missing: boolean;
  error: Error | null;
  offline: boolean;
  retry: () => void;
}

type LinkQueryState = Pick<QueryObserverResult<LinkResolution | null, Error>, 'data' | 'isSuccess' | 'isError' | 'error' | 'fetchStatus' | 'refetch'>;

export function knownLinkTarget(kind: LinkKind, segment: string, seed?: LinkResolution | null): LinkResolution | null {
  const parsed = parseLinkSegment(segment);
  return seed ?? (parsed && rememberedLink(kind, parsed));
}

export function routeLinkOf(segment: string, known: LinkResolution | null, query: LinkQueryState, isDemo: boolean): RouteLink {
  const parsed = parseLinkSegment(segment);
  const resolved = known ?? query.data ?? null;
  const direct = !parsed ? null : 'id' in parsed ? parsed.id : isDemo ? parsed.slug : null;
  const id = resolved?.id ?? direct;
  const waiting = !id && parsed !== null;
  return {
    id,
    target: id ? { id, slug: resolved?.slug ?? null } : null,
    missing: !id && (parsed === null || (query.isSuccess && !query.data)),
    error: waiting && query.isError ? query.error : null,
    offline: waiting && query.fetchStatus === 'paused',
    retry: () => void query.refetch(),
  };
}

export function useLinkTarget(kind: LinkKind, segment: string, seed?: LinkResolution | null): RouteLink {
  const session = useClientSession();
  const known = knownLinkTarget(kind, segment, seed);
  const options = linkQuery(session, kind, segment);
  const query = useQuery({ ...options, enabled: options.enabled === true && parseLinkSegment(segment) !== null && !known });
  return routeLinkOf(segment, known, query, session.isDemo);
}
