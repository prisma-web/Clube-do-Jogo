'use client';

import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import {
  formatAverageRating,
  formatRating,
  progressStatusLabels,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Sheet } from '@/components/ui/sheet';
import { useUrlDialog } from '@/hooks/use-url-state';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';
import { formatCount, GameRowButton, memberName, type RetrospectiveView } from './retrospective-shared';

interface KpiRow {
  month: string;
  gameId: string;
  title: string;
  coverUrl: string | null;
  value: string;
  caption?: string;
}

interface KpiDefinition {
  id: string;
  label: string;
  value: string;
  explanation: string;
  rows: KpiRow[];
  emptyText: string;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${formatCount(count)} ${count === 1 ? singular : pluralForm}`;
}

function clubKpis(data: RetrospectiveYearData): KpiDefinition[] {
  const row = (stage: RetrospectiveYearData['stages'][number], value: string): KpiRow => ({ month: stage.month, gameId: stage.game.id, title: stage.game.title, coverUrl: stage.game.image_url, value });
  return [
    {
      id: 'cycles',
      label: 'Ciclos',
      value: formatCount(data.stages.length),
      explanation: 'Cada ciclo é um mês com um jogo escolhido pelo clube. Estes são todos os ciclos do ano, em ordem.',
      rows: data.stages.map(stage => row(stage, stage.status === 'active' ? 'Em andamento' : 'Encerrado')),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'finishes',
      label: 'Zeradas',
      value: formatCount(data.totalFinishes),
      explanation: 'Quantas vezes alguém do clube terminou o jogo do ciclo. Cada membro que zerou conta uma vez por ciclo.',
      rows: data.stages.map(stage => row(stage, `${stage.finishersCount} de ${stage.memberCount}`)),
      emptyText: 'Ninguém zerou um jogo do clube ainda.',
    },
    {
      id: 'comments',
      label: 'Comentários',
      value: formatCount(data.totalComments),
      explanation: 'Comentários publicados na linha do tempo de cada ciclo.',
      rows: data.stages.filter(stage => stage.commentsCount > 0).map(stage => row(stage, plural(stage.commentsCount, 'comentário', 'comentários'))),
      emptyText: 'Ninguém comentou nos ciclos deste ano.',
    },
    {
      id: 'votes',
      label: 'Votos',
      value: formatCount(data.totalVotes),
      explanation: 'Votos registrados nas votações do ano, somando todos os jogos candidatos. Abaixo, quantos votos o jogo escolhido de cada ciclo recebeu.',
      rows: data.stages.map(stage => row(stage, plural(stage.voteTotal, 'voto', 'votos'))),
      emptyText: 'Nenhuma votação registrada.',
    },
  ];
}

function personalKpis(personal: RetrospectivePersonalSummary, scale: RatingScale): KpiDefinition[] {
  const who = personal.isSelf ? 'você' : memberName(personal.profile);
  const row = (stage: RetrospectivePersonalSummary['stages'][number], value: string, caption?: string): KpiRow => ({ month: stage.month, gameId: stage.game.id, title: stage.game.title, coverUrl: stage.game.image_url, value, caption });
  return [
    {
      id: 'finished',
      label: 'Finalizados',
      value: `${personal.finishedCount}/${personal.totalCycles}`,
      explanation: `Ciclos em que ${who} terminou o jogo, de ${plural(personal.totalCycles, 'ciclo', 'ciclos')} no ano.`,
      rows: personal.stages.map(stage => row(stage, progressStatusLabels[stage.status])),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'started',
      label: 'Começados',
      value: formatCount(personal.startedCount),
      explanation: `Ciclos em que ${who} começou o jogo, mas não chegou ao fim.`,
      rows: personal.stages.filter(stage => stage.status === 'started').map(stage => row(stage, progressStatusLabels.started)),
      emptyText: 'Nenhum jogo ficou pela metade.',
    },
    {
      id: 'hours',
      label: 'Horas estimadas',
      value: `${formatCount(personal.estimatedHours)} h`,
      explanation: 'Soma da duração estimada de cada jogo finalizado. Jogos começados e não terminados não contam.',
      rows: personal.stages.filter(stage => stage.status === 'finished').map(stage => row(stage, `${formatCount(stage.game.duration_hours ?? 0)} h`)),
      emptyText: 'Nenhum jogo finalizado ainda.',
    },
    {
      id: 'rating',
      label: 'Nota média',
      value: personal.averageRating === null ? '–' : formatAverageRating(personal.averageRating, scale),
      explanation: `Média das notas que ${who} deu aos jogos do ano. Ao lado, a média do clube no mesmo jogo.`,
      rows: personal.stages.flatMap(stage => stage.rating === null ? [] : [row(
        stage,
        formatRating(stage.rating, scale),
        stage.clubAverageRating === null ? undefined : `clube ${formatAverageRating(stage.clubAverageRating, scale)}`,
      )]),
      emptyText: 'Nenhuma nota registrada neste ano.',
    },
  ];
}

function KpiDialog({ kpi, onClose, onPick }: { kpi: KpiDefinition; onClose: () => void; onPick: (month: string) => void }) {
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
  const kpis = personalView ? personalKpis(personal, scale) : clubKpis(data);
  const open = kpis.find(kpi => kpi.id === openId) ?? null;
  return (
    <>
      <div className="card grid grid-cols-2 overflow-hidden sm:grid-cols-4">
        {kpis.map((kpi, index) => (
          <motion.button
            key={`${personalView ? 'personal' : 'club'}-${kpi.id}`}
            type="button"
            onClick={() => dialog.show({ item: kpi.id })}
            aria-label={`${kpi.label}: ${kpi.value}. Ver detalhes`}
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
