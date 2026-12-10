"use client";

import { queryKeys } from "@clube-do-jogo/data";
import {
  GOTY_2026_OFFICIAL_CATEGORIES,
  GOTY_MAIN_CATEGORY,
  GOTY_PATH,
  gotyGamePageId,
  gotyPhase,
  gotyTiming,
  type GotyNominee,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ButtonLink } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import { useGotyClient, useGotyEdition } from "./use-goty";

type CardData = { answered: number; nominees: Pick<GotyNominee, "id" | "title" | "image_url" | "nominee_kind" | "game_id">[] };

export function GotyClubCard() {
  const { user, isDemo } = useApp();
  const edition = useGotyEdition();
  const goty = useGotyClient();
  const event = edition.data;
  const data = useStaleQuery<CardData>(
    queryKeys.gotyCard(event?.edition_year),
    async () => {
      const year = event!.edition_year;
      if (isDemo) {
        const state = await goty.readFullState({ userId: user!.id, isDemo: true, editionYear: year });
        const main = state.categories.find((category) => category.slug === GOTY_MAIN_CATEGORY);
        return { answered: state.bolaoVotes.filter((vote) => vote.user_id === user!.id).length, nominees: main?.nominees ?? [] };
      }
      const supabase = createClient();
      const [votes, nominees] = await Promise.all([
        supabase
          .from("goty_bolao_votes")
          .select("category_id", { count: "exact", head: true })
          .eq("edition_year", year)
          .eq("user_id", user!.id),
        supabase
          .from("goty_nominees")
          .select("id, title, image_url, nominee_kind, game_id, display_order")
          .eq("category_id", `tga${year}:${GOTY_MAIN_CATEGORY}`)
          .order("display_order"),
      ]);
      if (votes.error) throw votes.error;
      return { answered: votes.count ?? 0, nominees: (nominees.data as CardData["nominees"] | null) ?? [] };
    },
    Boolean(event && user),
  );
  if (!event) return null;
  const phase = gotyPhase(event);
  const total = GOTY_2026_OFFICIAL_CATEGORIES.length;
  const answered = data.data?.answered;
  const lineup = data.data?.nominees.slice(0, 6) ?? [];
  return (
    <section
      aria-label={event.title}
      className={cn("card flex min-w-0 flex-col overflow-hidden", phase !== "open" && "order-last")}
    >
      <div className="relative px-4 pb-3 pt-4 transition-colors hover:bg-fill-4">
        <Link href={GOTY_PATH} className="flex items-center justify-between gap-3 after:absolute after:inset-0">
          <span className="text-headline text-label">{event.title}</span>
          <span className="text-footnote text-label-2">The Game Awards</span>
          <span className="sr-only">Abrir o GOTY</span>
        </Link>
        <span className="mt-3 grid grid-cols-6 gap-1.5">
          {lineup.length
            ? lineup.map((nominee) => {
                const gameId = gotyGamePageId(nominee.game_id);
                return (
                  <NomineeArt
                    key={nominee.id}
                    title={nominee.title}
                    imageUrl={nominee.image_url}
                    kind={nominee.nominee_kind}
                    gameId={gameId}
                    compact
                    className={cn("rounded-[6px]", gameId ? "relative z-[1]" : "pointer-events-none")}
                  />
                );
              })
            : Array.from({ length: 6 }).map((_, index) => <span key={index} aria-hidden className="aspect-[3/4] rounded-[6px] bg-fill-4" />)}
        </span>
      </div>
      <div className="flex items-center gap-4 px-4 pb-4">
        <div className="min-w-0 flex-1">
          <p className="tabular text-body font-medium text-label">
            {answered === undefined ? "Bolão e Seu GOTY" : `${answered} de ${total} palpites`}
          </p>
          <p className="mt-0.5 truncate text-subhead text-label-2">{gotyTiming(event)}</p>
        </div>
        {phase === "open" && answered !== undefined && answered < total ? (
          <ButtonLink href={GOTY_PATH} size="sm" className="shrink-0 px-5">
            {answered === 0 ? "Palpitar" : "Continuar"}
          </ButtonLink>
        ) : (
          <ButtonLink href={GOTY_PATH} size="sm" variant="tinted" className="shrink-0 px-4">
            {phase === "results" ? "Resultados" : "Abrir"}
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
