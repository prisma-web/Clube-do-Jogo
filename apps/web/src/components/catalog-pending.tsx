"use client";
import { useEffect, useState } from "react";
export function CatalogPending({ query }: { query: string }) {
  const [items, setItems] = useState<
    { id: string; title: string; state: string }[]
  >([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    if (query.length >= 2)
      void fetch(`/api/catalog/requests?q=${encodeURIComponent(query)}`, {
        signal: abort.signal,
      })
        .then((r) => (r.ok ? r.json() : []))
        .then(setItems)
        .catch(() => {});
    return () => abort.abort();
  }, [query]);
  if (query.length < 2 || !items.length) return null;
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
              disabled={!!busy}
              className="rounded border border-white/20 px-3 py-2"
              onClick={async () => {
                setBusy(item.id);
                try {
                  const r = await fetch("/api/catalog/requests", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: item.id }),
                  });
                  setMessage(
                    r.ok
                      ? "Solicitação registrada. O processamento continua em segundo plano."
                      : "Não foi possível solicitar agora.",
                  );
                } catch {
                  setMessage("Sem conexão. Tente novamente.");
                } finally {
                  setBusy("");
                }
              }}
            >
              Solicitar
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{message}</p>
    </section>
  );
}
