"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";

export interface NotificationBadges {
  /** Não lidas no total (aba Atividade). */
  total: number;
  /** Não lidas por clube (sidebar e seletor de clubes). */
  byClub: Record<string, number>;
}

const EMPTY: NotificationBadges = { total: 0, byClub: {} };
let lastKnown: NotificationBadges = EMPTY;

/**
 * Contagem de notificações não lidas para os badges do shell. Usa a RPC `unread_notification_count()` e a tabela
 * `user_notifications` quando existem; antes da migração (ou sem rede) falha em silêncio e mostra zero.
 * O último valor fica em memória, então trocar de tela não faz o badge sumir e voltar.
 */
export function useNotificationBadges(accountId: string | null) {
  const [badges, setBadges] = useState<NotificationBadges>(lastKnown);
  useEffect(() => {
    if (!accountId || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    let active = true;
    let missing = false;
    const supabase = createClient();
    const load = async () => {
      if (missing) return;
      try {
        const [count, rows] = await Promise.all([
          supabase.rpc("unread_notification_count"),
          supabase
            .from("user_notifications")
            .select("club_id")
            .is("read_at", null)
            .limit(500),
        ]);
        if (count.error) {
          // Função ausente (PGRST202) ou tabela ausente: nada a mostrar até a migração existir.
          missing = true;
          return;
        }
        const byClub: Record<string, number> = {};
        for (const row of (rows.data || []) as Array<{ club_id: string | null }>) {
          if (row.club_id) byClub[row.club_id] = (byClub[row.club_id] || 0) + 1;
        }
        const next = { total: Number(count.data) || 0, byClub };
        lastKnown = next;
        if (active) setBadges(next);
      } catch {
        // Sem rede: mantém o último valor.
      }
    };
    void load();
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(`my-notifications:${accountId}`).on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_notifications",
          filter: `user_id=eq.${accountId}`,
        },
        () => void load(),
      ),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [accountId]);
  return badges;
}
