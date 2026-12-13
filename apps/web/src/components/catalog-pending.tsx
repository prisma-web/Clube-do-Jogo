"use client";
import { useEffect, useState } from "react";
import type { CatalogPendingGame } from "@clube-do-jogo/data";
import {
  CATALOG_PENDING_MIN_QUERY,
  CATALOG_REQUEST_POLL_MS,
  catalogPendingLabels,
  catalogRequestMessage,
  catalogStateMessage,
} from "@clube-do-jogo/domain";
import { useAppPick } from "./app-provider";
import { Button } from "./ui/button";
export function CatalogPending({
  query,
  onPublished,
}: {
  query: string;
  onPublished: () => unknown;
}) {
  const { dataClient } = useAppPick("dataClient");
  const requests = dataClient.catalogRequests;
  const [items, setItems] = useState<CatalogPendingGame[]>([]);
  const [busy, setBusy] = useState("");
  const [requestedIds, setRequestedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [message, setMessage] = useState("");
  const [requested, setRequested] = useState<{
    id: string;
    query: string;
  } | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  useEffect(() => {
    if (!requested || requested.query !== query) return;
    let alive = true;
    async function poll() {
      if (document.visibilityState === "hidden") return;
      try {
        const result = await requests.status(requested!.id);
        if (!alive) return;
        const text = catalogStateMessage(result.state);
        if (text) setMessage(text);
        if (result.state === "published") {
          setRequested(null);
          setItems((previous) =>
            previous.filter((item) => item.id !== result.id),
          );
          void onPublished();
        }
      } catch {
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), CATALOG_REQUEST_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [requested, query, onPublished, requests]);
  useEffect(() => {
    let alive = true;
    if (query.length >= CATALOG_PENDING_MIN_QUERY)
      void requests
        .pending(query)
        .catch(() => [])
        .then((data) => {
          if (alive) {
            setItems(data);
            setLoadedQuery(query);
          }
        });
    return () => {
      alive = false;
    };
  }, [query, requests]);
  if (query.length < CATALOG_PENDING_MIN_QUERY || loadedQuery !== query || !items.length) return null;
  return (
    <section className="space-y-2">
      <div className="px-4">
        <h2 className="text-headline text-label">{catalogPendingLabels.title}</h2>
        <p className="mt-0.5 text-footnote text-label-2">{catalogPendingLabels.description}</p>
      </div>
      <div className="card overflow-hidden">
        <ul className="divide-y divide-separator">
          {items.map((item) => (
            <li key={item.id} className="flex min-h-[3.25rem] items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0 truncate text-body text-label">{item.title}</span>
              <Button
                size="sm"
                variant={requestedIds.has(item.id) ? "gray" : "tinted"}
                loading={busy === item.id}
                disabled={!!busy || requestedIds.has(item.id)}
                onClick={async () => {
                  setBusy(item.id);
                  try {
                    const outcome = await requests.request(item.id);
                    if (outcome.ok) {
                      setRequested({ id: item.id, query });
                      setRequestedIds((current) => new Set(current).add(item.id));
                    }
                    setMessage(catalogRequestMessage(outcome));
                  } catch {
                    setMessage(catalogPendingLabels.offline);
                  } finally {
                    setBusy("");
                  }
                }}
              >
                {requestedIds.has(item.id) ? catalogPendingLabels.requested : catalogPendingLabels.request}
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <p role="status" className="min-h-[1.125rem] px-4 text-footnote text-label-2">
        {message}
      </p>
    </section>
  );
}
