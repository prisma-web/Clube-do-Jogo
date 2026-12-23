"use client";

import { Library } from "lucide-react";
import { monthClosingLabels } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { BadgeShelf } from "@/components/club-badges";
import { useClub } from "@/components/club-provider";
import {
  MonthBackCover,
  MonthClosingSkeleton,
  MonthStoryTimeline,
  useMonthClosing,
} from "@/components/month-closing";
import { CyclesGate } from "@/components/club/cycles-gate";
import { useShelfGames } from "@/components/club/use-shelf-games";
import { GameCollection } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { useUrlParams } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";

export function ShelfTab({ wide = false }: { wide?: boolean }) {
  const { user } = useAppPick("user");
  const { club } = useClub();
  const requested = useUrlParams().get("mes");
  const { closed, games } = useShelfGames();
  const month = closed.find((box) => box.month === requested)?.month ?? closed[0]?.month ?? null;
  const query = useMonthClosing(month);

  return (
    <div className={cn("mx-auto w-full space-y-6", !wide && "max-w-2xl")}>
      <h2 className="sr-only">{monthClosingLabels.shelf}</h2>
      {month ? (
        <>
          <QueryState query={query} skeleton={<MonthClosingSkeleton />} errorTitle="Não foi possível abrir o fechamento">
            {(closing) =>
              closing ? (
                <div className={wide ? "shelf-closing" : "space-y-4"}>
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
        <CyclesGate>
          <EmptyState icon={<Library />} title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />
        </CyclesGate>
      )}
      {user && <BadgeShelf userId={user.id} own />}
    </div>
  );
}
