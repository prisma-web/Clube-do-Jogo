"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Club } from "@/components/club-context";

const KEY = "clube-do-jogo:last-club";
const EVENT = "clube-do-jogo:last-club-change";

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * O último clube usado ("meu clube agora"). Lembra o clube da rota atual e, fora de rotas de clube (Explorar,
 * Diário, Atividade, Perfil), devolve o último visitado, para a aba Clube voltar a ele.
 */
export function useLastClub(current: Club | null, clubs: Club[]): Club | null {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  useEffect(() => {
    if (!current || current.slug === read()) return;
    try {
      localStorage.setItem(KEY, current.slug);
    } catch {
      // Armazenamento bloqueado: a aba Clube cai no primeiro clube.
    }
    window.dispatchEvent(new Event(EVENT));
  }, [current]);
  if (current) return current;
  return clubs.find((club) => club.slug === stored) || clubs[0] || null;
}
