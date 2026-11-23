"use client";
import { useEffect, useState } from "react";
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
    <section className="my-6 rounded-xl border border-white/15 p-4">
      <h2 className="font-bold">Ainda em catalogação</h2>
      <p className="mt-2 text-sm text-zinc-400">
        Estes jogos já estão na lista aprovada. Solicitar aumenta a prioridade;
        a publicação depende da pesquisa e revisão, e pode levar algum tempo.
      </p>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3">
            <span>{item.title}</span>
            <button
              disabled={!!busy || requestedIds.has(item.id)}
              className="rounded border border-white/20 px-3 py-2 disabled:opacity-60"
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
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{message}</p>
    </section>
  );
}
