"use client";

import { useCallback } from "react";
import { useApp } from "@/components/app-provider";

export function useQuietOptimistic() {
  const { showError } = useApp();
  return useCallback(
    async (apply: () => void, rollback: () => void, operation: () => PromiseLike<unknown>) => {
      apply();
      try {
        const result = await operation();
        const error =
          result && typeof result === "object" && "error" in result ? (result as { error?: unknown }).error : null;
        if (error) throw error;
        return true;
      } catch (error) {
        rollback();
        showError(error);
        return false;
      }
    },
    [showError],
  );
}
