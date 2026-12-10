import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CatalogPendingGame } from '@clube-do-jogo/data';
import { CATALOG_PENDING_MIN_QUERY, CATALOG_REQUEST_POLL_MS, catalogPendingLabels, catalogRequestMessage, catalogStateMessage } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

export interface CatalogPendingOptions {
  enabled: boolean;
  onPublished: () => unknown;
  visible: () => boolean;
}

export interface CatalogRequestFollow {
  status: (id: string) => Promise<CatalogPendingGame>;
  visible: () => boolean;
  onUpdate: (result: CatalogPendingGame) => void;
}

export function followCatalogRequest(id: string, follow: CatalogRequestFollow): () => void {
  let alive = true;
  const stop = () => {
    alive = false;
    clearInterval(timer);
  };
  const poll = async () => {
    if (!alive || !follow.visible()) return;
    try {
      const result = await follow.status(id);
      if (!alive) return;
      if (result.state === 'published') stop();
      follow.onUpdate(result);
    } catch {
      return;
    }
  };
  const timer = setInterval(() => void poll(), CATALOG_REQUEST_POLL_MS);
  void poll();
  return stop;
}

export function useCatalogPending(search: string, options: CatalogPendingOptions) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const query = search.trim();
  const ready = options.enabled && !session.isDemo && !!session.userId && query.length >= CATALOG_PENDING_MIN_QUERY;
  const key = keys.catalogPending(session, query);
  const pending = useQuery<CatalogPendingGame[], Error>({
    queryKey: key,
    enabled: ready,
    staleTime: 30_000,
    queryFn: () => session.dataClient.catalogRequests.pending(query),
  });
  const [busy, setBusy] = useState('');
  const [requestedIds, setRequestedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [message, setMessage] = useState('');
  const [following, setFollowing] = useState<{ id: string; query: string } | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    if (!following || following.query !== query) return;
    return followCatalogRequest(following.id, {
      status: (id) => session.dataClient.catalogRequests.status(id),
      visible: () => latest.current.visible(),
      onUpdate: (result) => {
        const text = catalogStateMessage(result.state);
        if (text) setMessage(text);
        if (result.state !== 'published') return;
        setFollowing(null);
        queryClient.setQueryData<CatalogPendingGame[]>(keys.catalogPending(session, following.query), (items) => items?.filter((item) => item.id !== result.id));
        void latest.current.onPublished();
      },
    });
  }, [following, query, queryClient, session]);

  const request = useCallback(
    async (item: CatalogPendingGame) => {
      if (busy || requestedIds.has(item.id)) return;
      setBusy(item.id);
      try {
        const outcome = await session.dataClient.catalogRequests.request(item.id);
        if (outcome.ok) {
          setFollowing({ id: item.id, query });
          setRequestedIds((current) => new Set(current).add(item.id));
        }
        setMessage(catalogRequestMessage(outcome));
      } catch {
        setMessage(catalogPendingLabels.offline);
      } finally {
        setBusy('');
      }
    },
    [busy, query, requestedIds, session],
  );

  return { items: ready ? (pending.data ?? []) : [], busy, requestedIds, message, request };
}
