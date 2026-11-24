"use client";

import { useCallback } from "react";
import { useApp } from "@/components/app-provider";

/**
 * Atualização otimista e silenciosa (docs/design-system.md › Anti-piscada, item 6): aplica na hora, sem aviso de
 * "salvando"; só se o servidor recusar é que reverte e mostra o erro. Devolve `true` quando salvou.
 *
 * ```ts
 * const optimistic = useQuietOptimistic();
 * const saved = await optimistic(() => setLiked(true), () => setLiked(false), () => db.from("likes").insert(row));
 * if (saved) toast.show({ message: "Curtido", undo });
 * ```
 */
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
