'use client';

import { useMemo } from 'react';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { useClub } from '@/components/club-provider';
import { ClubShelf, MonthBackCover, MonthClosingSkeleton, MonthStoryTimeline, useMonthClosing } from '@/components/month-closing';
import { EmptyState } from '@/components/ui/empty-state';
import { Page, PageHeader } from '@/components/ui/page';
import { QueryState } from '@/components/ui/query-state';
import { useUrlQuery } from '@/hooks/use-url-state';

export default function ClubShelfPage() {
  const { cycles } = useApp();
  const { club } = useClub();
  const [params, setParams] = useUrlQuery();
  const boxes = useMemo(() => buildClubShelf(cycles), [cycles]);
  const closedMonths = boxes.filter(box => box.closed && box.game).map(box => box.month);
  const requested = params.get('mes');
  const month = requested && closedMonths.includes(requested) ? requested : closedMonths[closedMonths.length - 1] ?? null;
  const query = useMonthClosing(month);
  const subtitle = closedMonths.length
    ? `${closedMonths.length} ${closedMonths.length === 1 ? 'mês fechado' : 'meses fechados'}. Toque numa caixa para ver a contracapa.`
    : monthClosingLabels.shelfEmpty;

  return (
    <Page className="pb-24">
      <PageHeader title={monthClosingLabels.shelf} subtitle={subtitle} back={club ? `/c/${club.slug}` : '/'} backLabel={club?.name} />
      <ClubShelf boxes={boxes} selectedMonth={month} onSelect={next => setParams({ mes: next })} />
      {month && (
        <QueryState query={query} skeleton={<MonthClosingSkeleton />} errorTitle="Não foi possível abrir o fechamento">
          {closing => closing ? (
            <div key={closing.month} className="card animate-tab-in p-3 sm:p-4">
              <MonthBackCover closing={closing} />
              <MonthStoryTimeline closing={closing} />
            </div>
          ) : (
            <EmptyState title="Não foi possível abrir o fechamento deste mês." />
          )}
        </QueryState>
      )}
    </Page>
  );
}
