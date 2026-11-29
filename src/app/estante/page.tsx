'use client';

import { useMemo } from 'react';
import { Library } from 'lucide-react';
import { buildClubShelf, monthClosingLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { AppBackButton } from '@/components/app-back-button';
import { ClubShelf, MonthBackCover, MonthClosingSkeleton, MonthStoryTimeline, useMonthClosing } from '@/components/month-closing';
import { useUrlQuery } from '@/hooks/use-url-state';

export default function ClubShelfPage() {
  const { cycles } = useApp();
  const [params, setParams] = useUrlQuery();
  const boxes = useMemo(() => buildClubShelf(cycles), [cycles]);
  const closedMonths = boxes.filter(box => box.closed && box.game).map(box => box.month);
  const requested = params.get('mes');
  const month = requested && closedMonths.includes(requested) ? requested : closedMonths[closedMonths.length - 1] ?? null;
  const { data: closing, isInitialLoading, error, refresh } = useMonthClosing(month);

  return (
    <div className="mx-auto max-w-3xl animate-fade-in pb-24">
      <AppBackButton className="mb-4" />
      <header className="mb-2 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-violet-500/15 text-violet-300"><Library className="size-5" /></span>
        <div>
          <h1 className="text-2xl font-black tracking-[-0.02em]">{monthClosingLabels.shelf}</h1>
          <p className="text-xs text-zinc-500">{closedMonths.length ? `${closedMonths.length} ${closedMonths.length === 1 ? 'mês fechado' : 'meses fechados'}. Toque numa caixa para ver a contracapa.` : monthClosingLabels.shelfEmpty}</p>
        </div>
      </header>
      <ClubShelf boxes={boxes} selectedMonth={month} onSelect={next => setParams({ mes: next })} />
      <div className="mt-6">
        {!month ? null : error ? (
          <div className="rounded-3xl border border-red-500/25 bg-red-500/10 p-6 text-center">
            <p className="text-sm text-red-200">{error.message}</p>
            <button type="button" onClick={() => void refresh()} className="mt-3 inline-flex h-9 items-center rounded-full bg-violet-600 px-4 text-xs font-bold text-[color:var(--primary-on)] transition hover:bg-violet-500">Tentar novamente</button>
          </div>
        ) : isInitialLoading || closing === undefined ? <MonthClosingSkeleton /> : !closing ? (
          <div className="rounded-3xl border border-white/8 bg-white/[0.025] p-6 text-center">
            <p className="text-sm text-zinc-400">Não foi possível abrir o fechamento deste mês.</p>
            <button type="button" onClick={() => void refresh()} className="mt-3 inline-flex h-9 items-center rounded-full bg-violet-600 px-4 text-xs font-bold text-[color:var(--primary-on)] transition hover:bg-violet-500">Tentar novamente</button>
          </div>
        ) : (
          <div key={closing.month} className="animate-tab-in rounded-3xl border border-white/8 bg-white/[0.025] p-3 sm:p-4">
            <MonthBackCover closing={closing} />
            <MonthStoryTimeline closing={closing} />
          </div>
        )}
      </div>
    </div>
  );
}
