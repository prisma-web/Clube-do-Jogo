"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./app-provider";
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
export function PurchaseHistory({
  clubId,
  onResume,
}: {
  clubId: string;
  onResume: (order: Purchase) => void;
}) {
  const { user } = useApp();
  const [orders, setOrders] = useState<Purchase[]>([]);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!user) return;
    let active = true;
    void createClient()
      .from("checkout_orders")
      .select("id,product,theme_id,months,amount_cents,status,created_at")
      .eq("club_id", clubId)
      .eq("buyer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (active) {
          setOrders(data || []);
          setError(error ? "Não foi possível consultar suas compras." : "");
        }
      });
    return () => {
      active = false;
    };
  }, [clubId, user, revision]);
  return (
    <section className="space-y-3 border-t border-white/10 pt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold">Suas compras neste clube</h2>
        <button
          onClick={() => setRevision((v) => v + 1)}
          className="rounded-lg border border-white/20 px-4 py-3"
        >
          Atualizar
        </button>
      </div>
      <p className="text-sm text-zinc-400">
        O retorno do checkout não concede benefícios. Aguarde a confirmação do
        pagamento.
      </p>
      {error && <p role="alert">{error}</p>}
      {!orders.length && !error && <p>Nenhuma compra registrada.</p>}
      <ul className="divide-y divide-white/10">
        {orders.map((order) => (
          <li key={order.id} className="space-y-2 py-4">
            <p>
              {order.product === "theme"
                ? `Tema ${order.theme_id}`
                : `Premium · ${order.months} meses`}{" "}
              ·{" "}
              {(order.amount_cents / 100).toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </p>
            <p>{labels[order.status] || order.status}</p>
            <p className="break-all text-xs text-zinc-400">Pedido {order.id}</p>
            {order.status === "pending" && (
              <button
                onClick={() => onResume(order)}
                className="rounded-lg border border-white/20 px-4 py-3"
              >
                Retomar pagamento
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
