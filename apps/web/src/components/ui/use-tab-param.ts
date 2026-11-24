"use client";

import { useCallback } from "react";
import { useUrlParams } from "@/hooks/use-url-state";

// O mesmo evento que hooks/use-url-state.ts emite: avisa quem lê a URL que ela mudou.
const URL_CHANGE_EVENT = "clube-do-jogo:url-change";

/**
 * Aba de uma tela guardada na URL (`?section=progress`), para o link abrir na aba certa. Ao contrário de
 * `useUrlTab`, trocar de aba **substitui** a entrada do histórico: Voltar sai da tela em vez de percorrer as
 * abas visitadas (HIG: um controle segmentado não é navegação).
 */
export function useTabParam<T extends string>(key: string, values: readonly T[], fallback: T) {
  const candidate = useUrlParams().get(key);
  const value = values.includes(candidate as T) ? (candidate as T) : fallback;
  const setValue = useCallback(
    (next: T) => {
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      window.dispatchEvent(new Event(URL_CHANGE_EVENT));
    },
    [fallback, key],
  );
  return [value, setValue] as const;
}
