"use client";
import { RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { themes } from "@/lib/themes";
import { useApp } from "./app-provider";
import { Button, IconButton } from "./ui/button";
import { SectionHeader } from "./ui/page";
import { queryKeys } from "@clube-do-jogo/data";

type Purchase = {
  id: string;
  product: string;
  theme_id: string | null;
  months: number | null;
  amount_cents: number;
  status: string;
  created_at: string;
};
const labels: Record<string, string> = {
  pending: "Aguardando confirmação",
  paid: "Confirmado",
  failed: "Falhou",
  expired: "Expirou",
  refunded: "Reembolsado",
  disputed: "Em disputa",
};
const tones: Record<string, string> = {
  pending: "tone-warning",
  paid: "tone-positive",
  failed: "tone-negative",
  disputed: "tone-negative",
};

export function PurchaseHistory({ clubId, onResume }: { clubId: string; onResume: (order: Purchase) => void }) {
  const { user } = useApp();
  const query = useStaleQuery<Purchase[]>(
    queryKeys.purchases(clubId),
    async () => {
      const { data, error } = await createClient()
        .from("checkout_orders")
        .select("id,product,theme_id,months,amount_cents,status,created_at")
        .eq("club_id", clubId)
        .eq("buyer_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as Purchase[];
    },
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
                      {order.product === "theme"
                        ? `Tema ${themes.find((theme) => theme.id === order.theme_id)?.name || order.theme_id}`
                        : `Premium · ${order.months} meses`}
                    </span>
                    <span className="tabular shrink-0 text-body text-label-2">
                      {(order.amount_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className={`${tones[order.status] || ""} ${tones[order.status] ? "tone-text" : "text-label-2"} text-subhead font-medium`}>
                      {labels[order.status] || order.status}
                    </span>
                    <span className="text-footnote text-label-2">
                      {new Date(order.created_at).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-caption text-label-3">Pedido {order.id}</p>
                  {order.status === "pending" && order.product !== "theme" && (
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
