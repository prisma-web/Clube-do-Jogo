"use client";
import { useEffect, useRef, useState } from "react";
import { ClubPlanPanel } from "@/components/club-plan-panel";
import { useClub } from "@/components/club-provider";
import { themes } from "@/lib/themes";
import { PurchaseHistory } from "@/components/purchase-history";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Page, PageHeader, SectionHeader } from "@/components/ui/page";
export default function Shop() {
  const { club } = useClub();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [owned, setOwned] = useState<string[] | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const requests = useRef<Record<string, string>>({});
  const [offers, setOffers] = useState<
    { months: number; priceCents: number }[] | null
  >(null);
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
    setMessage("");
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
  if (!club) return null;
  const currency = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <Page width="md">
      <PageHeader
        back={`/c/${club.slug}/configuracoes`}
        title="Loja do clube"
        subtitle={`O que você compra fica em ${club.name}, mesmo se você sair.`}
      />
      <ClubPlanPanel />
      {enabled === false && (
        <Notice tone="info" title="Compras ainda indisponíveis">
          Os pagamentos serão liberados depois do beta. Você já pode conhecer os temas.
        </Notice>
      )}
      {message && <Notice tone="error">{message}</Notice>}

      <section>
        <SectionHeader title="Temas" />
        <ul className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {themes
            .filter((t) => t.id !== "original")
            .map((theme) => {
              const known = owned !== null;
              const has = owned?.includes(theme.id) ?? false;
              return (
                <li key={theme.id} className="card flex min-w-0 items-center gap-3 p-3">
                  <span
                    aria-hidden
                    className="flex h-14 w-20 shrink-0 overflow-hidden rounded-[calc(var(--r-card)-8px)] shadow-[inset_0_0_0_0.5px_var(--separator)]"
                  >
                    {theme.colors.map((color) => (
                      <span key={color} style={{ background: color }} className="flex-1" />
                    ))}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-headline text-label">{theme.name}</h3>
                    <p className="min-h-[1.25rem] text-footnote text-label-2">
                      {known ? (has ? "O clube já tem" : "R$ 3,00 · para este clube") : null}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={has ? "gray" : "tinted"}
                    disabled={busy || has || !enabled || !known}
                    className={known ? undefined : "invisible"}
                    onClick={() => void checkout("theme", theme.id)}
                    aria-label={has ? `${theme.name}: o clube já possui` : `Presentear o clube com ${theme.name}`}
                  >
                    {has ? "Adquirido" : "Presentear"}
                  </Button>
                </li>
              );
            })}
        </ul>
      </section>

      <section>
        <SectionHeader title="Premium para o clube" />
        <p className="text-subhead text-label-2">
          Até 50 membros e até 10 jogos por pessoa na votação. O período comprado soma ao premium existente.
        </p>
        {offers === null ? (
          <div className="mt-3 min-h-10" />
        ) : offers.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {offers.map((o) => (
              <Button
                key={o.months}
                variant="tinted"
                disabled={busy || !enabled}
                onClick={() => void checkout("premium", undefined, o.months)}
              >
                {o.months} meses · {currency(o.priceCents)}
              </Button>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-subhead text-label-2">
            Preço em definição. Disponível após a configuração de pagamentos.
          </p>
        )}
      </section>

      <PurchaseHistory
        clubId={club.id}
        onResume={(order) => {
          if (!busy) void checkout(order.product, order.theme_id || undefined, order.months || undefined, order.id);
        }}
      />
    </Page>
  );
}
