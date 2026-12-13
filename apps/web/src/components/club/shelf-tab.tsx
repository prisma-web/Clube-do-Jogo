"use client";

import { useMemo } from "react";
import { Library } from "lucide-react";
import { buildClubShelf, monthClosingLabels } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { BadgeShelf } from "@/components/club-badges";
import { useClub } from "@/components/club-provider";
import {
  MonthBackCover,
  MonthClosingSkeleton,
  MonthStoryTimeline,
  useMonthClosing,
} from "@/components/month-closing";
import { GameCollection, type GameEntry } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { useUrlParams } from "@/hooks/use-url-state";

export function ShelfTab() {
  const { user, cycles } = useAppPick("user", "cycles");
  const { club } = useClub();
  const requested = useUrlParams().get("mes");
  const closed = useMemo(() => buildClubShelf(cycles).filter((box) => box.closed && box.game).reverse(), [cycles]);
  const month = closed.find((box) => box.month === requested)?.month ?? closed[0]?.month ?? null;
  const games = useMemo(
    () =>
      closed.map<GameEntry>((box) => ({
        game: { ...box.game!, image_url: box.game!.image_url ?? null },
        listKey: box.month,
        href: `/c/${club!.slug}?aba=estante&mes=${box.month}`,
        coverOpensGame: true,
        hideYear: true,
        meta: <span className="truncate">{box.label}</span>,
      })),
    [closed, club],
  );
  const query = useMonthClosing(month);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <h2 className="sr-only">{monthClosingLabels.shelf}</h2>
      {month ? (
        <>
          <QueryState query={query} skeleton={<MonthClosingSkeleton />} errorTitle="Não foi possível abrir o fechamento">
            {(closing) =>
              closing ? (
                <div className="space-y-4">
                  <MonthBackCover closing={closing} />
                  <div className="card flow-root px-4 pb-2 sm:px-5">
                    <MonthStoryTimeline closing={closing} />
                  </div>
                </div>
              ) : (
                <EmptyState
                  compact
                  title="Este mês não tem fechamento"
                  action={<ButtonLink href={`/c/${club!.slug}/ciclos/${month}`}>Ver o ciclo</ButtonLink>}
                />
              )
            }
          </QueryState>
          <section>
            <SectionHeader title="Jogos do clube" action={<GameDisplayMenu />} />
            <GameCollection entries={games} showStatus={false} className="mt-2" />
          </section>
        </>
      ) : (
        <EmptyState icon={<Library />} title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />
      )}
      {user && <BadgeShelf userId={user.id} own />}
    </div>
  );
}
