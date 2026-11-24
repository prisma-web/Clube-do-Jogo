"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { sectionOf } from "@/lib/sections";

let previousPath: string | null = null;

/** Navegação em profundidade: mesma seção e rota mais funda que a anterior (lista → detalhe). */
function isDrillDown(from: string | null, to: string) {
  if (!from || from === to) return false;
  const section = sectionOf(to);
  if (!section || section !== sectionOf(from)) return false;
  return to.split("/").length > from.split("/").length;
}

/**
 * Transições de página (docs/design-system.md › Movimento): troca de aba é instantânea; só a navegação em
 * profundidade ganha push lateral, e só no celular (a classe `ui-push` só anima abaixo de 900 px).
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Decidido uma vez por montagem (o template remonta a cada navegação).
  const [push] = useState(() => isDrillDown(previousPath, pathname));
  useEffect(() => {
    previousPath = pathname;
  }, [pathname]);
  return <div className={push ? "ui-push" : undefined}>{children}</div>;
}
