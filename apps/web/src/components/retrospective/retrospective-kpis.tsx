'use client';

import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import {
  buildRetrospectiveKpis,
  retrospectiveCopy,
  type RatingScale,
  type RetrospectiveKpiDefinition,
  type RetrospectivePersonalSummary,
  type RetrospectiveView,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Sheet } from '@/components/ui/sheet';
import { useUrlDialog } from '@/hooks/use-url-state';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';
import { GameRowButton } from './retrospective-shared';

function KpiDialog({ kpi, onClose, onPick }: { kpi: RetrospectiveKpiDefinition; onClose: () => void; onPick: (month: string) => void }) {
  return (
    <Sheet open onOpenChange={next => { if (!next) onClose(); }} title={`${kpi.label} · ${kpi.value}`} description={kpi.explanation}>
      <div className="max-h-[min(64dvh,560px)] overflow-y-auto px-6 py-4">
        {kpi.rows.length ? (
          <ul className="space-y-0.5">
            {kpi.rows.map(row => (
              <li key={row.month}>
                <GameRowButton month={row.month} gameId={row.gameId} title={row.title} coverUrl={row.coverUrl} onClick={() => onPick(row.month)}>
                  <span className="shrink-0 text-right">
                    <strong className="tabular block text-subhead font-semibold text-label">{row.value}</strong>
                    {row.caption && <span className="tabular block text-footnote text-label-2">{row.caption}</span>}
                  </span>
                </GameRowButton>
              </li>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-subhead text-label-2">{kpi.emptyText}</p>}
      </div>
    </Sheet>
  );
}

export function KpiStrip({ data, personal, view, scale, onSelectStage }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary | null; view: RetrospectiveView; scale: RatingScale; onSelectStage: (month: string) => void }) {
  const reduced = useRetrospectiveReducedMotion();
  const dialog = useUrlDialog('retro-kpi');
  const openId = dialog.open ? dialog.getParam('item') : null;
  const personalView = view === 'personal' && personal;
  const kpis = buildRetrospectiveKpis(data, personal, view, scale);
  const open = kpis.find(kpi => kpi.id === openId) ?? null;
  return (
    <>
      <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
        {kpis.map((kpi, index) => (
          <motion.button
            key={`${personalView ? 'personal' : 'club'}-${kpi.id}`}
            type="button"
            onClick={() => dialog.show({ item: kpi.id })}
            aria-label={retrospectiveCopy.kpiDetails(kpi.label, kpi.value)}
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={revealTransition(reduced, index)}
            className="min-w-0 px-4 py-3.5 text-left transition-colors hover:bg-fill-4"
          >
            <strong className="tabular block truncate text-title2 text-label">{kpi.value}</strong>
            <span className="flex items-center gap-0.5 text-footnote text-label-2"><span className="truncate">{kpi.label}</span><ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-label-3" /></span>
          </motion.button>
        ))}
      </div>
      {open && <KpiDialog kpi={open} onClose={dialog.close} onPick={month => dialog.closeThen(() => onSelectStage(month))} />}
    </>
  );
}
