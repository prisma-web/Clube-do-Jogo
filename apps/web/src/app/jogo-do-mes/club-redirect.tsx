"use client";

import { useEffect } from "react";
import { useNav } from "@/hooks/use-nav-target";
import { useClub } from "@/components/club-provider";
import { useLastClub } from "@/hooks/use-last-club";
import { legacyCyclePath } from "./cycle-path";

export function ClubRedirect({ to }: { to: "jogo-do-mes" | "ranking" | "membros" | "estante" | `retrospectiva/${number}` }) {
  const { clubs, loading } = useClub();
  const club = useLastClub(null, clubs);
  const nav = useNav();
  const slug = loading ? undefined : club?.slug || null;
  useEffect(() => {
    if (slug === undefined) return;
    if (!slug) nav.replace("/clubes");
    else if (to === "jogo-do-mes") nav.replace(legacyCyclePath(slug, new URLSearchParams(window.location.search)));
    else nav.replace(`/c/${slug}/${to}${window.location.search}`);
  }, [nav, slug, to]);
  return <div className="min-h-[60svh]" role="status" aria-label="Abrindo o clube" />;
}
