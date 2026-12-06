"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { uniqueTopic } from "@clube-do-jogo/data";
import { subscribeChannel } from "@/lib/realtime";

export interface NotificationBadges {
  total: number;
  byClub: Record<string, number>;
}

const EMPTY: NotificationBadges = { total: 0, byClub: {} };

let badges: NotificationBadges = EMPTY;
const listeners = new Set<() => void>();
const changeListeners = new Set<() => void>();
let reload: (() => void) | null = null;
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

export function clearNotificationBadges() {
  setBadges(EMPTY);
}

export function refreshNotificationBadges() {
  reload?.();
}

export function onNotificationsChanged(listener: () => void) {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function useNotificationBadgeValues() {
  return useSyncExternalStore(
    subscribe,
    () => badges,
    () => EMPTY,
  );
}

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
          if (error.code === "PGRST202") missing = true;
          return;
        }
        if (!active || request !== seq) return;
        const summary = (data || {}) as { total?: number; clubs?: Record<string, number> };
        const byClub: Record<string, number> = {};
        for (const [clubId, count] of Object.entries(summary.clubs || {}))
          if (Number(count) > 0) byClub[clubId] = Number(count);
        setBadges({ total: Number(summary.total) || 0, byClub });
      } catch {
      }
    };
    reload = () => void load();
    void load();
    let timer: number | undefined;
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase
        .channel(uniqueTopic(`my-notifications:${accountId}`))
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "user_notifications", filter: `user_id=eq.${accountId}` },
          () => {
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
