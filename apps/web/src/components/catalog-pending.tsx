"use client";
import { useEffect, useState } from "react";
import { Button } from "./ui/button";
export function CatalogPending({
  query,
  onPublished,
}: {
  query: string;
  onPublished: () => unknown;
}) {
  const [items, setItems] = useState<
    { id: string; title: string; state: string }[]
  >([]);
  const [busy, setBusy] = useState("");
  // A member's request counts once; the button stays done instead of inviting repeats.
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
    const abort = new AbortController();
    async function poll() {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch(
          `/api/catalog/requests?id=${requested!.id}`,
          { signal: abort.signal },
        );
        if (!response.ok) return;
        const result = await response.json();
        if (abort.signal.aborted) return;
        if (result.state === "published") {
          setMessage("Ficha publicada. A busca foi atualizada.");
          setRequested(null);
          setItems((previous) =>
            previous.filter((item) => item.id !== result.id),
          );
          void onPublished();
        } else if (result.state === "manual_review")
          setMessage("A ficha está em revisão antes de ser publicada.");
        else if (["researching", "reviewing"].includes(result.state))
          setMessage(
            "Pesquisa e revisão em andamento. Você pode continuar usando o app.",
          );
      } catch {
        /* Offline or unmount: preserve the server-side job; never resubmit automatically. */
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 15000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [requested, query, onPublished]);
  useEffect(() => {
    const abort = new AbortController();
    if (query.length >= 2)
      void fetch(`/api/catalog/requests?q=${encodeURIComponent(query)}`, {
        signal: abort.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (!abort.signal.aborted) {
            setItems(data);
            setLoadedQuery(query);
          }
        })
        .catch(() => {});
    return () => abort.abort();
  }, [query]);
  if (query.length < 2 || loadedQuery !== query || !items.length) return null;
  return (
    <section className="space-y-2">
      <div className="px-4">
        <h2 className="text-headline text-label">Ainda em catalogação</h2>
        <p className="mt-0.5 text-footnote text-label-2">
          Estes jogos já estão na lista aprovada. Solicitar aumenta a prioridade; a publicação depende de
          pesquisa e revisão e pode levar algum tempo.
        </p>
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
                    const r = await fetch("/api/catalog/requests", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: item.id }),
                    });
                    if (r.ok) {
                      setRequested({ id: item.id, query });
                      setRequestedIds((current) => new Set(current).add(item.id));
                    }
                    setMessage(
                      r.ok
                        ? "Solicitação registrada na fila. Você pode continuar usando o app."
                        : r.status === 429
                          ? "Muitas solicitações em pouco tempo. Tente novamente em um minuto."
                          : r.status === 401 || r.status === 403
                            ? "Sua sessão expirou. Entre novamente para solicitar."
                            : "Não foi possível solicitar agora.",
                    );
                  } catch {
                    setMessage("Sem conexão. Tente novamente.");
                  } finally {
                    setBusy("");
                  }
                }}
              >
                {requestedIds.has(item.id) ? "Solicitado" : "Solicitar"}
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
