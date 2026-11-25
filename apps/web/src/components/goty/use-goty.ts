"use client";

import { useMemo } from "react";
import { GotyDataClient } from "@clube-do-jogo/data";
import {
  GOTY_2026_DEFAULT_EVENT,
  isBolaoVotingOpen,
  type GotyCategory,
  type GotyCategorySection,
  type GotyEventConfig,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { dayDistance, formatClock } from "@/lib/when";

/** GOTY 2026 belongs to the legacy club (supabase/migrations/20261130080000, docs/goty.md). */
export const GOTY_LEGACY_CLUB_ID = "00000000-0000-4000-8000-000000000001";

/** The official category that the hero, the club card and the ranking single out. */
export const GOTY_MAIN_CATEGORY = "game-of-the-year";

export function useGotyClient() {
  const { isDemo } = useApp();
  return useMemo(() => new GotyDataClient(isDemo ? null : createClient()), [isDemo]);
}

/** The club's GOTY edition (null: the club has none). Members only, under RLS. */
export function useGotyEdition() {
  const { user, isDemo } = useApp();
  const { clubId } = useClub();
  const goty = useGotyClient();
  return useStaleQuery<GotyEventConfig | null>(
    "goty-edition",
    async () => {
      if (isDemo) return clubId === GOTY_LEGACY_CLUB_ID ? { ...GOTY_2026_DEFAULT_EVENT, club_id: clubId } : null;
      return goty.readClubEdition(clubId!);
    },
    Boolean(user && clubId),
    { persist: true, staleTime: 120_000 },
  );
}

const dateTime = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const longDate = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long" });

/** "10 de dez., 20:59" */
export function formatGotyDeadline(value: string) {
  return dateTime.format(new Date(value));
}

/** "10 de dezembro" */
export function formatGotyDay(value: string) {
  return longDate.format(new Date(value));
}

/** "10 de dezembro, 21:00": the ceremony. */
export function formatGotyCeremony(value: string) {
  return `${formatGotyDay(value)}, ${formatClock(value)}`;
}

export type GotyPhase = "upcoming" | "open" | "closed" | "results";

/** Where the Bolão is: not open yet, taking guesses, closed (waiting for the winners) or with results. */
export function gotyPhase(event: GotyEventConfig, now = new Date()): GotyPhase {
  if (event.status === "results_published") return "results";
  if (isBolaoVotingOpen(event, now)) return "open";
  if (event.status === "open" && event.voting_opens_at && new Date(event.voting_opens_at) > now) return "upcoming";
  return "closed";
}

/**
 * The Bolão's state in a few words, the way the cycle says "Faltam 6 dias": "Palpites fecham em 16 dias",
 * "Palpites fecham hoje, 20:59", "Palpites encerrados", "Resultados publicados".
 */
export function gotyTiming(event: GotyEventConfig, now = new Date()) {
  const phase = gotyPhase(event, now);
  if (phase === "results") return "Resultados publicados";
  if (phase === "upcoming") return `Palpites abrem em ${formatGotyDeadline(event.voting_opens_at!)}`;
  if (phase === "closed") return "Palpites encerrados";
  if (!event.voting_closes_at) return "Palpites abertos";
  const days = dayDistance(new Date(event.voting_closes_at), now);
  if (days > 1) return `Palpites fecham em ${days} dias`;
  if (days === 1) return `Palpites fecham amanhã, ${formatClock(event.voting_closes_at)}`;
  return `Palpites fecham hoje, ${formatClock(event.voting_closes_at)}`;
}

export const GOTY_SECTIONS: ReadonlyArray<{ id: GotyCategorySection; label: string }> = [
  { id: "main", label: "Principais" },
  { id: "craft", label: "Arte e técnica" },
  { id: "genre", label: "Gêneros" },
  { id: "community_esports", label: "Comunidade e esports" },
];

export function sectionLabel(section: GotyCategorySection) {
  return GOTY_SECTIONS.find((item) => item.id === section)?.label ?? "";
}

/** The categories in the order the overview shows them (by section, then the official order). */
export function orderedCategories(categories: readonly GotyCategory[]) {
  return GOTY_SECTIONS.flatMap(({ id }) =>
    categories.filter((category) => category.section === id).sort((a, b) => a.display_order - b.display_order),
  );
}

const titleKey = (title: string) => title.trim().toLocaleLowerCase("pt-BR");

/**
 * Covers the edition already knows, by game id and by title: a Seu GOTY pick saved without a cover (from the
 * curated list) shows the nominee's catalog cover when it is the same game.
 */
export function coverIndex(categories: readonly GotyCategory[]) {
  const byKey = new Map<string, string>();
  for (const category of categories)
    for (const nominee of category.nominees) {
      if (!nominee.image_url || nominee.nominee_kind !== "game") continue;
      if (nominee.game_id) byKey.set(`id:${nominee.game_id}`, nominee.image_url);
      byKey.set(`title:${titleKey(nominee.title)}`, nominee.image_url);
    }
  return (game: { image_url?: string | null; game_image_url?: string | null; game_id?: string | null; title?: string; game_title?: string }) =>
    game.image_url ||
    game.game_image_url ||
    (game.game_id ? byKey.get(`id:${game.game_id}`) : undefined) ||
    byKey.get(`title:${titleKey(game.title ?? game.game_title ?? "")}`) ||
    null;
}
