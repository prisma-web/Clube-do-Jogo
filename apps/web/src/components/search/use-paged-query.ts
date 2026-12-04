"use client";

import { useState } from "react";
import type { ExplorePage } from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { userErrorMessage } from "@/lib/user-errors";

type Identified = { id: string };

function appendPage<T extends Identified>(current: ExplorePage<T> | undefined, page: ExplorePage<T>): ExplorePage<T> {
  const items = current?.items ?? [];
  const known = new Set(items.map((item) => item.id));
  return { items: [...items, ...page.items.filter((item) => !known.has(item.id))], hasMore: page.hasMore };
}

function keepLoadedPages<T extends Identified>(fresh: ExplorePage<T>, current: ExplorePage<T> | undefined): ExplorePage<T> {
  if (!current || !fresh.hasMore || current.items.length <= fresh.items.length) return fresh;
  return appendPage(fresh, { items: current.items.slice(fresh.items.length), hasMore: current.hasMore });
}

export function usePagedQuery<T extends Identified>(key: string, readPage: (offset: number) => Promise<ExplorePage<T>>) {
  const query = useStaleQuery<ExplorePage<T>>(key, () => readPage(0), true, {
    keepPrevious: true,
    isEmpty: (page) => page.items.length === 0,
    merge: keepLoadedPages,
  });
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [failure, setFailure] = useState({ key: "", message: "" });
  const items = query.data?.items;
  const hasMore = !query.isPlaceholder && Boolean(query.data?.hasMore);

  async function loadMore() {
    if (loadingKey === key || !hasMore) return;
    setLoadingKey(key);
    setFailure({ key: "", message: "" });
    try {
      const page = await readPage(items?.length ?? 0);
      query.setData((current) => appendPage(current, page));
    } catch (error) {
      setFailure({ key, message: userErrorMessage(error, "Não foi possível carregar mais.") });
    } finally {
      setLoadingKey((current) => (current === key ? null : current));
    }
  }

  return {
    ...query,
    items,
    hasMore,
    loadMore,
    loadingMore: loadingKey === key,
    loadMoreError: failure.key === key ? failure.message : "",
  };
}
