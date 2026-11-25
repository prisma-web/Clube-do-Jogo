"use client";

import { Clock, Crown } from "lucide-react";
import { GOTY_2026_OFFICIAL_CATEGORIES, type GotyNominee } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { ButtonLink } from "@/components/ui/button";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import { GOTY_MAIN_CATEGORY, gotyPhase, gotyTiming, useGotyClient, useGotyEdition } from "./use-goty";

type CardData = { answered: number; nominees: Pick<GotyNominee, "id" | "title" | "image_url" | "nominee_kind">[] };

/**
 * The club's GOTY on the club page, only for a club that has an edition (GOTY 2026: the legacy club): the
 * Jogo do Ano nominees as a line-up of covers, how many guesses the member gave, the deadline and the way in.
 * On the phone it is the first card after the cycle while the Bolão is open (the event has a date), and sits
 * after the vote otherwise; on the desktop it heads the side column.
 */
export function GotyClubCard({ base }: { base: string }) {
  const { user, isDemo } = useApp();
  const edition = useGotyEdition();
  const goty = useGotyClient();
  const event = edition.data;
  const data = useStaleQuery<CardData>(
    `goty-card:${event?.edition_year}`,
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
          .select("id, title, image_url, nominee_kind, display_order")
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
  const href = `${base}/goty`;
  const lineup = data.data?.nominees.slice(0, 6) ?? [];
  return (
    <section
      aria-label={event.title}
      className={cn(
        "card flex min-w-0 flex-col overflow-hidden min-[900px]:order-none",
        phase === "open" ? "order-first" : "order-3",
      )}
    >
      <Link href={href} className="block px-4 pb-3 pt-4 transition-colors hover:bg-fill-4">
        <span className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-footnote font-medium uppercase tracking-wide text-label-2">
            <Crown aria-hidden className="rating-star size-4" strokeWidth={1.8} />
            {event.title}
          </span>
          <span className="text-footnote text-label-3">The Game Awards</span>
        </span>
        {/* The line-up keeps its height while the nominees load. */}
        <span aria-hidden className="mt-3 grid grid-cols-6 gap-1.5">
          {lineup.length
            ? lineup.map((nominee) => (
                <NomineeArt key={nominee.id} title={nominee.title} imageUrl={nominee.image_url} kind={nominee.nominee_kind} compact className="rounded-[6px]" />
              ))
            : Array.from({ length: 6 }).map((_, index) => <span key={index} className="aspect-[3/4] rounded-[6px] bg-fill-4" />)}
        </span>
        <span className="sr-only">Abrir o GOTY</span>
      </Link>
      <div className="flex items-center gap-4 px-4 pb-4">
        <div className="min-w-0 flex-1">
          <p className="tabular text-headline text-label">
            {answered === undefined ? "Bolão e Seu GOTY" : `${answered} de ${total} palpites`}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-subhead text-label-2">
            <Clock aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{gotyTiming(event)}</span>
          </p>
        </div>
        {phase === "open" && answered !== undefined && answered < total ? (
          <ButtonLink href={href} size="sm" className="shrink-0 px-5">
            {answered === 0 ? "Palpitar" : "Continuar"}
          </ButtonLink>
        ) : (
          <ButtonLink href={href} size="sm" variant="tinted" className="shrink-0 px-4">
            {phase === "results" ? "Resultados" : "Abrir"}
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
