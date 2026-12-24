import { queryOptions, useQuery } from '@tanstack/react-query';
import type { LinkResolution } from '@clube-do-jogo/data';
import { parseLinkSegment, type LinkKind, type LinkTarget } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession, type ClientSession } from './session';

export function linkQuery(session: ClientSession, kind: LinkKind, segment: string) {
  return queryOptions<LinkResolution | null, Error>({
    queryKey: keys.link(session, kind, segment),
    enabled: session.ready && !session.isDemo && Boolean(segment),
    queryFn: () => session.dataClient.resolveLink({ kind, segment, isDemo: session.isDemo }),
    staleTime: 10 * 60_000,
  });
}

export interface RouteLink {
  id: string | null;
  target: LinkTarget | null;
  missing: boolean;
}

export function useLinkTarget(kind: LinkKind, segment: string, seed?: LinkResolution | null): RouteLink {
  const session = useClientSession();
  const parsed = parseLinkSegment(segment);
  const options = linkQuery(session, kind, segment);
  const query = useQuery({ ...options, enabled: options.enabled === true && parsed !== null && !seed });
  const resolved = seed ?? query.data ?? null;
  const direct = !parsed ? null : 'id' in parsed ? parsed.id : session.isDemo ? parsed.slug : null;
  const id = resolved?.id ?? direct;
  return {
    id,
    target: id ? { id, slug: resolved?.slug ?? null } : null,
    missing: !id && (parsed === null || query.isError || (query.isSuccess && !query.data)),
  };
}
