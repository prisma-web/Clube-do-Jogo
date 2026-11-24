"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "@/components/club-provider";
import { useLastClub } from "@/hooks/use-last-club";

/**
 * As rotas de topo antigas (`/jogo-do-mes`, `/ranking`, `/admin`) levam ao clube atual: o último usado ou o primeiro da
 * lista. Sem clube, vão para `/clubes`. Não mostra nada enquanto decide (a troca é imediata com a lista em cache).
 */
export function ClubRedirect({ to }: { to: "jogo-do-mes" | "ranking" | "membros" }) {
  const { clubs, loading } = useClub();
  const club = useLastClub(null, clubs);
  const router = useRouter();
  const target = loading ? null : club ? `/c/${club.slug}/${to}` : "/clubes";
  useEffect(() => {
    if (target) router.replace(target);
  }, [router, target]);
  return <div className="min-h-[60dvh]" role="status" aria-label="Abrindo o clube" />;
}
