"use client";

// eslint-disable-next-line no-restricted-imports
import { useRouter } from "next/navigation";
import { useMemo } from "react";

export function useAppRouter() {
  const router = useRouter();
  return useMemo<typeof router>(
    () => ({
      ...router,
      push: (href, options) => router.push(href, { scroll: false, ...options }),
      replace: (href, options) => router.replace(href, { scroll: false, ...options }),
    }),
    [router],
  );
}
