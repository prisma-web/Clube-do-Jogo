"use client";

import { useMemo } from "react";
import { useApp } from "@/components/app-provider";
import { ClubContext, useClub } from "@/components/club-context";
import { prefetchStaleQuery, queryKey, setQueryData } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

export function PersonalScope({ children }: { children: React.ReactNode }) {
  const context = useClub();
  const value = useMemo(() => ({ ...context, clubId: null, club: null }), [context]);
  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>;
}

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
      me: userId ? { id: userId, name: name || "Você", avatar_url: avatarUrl, avatar_crop: avatarCrop } : null,
      cacheKey: (rawKey: string) => queryKey(accountId, null, rawKey),
    }),
    [accountId, avatarCrop, avatarUrl, isDemo, name, supabase, userId],
  );
}

const ABSENT = Symbol("absent");

export async function peekQuery<T>(key: string): Promise<T | undefined> {
  try {
    return await prefetchStaleQuery<T>(key, () => Promise.reject(ABSENT), Number.POSITIVE_INFINITY);
  } catch {
    return undefined;
  }
}

export async function patchQuery<T>(key: string, update: (current: T) => T): Promise<boolean> {
  const current = await peekQuery<T>(key);
  if (current === undefined) return false;
  setQueryData<T>(key, (latest) => update(latest === undefined ? current : latest));
  return true;
}

export async function refreshQuery<T>(key: string, fetcher: () => Promise<T>): Promise<void> {
  if ((await peekQuery<T>(key)) === undefined) return;
  await prefetchStaleQuery(key, fetcher, 0, { force: true }).catch(() => undefined);
}
