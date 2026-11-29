'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, ChevronRight, Clock3, Compass, Gamepad2, MessageCircle, Star, Vote } from 'lucide-react';
import {
  progressStatusLabels,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';
import { formatCount, formatRating, GameRowButton, memberName, type RetrospectiveView } from './retrospective-shared';

type Icon = React.ComponentType<{ className?: string }>;

interface KpiRow {
  month: string;
  title: string;
  coverUrl: string | null;
  value: string;
  caption?: string;
}

interface KpiDefinition {
  id: string;
  icon: Icon;
  tone: string;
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
  const row = (stage: RetrospectiveYearData['stages'][number], value: string): KpiRow => ({ month: stage.month, title: stage.game.title, coverUrl: stage.game.image_url, value });
  return [
    {
      id: 'cycles',
      icon: Compass,
      tone: 'text-violet-300',
      label: 'Ciclos',
      value: formatCount(data.stages.length),
      explanation: 'Cada ciclo é um mês com um jogo escolhido pelo clube. Estes são todos os ciclos do ano, em ordem.',
      rows: data.stages.map(stage => row(stage, stage.status === 'active' ? 'Em andamento' : 'Encerrado')),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'finishes',
      icon: CheckCircle2,
      tone: 'text-emerald-400',
      label: 'Zeradas',
      value: formatCount(data.totalFinishes),
      explanation: 'Quantas vezes alguém do clube terminou o jogo do ciclo. Cada membro que zerou conta uma vez por ciclo.',
      rows: data.stages.map(stage => row(stage, `${stage.finishersCount} de ${stage.memberCount}`)),
      emptyText: 'Ninguém zerou um jogo do clube ainda.',
    },
    {
      id: 'comments',
      icon: MessageCircle,
      tone: 'text-sky-400',
      label: 'Comentários',
      value: formatCount(data.totalComments),
      explanation: 'Comentários publicados na linha do tempo de cada ciclo.',
      rows: data.stages.filter(stage => stage.commentsCount > 0).map(stage => row(stage, plural(stage.commentsCount, 'comentário', 'comentários'))),
      emptyText: 'Ninguém comentou nos ciclos deste ano.',
    },
    {
      id: 'votes',
      icon: Vote,
      tone: 'text-amber-400',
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
  const row = (stage: RetrospectivePersonalSummary['stages'][number], value: string, caption?: string): KpiRow => ({ month: stage.month, title: stage.game.title, coverUrl: stage.game.image_url, value, caption });
  return [
    {
      id: 'finished',
      icon: CheckCircle2,
      tone: 'text-emerald-400',
      label: 'Finalizados',
      value: `${personal.finishedCount}/${personal.totalCycles}`,
      explanation: `Ciclos em que ${who} terminou o jogo, de ${plural(personal.totalCycles, 'ciclo', 'ciclos')} no ano.`,
      rows: personal.stages.map(stage => row(stage, progressStatusLabels[stage.status])),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'started',
      icon: Gamepad2,
      tone: 'text-amber-400',
      label: 'Começados',
      value: formatCount(personal.startedCount),
      explanation: `Ciclos em que ${who} começou o jogo, mas não chegou ao fim.`,
      rows: personal.stages.filter(stage => stage.status === 'started').map(stage => row(stage, progressStatusLabels.started)),
      emptyText: 'Nenhum jogo ficou pela metade.',
    },
    {
      id: 'hours',
      icon: Clock3,
      tone: 'text-sky-400',
      label: 'Horas estimadas',
      value: `${formatCount(personal.estimatedHours)} h`,
      explanation: 'Soma da duração estimada de cada jogo finalizado. Jogos começados e não terminados não contam.',
      rows: personal.stages.filter(stage => stage.status === 'finished').map(stage => row(stage, `${formatCount(stage.game.duration_hours)} h`)),
      emptyText: 'Nenhum jogo finalizado ainda.',
    },
    {
      id: 'rating',
      icon: Star,
      tone: 'text-violet-300',
      label: 'Nota média',
      value: personal.averageRating === null ? '–' : formatRating(personal.averageRating, scale),
      explanation: `Média das notas que ${who} deu aos jogos do ano. Ao lado, a média do clube no mesmo jogo.`,
      rows: personal.stages.flatMap(stage => stage.rating === null ? [] : [row(
        stage,
        formatRating(stage.rating, scale),
        stage.clubAverageRating === null ? undefined : `clube ${formatRating(stage.clubAverageRating, scale)}`,
      )]),
      emptyText: 'Nenhuma nota registrada neste ano.',
    },
  ];
}

function KpiDialog({ kpi, onClose, onSelectStage }: { kpi: KpiDefinition; onClose: () => void; onSelectStage: (month: string) => void }) {
  return (
    <DialogContent title={`${kpi.label} · ${kpi.value}`} description={kpi.explanation}>
      <div className="max-h-[min(64dvh,560px)] overflow-y-auto p-4">
        {kpi.rows.length ? (
          <ul className="space-y-2">
            {kpi.rows.map(row => (
              <li key={row.month}>
                <GameRowButton month={row.month} title={row.title} coverUrl={row.coverUrl} onClick={() => { onClose(); onSelectStage(row.month); }}>
                  <span className="shrink-0 text-right">
                    <strong className="block text-xs font-black tabular-nums text-zinc-100">{row.value}</strong>
                    {row.caption && <span className="block text-[10px] font-bold tabular-nums text-zinc-500">{row.caption}</span>}
                  </span>
                </GameRowButton>
              </li>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-sm text-zinc-500">{kpi.emptyText}</p>}
        {kpi.rows.length > 0 && <p className="mt-3 text-center text-[11px] font-bold text-zinc-600">Toque em um jogo para abrir o ciclo no mapa.</p>}
      </div>
    </DialogContent>
  );
}

export function KpiStrip({ data, personal, view, scale, onSelectStage }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary | null; view: RetrospectiveView; scale: RatingScale; onSelectStage: (month: string) => void }) {
  const reduced = useRetrospectiveReducedMotion();
  const [openId, setOpenId] = useState<string | null>(null);
  const personalView = view === 'personal' && personal;
  const kpis = personalView ? personalKpis(personal, scale) : clubKpis(data);
  const open = kpis.find(kpi => kpi.id === openId) ?? null;
  return (
    <Dialog open={open !== null} onOpenChange={next => { if (!next) setOpenId(null); }}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kpis.map((kpi, index) => {
          const Icon = kpi.icon;
          return (
            <motion.button
              key={`${personalView ? 'personal' : 'club'}-${kpi.id}`}
              type="button"
              onClick={() => setOpenId(kpi.id)}
              aria-label={`${kpi.label}: ${kpi.value}. Ver detalhes`}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={revealTransition(reduced, index)}
              className="group flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/8 bg-white/[0.025] px-3 py-2.5 text-left outline-none transition-colors hover:border-violet-400/30 hover:bg-violet-500/[0.06] focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              <Icon className={cn('size-4 shrink-0', kpi.tone)} />
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-base font-black tabular-nums text-zinc-100">{kpi.value}</strong>
                <span className="block truncate text-[9px] font-black uppercase tracking-wider text-zinc-500">{kpi.label}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-violet-300" />
            </motion.button>
          );
        })}
      </div>
      {open && <KpiDialog kpi={open} onClose={() => setOpenId(null)} onSelectStage={onSelectStage} />}
    </Dialog>
  );
}
