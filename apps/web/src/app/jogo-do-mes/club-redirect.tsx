"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "@/components/club-provider";
import { useLastClub } from "@/hooks/use-last-club";
import { legacyCyclePath } from "./cycle-path";

/**
 * As rotas de topo antigas (`/jogo-do-mes`, `/ranking`, `/admin`) levam ao clube atual: o último usado ou o primeiro da
 * lista (`/jogo-do-mes` vai à página do clube, ou à do ciclo
 * pedido). Sem clube, vão para `/clubes`. Não mostra nada enquanto decide (a troca é imediata com a lista em cache).
 */
export function ClubRedirect({ to }: { to: "jogo-do-mes" | "ranking" | "membros" }) {
  const { clubs, loading } = useClub();
  const club = useLastClub(null, clubs);
  const router = useRouter();
  const slug = loading ? undefined : club?.slug || null;
  useEffect(() => {
    if (slug === undefined) return;
    if (!slug) router.replace("/clubes");
    else if (to === "jogo-do-mes") router.replace(legacyCyclePath(slug, new URLSearchParams(window.location.search)));
    else router.replace(`/c/${slug}/${to}`);
  }, [router, slug, to]);
  return <div className="min-h-[60dvh]" role="status" aria-label="Abrindo o clube" />;
}
