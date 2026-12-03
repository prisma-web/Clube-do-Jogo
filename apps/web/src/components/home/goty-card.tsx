"use client";

import { GOTY_2026_DEFAULT_EVENT, GOTY_2026_OFFICIAL_CATEGORIES, type GotyNominee } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { NomineeArt } from "@/components/goty/goty-art";
import { GOTY_MAIN_CATEGORY, GOTY_PATH, gotyPhase, gotyTiming, useGotyClient, useGotyEdition } from "@/components/goty/use-goty";
import { buttonClass } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";

type CardData = { answered: number; nominees: Pick<GotyNominee, "id" | "title" | "image_url" | "nominee_kind">[] };

function useGotyCard(editionYear: number | undefined) {
  const { user, isDemo } = useApp();
  const goty = useGotyClient();
  return useStaleQuery<CardData>(
    `home-goty:${editionYear}`,
    async () => {
      if (isDemo) {
        const state = await goty.readFullState({ userId: user!.id, isDemo, editionYear: editionYear! });
        const main = state.categories.find((category) => category.slug === GOTY_MAIN_CATEGORY);
        return { answered: state.bolaoVotes.filter((vote) => vote.user_id === user!.id).length, nominees: main?.nominees ?? [] };
      }
      const supabase = createClient();
      const [votes, nominees] = await Promise.all([
        supabase
          .from("goty_bolao_votes")
          .select("category_id", { count: "exact", head: true })
          .eq("edition_year", editionYear!)
          .eq("user_id", user!.id),
        supabase
          .from("goty_nominees")
          .select("id, title, image_url, nominee_kind, display_order")
          .eq("category_id", `tga${editionYear}:${GOTY_MAIN_CATEGORY}`)
          .order("display_order"),
      ]);
      if (votes.error) throw votes.error;
      if (nominees.error) throw nominees.error;
      return { answered: votes.count ?? 0, nominees: nominees.data as CardData["nominees"] };
    },
    Boolean(user && editionYear),
    { persist: true, staleTime: 120_000 },
  );
}

export function GotyCard() {
  const { user } = useApp();
  const edition = useGotyEdition();
  const event = edition.data ?? GOTY_2026_DEFAULT_EVENT;
  const card = useGotyCard(edition.data?.edition_year);
  const total = GOTY_2026_OFFICIAL_CATEGORIES.length;
  const answered = card.data?.answered;
  const phase = gotyPhase(event);
  const action =
    phase === "results"
      ? "Resultados"
      : phase !== "open" || answered === total
        ? user && answered ? "Ver palpites" : "Ver indicados"
        : answered
          ? "Continuar"
          : "Palpitar";
  return (
    <Link href={GOTY_PATH} className="card block overflow-hidden px-4 py-4 transition-colors hover:bg-fill-4">
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="font-display block text-title3 text-label">{event.title}</span>
          <span className="block truncate text-subhead text-label-2">
            {answered ? `${answered} de ${total} palpites` : gotyTiming(event)}
          </span>
        </span>
        <span className={buttonClass({ size: "sm", variant: phase === "open" && answered !== total ? "filled" : "tinted", className: "shrink-0 px-4" })}>
          {action}
        </span>
      </span>
      {user && (
        <span aria-hidden className="mt-3 grid max-w-xl grid-cols-6 gap-1.5">
          {Array.from({ length: 6 }, (_, index) => {
            const nominee = card.data?.nominees[index];
            return nominee ? (
              <NomineeArt key={nominee.id} title={nominee.title} imageUrl={nominee.image_url} kind={nominee.nominee_kind} compact className="rounded-[6px]" />
            ) : (
              <span key={index} className="aspect-[3/4] rounded-[6px] bg-fill-4" />
            );
          })}
        </span>
      )}
    </Link>
  );
}
