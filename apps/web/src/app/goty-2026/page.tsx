"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "@/components/club-provider";
import { LEGACY_CLUB_ID } from "@clube-do-jogo/data";

export default function Goty2026Redirect() {
  const { clubs, loading } = useClub();
  const router = useRouter();
  const slug = loading ? undefined : clubs.find((club) => club.id === LEGACY_CLUB_ID)?.slug || null;
  useEffect(() => {
    if (slug === undefined) return;
    if (!slug) {
      router.replace("/clubes");
      return;
    }
    const tab = new URLSearchParams(window.location.search).get("tab");
    router.replace(`/c/${slug}/goty${tab === "seu-goty" ? "?aba=seu-goty" : ""}`);
  }, [router, slug]);
  return <div className="min-h-[60svh]" role="status" aria-label="Abrindo o GOTY" />;
}
