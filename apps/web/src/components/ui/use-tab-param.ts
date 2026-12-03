"use client";

import { useCallback } from "react";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";

export function useTabParam<T extends string>(key: string, values: readonly T[], fallback: T) {
  const candidate = useUrlParams().get(key);
  const value = values.includes(candidate as T) ? (candidate as T) : fallback;
  const setValue = useCallback((next: T) => replaceUrlParams({ [key]: next === fallback ? null : next }), [fallback, key]);
  return [value, setValue] as const;
}
