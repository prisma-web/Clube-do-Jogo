"use client";
import { RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { themes } from "@/lib/themes";
import { useApp } from "./app-provider";
import { Button, IconButton } from "./ui/button";
import { SectionHeader } from "./ui/page";
import { queryKeys, readClubPurchases } from "@clube-do-jogo/data";
import { purchaseStatusLabels, purchaseStatusTones } from "@clube-do-jogo/domain";
import { canResumePurchase, formatCents, purchaseTitle, type ClubPurchase } from "@clube-do-jogo/domain/club-admin";
import { formatNumericDay } from "@clube-do-jogo/domain/when";

type Purchase = ClubPurchase;
const tones: Record<string, string> = Object.fromEntries(
  Object.entries(purchaseStatusTones).map(([status, tone]) => [status, `tone-${tone}`]),
);

export function PurchaseHistory({ clubId, onResume }: { clubId: string; onResume: (order: Purchase) => void }) {
  const { user } = useApp();
  const query = useStaleQuery<Purchase[]>(
    queryKeys.purchases(clubId),
    () => readClubPurchases(createClient(), clubId, user!.id),
    Boolean(user),
  );
  const orders = query.data;
  return (
    <section>
      <SectionHeader
        title="Suas compras neste clube"
        action={
          <IconButton
            label="Atualizar compras"
            size="sm"
            variant="plain"
            disabled={query.isRefreshing}
            onClick={() => void query.refresh()}
          >
            <RefreshCw className={query.isRefreshing ? "animate-spin" : undefined} />
          </IconButton>
        }
      />
      <p className="text-footnote text-label-2">
        O retorno do checkout não concede benefícios. Aguarde a confirmação do pagamento.
      </p>
      <div className="mt-3 min-h-11">
        {query.status === "error" ? (
          <p role="alert" className="text-subhead text-label-2">
            Não foi possível consultar suas compras.
          </p>
        ) : orders && !orders.length ? (
          <p className="text-subhead text-label-2">Nenhuma compra registrada.</p>
        ) : orders ? (
          <div className="card overflow-hidden">
            <ul className="divide-y divide-separator">
              {orders.map((order) => (
                <li key={order.id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-body text-label">
                      {purchaseTitle(order, themes.find((theme) => theme.id === order.theme_id)?.name)}
                    </span>
                    <span className="tabular shrink-0 text-body text-label-2">
                      {formatCents(order.amount_cents)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className={`${tones[order.status] || ""} ${tones[order.status] ? "tone-text" : "text-label-2"} text-subhead font-medium`}>
                      {purchaseStatusLabels[order.status] || order.status}
                    </span>
                    <span className="text-footnote text-label-2">
                      {formatNumericDay(order.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-caption text-label-3">Pedido {order.id}</p>
                  {canResumePurchase(order) && (
                    <Button variant="tinted" size="sm" className="mt-2" onClick={() => onResume(order)}>
                      Retomar pagamento
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
