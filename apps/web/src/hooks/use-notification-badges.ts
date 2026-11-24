"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";

export interface NotificationBadges {
  /** Não lidas no total (aba Atividade). */
  total: number;
  /** Não lidas por clube (sidebar e seletor de clubes). */
  byClub: Record<string, number>;
}

const EMPTY: NotificationBadges = { total: 0, byClub: {} };

// Um só estado para o app: o shell mostra os badges e a central (Atividade) os ajusta na hora ao marcar como
// lida. O último valor fica em memória, então trocar de tela não faz o badge sumir e voltar.
let badges: NotificationBadges = EMPTY;
const listeners = new Set<() => void>();
/** Quem quer saber que as notificações mudaram no servidor (a lista da central recarrega). */
const changeListeners = new Set<() => void>();
let reload: (() => void) | null = null;
/** A conta dona dos badges em memória: outra conta começa do zero. */
let badgesAccount: string | null = null;

function setBadges(next: NotificationBadges) {
  if (next.total === badges.total && JSON.stringify(next.byClub) === JSON.stringify(badges.byClub)) return;
  badges = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Ajuste otimista dos badges: `delta` negativo ao marcar como lida, positivo ao desfazer. A contagem real
 * chega logo depois pelo servidor e substitui esta.
 */
export function adjustNotificationBadges(changes: ReadonlyArray<{ clubId: string | null; delta: number }>) {
  const byClub = { ...badges.byClub };
  let total = badges.total;
  for (const { clubId, delta } of changes) {
    total = Math.max(0, total + delta);
    if (!clubId) continue;
    const next = Math.max(0, (byClub[clubId] || 0) + delta);
    if (next) byClub[clubId] = next;
    else delete byClub[clubId];
  }
  setBadges({ total, byClub });
}

/** Zera os badges na hora ("Marcar todas como lidas"). */
export function clearNotificationBadges() {
  setBadges(EMPTY);
}

/** Pede a contagem real de novo (depois de uma escrita). */
export function refreshNotificationBadges() {
  reload?.();
}

/** Avisa quando uma notificação desta conta foi criada ou mudou (um só canal de realtime para o app todo). */
export function onNotificationsChanged(listener: () => void) {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/** Só lê os badges (telas dentro do shell, que já mantém a contagem em dia com `useNotificationBadges`). */
export function useNotificationBadgeValues() {
  return useSyncExternalStore(
    subscribe,
    () => badges,
    () => EMPTY,
  );
}

/**
 * Contagem de notificações não lidas para os badges do shell: uma chamada a `unread_notification_summary()`
 * (total e por clube), refeita quando uma notificação desta conta muda. Antes da migração (ou sem rede) falha
 * em silêncio e mostra zero.
 */
export function useNotificationBadges(accountId: string | null) {
  const current = useSyncExternalStore(
    subscribe,
    () => badges,
    () => EMPTY,
  );
  useEffect(() => {
    if (!accountId || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    if (badgesAccount !== accountId) {
      badgesAccount = accountId;
      setBadges(EMPTY);
    }
    let active = true;
    let missing = false;
    let seq = 0;
    const supabase = createClient();
    const load = async () => {
      if (missing) return;
      const request = ++seq;
      try {
        const { data, error } = await supabase.rpc("unread_notification_summary");
        if (error) {
          // Função ausente (PGRST202): nada a mostrar até a migração existir.
          if (error.code === "PGRST202") missing = true;
          return;
        }
        // Só a resposta mais nova vale: uma antiga não pode desfazer um ajuste feito depois dela.
        if (!active || request !== seq) return;
        const summary = (data || {}) as { total?: number; clubs?: Record<string, number> };
        const byClub: Record<string, number> = {};
        for (const [clubId, count] of Object.entries(summary.clubs || {}))
          if (Number(count) > 0) byClub[clubId] = Number(count);
        setBadges({ total: Number(summary.total) || 0, byClub });
      } catch {
        // Sem rede: mantém o último valor.
      }
    };
    reload = () => void load();
    void load();
    let timer: number | undefined;
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(`my-notifications:${accountId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${accountId}` },
          () => {
            // Várias mudanças juntas (marcar todas como lidas) viram uma só recarga.
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
              void load();
              changeListeners.forEach((listener) => listener());
            }, 150);
          },
        ),
    );
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      reload = null;
      window.clearTimeout(timer);
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [accountId]);
  return current;
}
