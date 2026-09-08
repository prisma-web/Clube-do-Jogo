"use client";
import { useEffect, useRef, useState } from "react";
import { ClubPlanPanel } from "@/components/club-plan-panel";
import { useClub } from "@/components/club-provider";
import { themes } from "@/lib/themes";
import { PurchaseHistory } from "@/components/purchase-history";
import { createClient } from "@/lib/supabase/client";
export default function Shop() {
  const { club } = useClub();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [owned, setOwned] = useState<string[]>([]);
  const [enabled, setEnabled] = useState(false);
  const requests = useRef<Record<string, string>>({});
  const [offers, setOffers] = useState<
    { months: number; priceCents: number }[]
  >([]);
  useEffect(() => {
    void fetch("/api/billing/products")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setOffers(data.premium);
          setEnabled(data.enabled);
        }
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!club) return;
    let active = true;
    void createClient()
      .from("club_theme_licenses")
      .select("theme_id")
      .eq("club_id", club.id)
      .is("revoked_at", null)
      .then(({ data }) => {
        if (active) setOwned((data || []).map((t) => t.theme_id));
      });
    return () => {
      active = false;
    };
  }, [club]);
  async function checkout(
    product: string,
    themeId?: string,
    months?: number,
    requestId?: string,
  ) {
    setBusy(true);
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clubId: club?.id,
          product,
          themeId,
          months,
          requestId:
            requestId ||
            (requests.current[`${product}:${themeId || months}`] ||=
              crypto.randomUUID()),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      window.location.assign(data.url);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-8">
      <ClubPlanPanel />
      <div>
        <h1 className="text-3xl font-bold">Loja de temas</h1>
        <p className="mt-2 text-zinc-400">
          Um presente para {club?.name}. O tema permanece no clube mesmo se você
          sair.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {themes
          .filter((t) => t.id !== "original")
          .map((theme) => (
            <article
              key={theme.id}
              className="rounded-xl border border-white/10 p-5"
            >
              <div
                className="mb-5 flex h-16 overflow-hidden rounded-lg"
                aria-hidden="true"
              >
                {theme.colors.map((color) => (
                  <span
                    key={color}
                    style={{ background: color }}
                    className="flex-1"
                  />
                ))}
              </div>
              <h2 className="font-bold">{theme.name}</h2>
              <p className="my-3">R$ 3,00 · para este clube</p>
              <button
                disabled={busy || owned.includes(theme.id) || !enabled}
                className="rounded-lg bg-violet-600 px-4 py-3"
                onClick={() => void checkout("theme", theme.id)}
              >
                {owned.includes(theme.id)
                  ? "O clube já possui"
                  : enabled
                    ? "Presentear clube"
                    : "Compras ainda indisponíveis"}
              </button>
            </article>
          ))}
      </div>
      <section className="border-t border-white/10 pt-6">
        <h2 className="text-xl font-bold">Premium para o clube</h2>
        <p className="my-3 text-zinc-400">
          Até 50 membros e até 10 jogos por pessoa na votação. O período
          comprado soma ao premium existente.
        </p>
        {offers.length ? (
          <div className="flex flex-wrap gap-3">
            {offers.map((o) => (
              <button
                key={o.months}
                disabled={busy}
                className="rounded border border-white/20 px-4 py-3"
                onClick={() => void checkout("premium", undefined, o.months)}
              >
                {o.months} meses ·{" "}
                {(o.priceCents / 100).toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </button>
            ))}
          </div>
        ) : (
          <p>
            Preço em definição. Disponível após a configuração de pagamentos.
          </p>
        )}
      </section>
      {club && (
        <PurchaseHistory
          clubId={club.id}
          onResume={(order) => {
            if (!busy)
              void checkout(
                order.product,
                order.theme_id || undefined,
                order.months || undefined,
                order.id,
              );
          }}
        />
      )}
      <p role="status">{message}</p>
    </div>
  );
}
