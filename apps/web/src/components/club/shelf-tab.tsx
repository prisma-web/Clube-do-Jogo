"use client";

import { useMemo } from "react";
import { Library } from "lucide-react";
import { buildClubShelf, monthClosingLabels } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { BadgeShelf } from "@/components/club-badges";
import { useClub } from "@/components/club-provider";
import {
  ClubShelf,
  MonthBackCover,
  MonthClosingSkeleton,
  MonthStoryTimeline,
  useMonthClosing,
} from "@/components/month-closing";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";

export function ShelfTab() {
  const { user, cycles } = useApp();
  const { club } = useClub();
  const requested = useUrlParams().get("mes");
  const boxes = useMemo(() => buildClubShelf(cycles), [cycles]);
  const closed = boxes.filter((box) => box.closed && box.game).map((box) => box.month);
  const month = requested && closed.includes(requested) ? requested : (closed.at(-1) ?? null);
  const query = useMonthClosing(month);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <h2 className="sr-only">{monthClosingLabels.shelf}</h2>
      {month ? (
        <>
          <ClubShelf boxes={boxes} selectedMonth={month} onSelect={(mes) => replaceUrlParams({ mes })} />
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
        </>
      ) : (
        <EmptyState icon={<Library />} title="A estante está vazia" message={monthClosingLabels.shelfEmpty} />
      )}
      {user && <BadgeShelf userId={user.id} own />}
    </div>
  );
}
