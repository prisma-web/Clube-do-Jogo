"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useAppRouter } from "@/hooks/use-app-router";

type Options = Parameters<ReturnType<typeof useAppRouter>["push"]>[1];

export function useNav() {
  const router = useAppRouter();
  return useMemo(
    () => ({
      prefetch: (href: string) => router.prefetch(href),
      push: (href: string, options?: Options) => router.push(href, options),
      replace: (href: string, options?: Options) => router.replace(href, options),
    }),
    [router],
  );
}

export function useNavTarget(href: string | null, { eager = true }: { eager?: boolean } = {}) {
  const nav = useNav();
  const prefetch = useCallback(() => {
    if (href) nav.prefetch(href);
  }, [href, nav]);
  const go = useCallback(() => {
    if (href) nav.push(href);
  }, [href, nav]);
  useEffect(() => {
    if (eager) prefetch();
  }, [eager, prefetch]);
  return { prefetch, go };
}
