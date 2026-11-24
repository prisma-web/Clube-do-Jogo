"use client";

import { useMemo } from "react";
import { useApp } from "@/components/app-provider";
import { ClubContext, useClub } from "@/components/club-context";
import { prefetchStaleQuery, queryKey, setQueryData } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

/**
 * The diary belongs to the account, not to a club. `useStaleQuery` keys its cache by the current
 * club, so the same diary data read on a club route (the game page under `/c/<slug>`) and on a
 * personal route (`/diario`) would land in two entries and an update made on one screen would not
 * reach the other. Inside `PersonalScope` the club is hidden, so every diary query uses the
 * personal key wherever the component is rendered.
 */
export function PersonalScope({ children }: { children: React.ReactNode }) {
  const context = useClub();
  const value = useMemo(() => ({ ...context, clubId: null, club: null }), [context]);
  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}

/** Wraps an exported diary component in `PersonalScope`. */
export function personal<P extends object>(Component: React.ComponentType<P>) {
  function Scoped(props: P) {
    return (
      <PersonalScope>
        <Component {...props} />
      </PersonalScope>
    );
  }
  Scoped.displayName = `Personal(${Component.displayName || Component.name || "Component"})`;
  return Scoped;
}

/** The signed-in account, the account-scoped Supabase client and the full cache key of a diary query. */
export function useDiary() {
  const { user, profile, isDemo } = useApp();
  const { accountId } = useClub();
  const supabase = useMemo(() => createClient(), []);
  const userId = user?.id ?? null;
  const name = profile?.name || null;
  const avatarUrl = profile?.avatar_url || null;
  const avatarCrop = profile?.avatar_crop || null;
  return useMemo(
    () => ({
      supabase,
      userId,
      isDemo,
      /** The signed-in person as a card (for rows written before the server answers). */
      me: userId ? { id: userId, name: name || "Você", avatar_url: avatarUrl, avatar_crop: avatarCrop } : null,
      cacheKey: (rawKey: string) => queryKey(accountId, null, rawKey),
    }),
    [accountId, avatarCrop, avatarUrl, isDemo, name, supabase, userId],
  );
}

const ABSENT = Symbol("absent");

/** What is cached for a key right now (waiting for a request already in flight), without fetching. */
export async function peekQuery<T>(key: string): Promise<T | undefined> {
  try {
    return await prefetchStaleQuery<T>(key, () => Promise.reject(ABSENT), Number.POSITIVE_INFINITY);
  } catch {
    return undefined;
  }
}

/**
 * Applies an optimistic change to a cached query. A key that was never loaded is left alone: the
 * screen that needs it fetches the fresh value. Returns whether something was patched.
 */
export async function patchQuery<T>(key: string, update: (current: T) => T): Promise<boolean> {
  const current = await peekQuery<T>(key);
  if (current === undefined) return false;
  setQueryData<T>(key, (latest) => update(latest === undefined ? current : latest));
  return true;
}

/** Refetches a key in the background, but only when some screen already loaded it. */
export async function refreshQuery<T>(key: string, fetcher: () => Promise<T>): Promise<void> {
  if ((await peekQuery<T>(key)) === undefined) return;
  await prefetchStaleQuery(key, fetcher, 0, { force: true }).catch(() => undefined);
}
