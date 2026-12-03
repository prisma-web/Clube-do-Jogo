"use client";
import { useEffect, useRef, useState } from "react";
import { ClubPlanPanel } from "@/components/club-plan-panel";
import { useClub } from "@/components/club-provider";
import { PurchaseHistory } from "@/components/purchase-history";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Page, PageHeader, SectionHeader } from "@/components/ui/page";
export default function Shop() {
  const { club } = useClub();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const requests = useRef<Record<number, string>>({});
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
  async function checkout(months: number, requestId?: string) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clubId: club?.id,
          product: "premium",
          months,
          requestId: requestId || (requests.current[months] ||= crypto.randomUUID()),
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
        title="Premium do clube"
        subtitle={`O que você compra fica em ${club.name}, mesmo se você sair.`}
      />
      <ClubPlanPanel />
      {enabled === false && (
        <Notice tone="info" title="Compras ainda indisponíveis">
          Os pagamentos serão liberados depois do beta.
        </Notice>
      )}
      {message && <Notice tone="error">{message}</Notice>}

      <section>
        <SectionHeader title="Presentear o clube" />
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
                onClick={() => void checkout(o.months)}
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
          if (!busy && order.months) void checkout(order.months, order.id);
        }}
      />
    </Page>
  );
}
