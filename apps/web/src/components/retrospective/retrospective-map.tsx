'use client';

import { useMemo } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Gift } from 'lucide-react';
import {
  formatAverageRating,
  formatRating,
  computeRetrospectiveMapPoints,
  gameCoverUrl,
  progressStatusLabels,
  type RatingScale,
  type RetrospectiveMapPoint,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
} from '@clube-do-jogo/domain';
import { cn } from '@/lib/utils';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';
import { comparisonMember, CoverImage, memberName, originLabel, ProgressRing, stageTone, type ResolvedComparison, type StageTone } from './retrospective-shared';

interface MapNode {
  stage: RetrospectiveStage;
  ratio: number;
  tone: StageTone;
  meta: string;
  against: string | null;
}

interface RetrospectiveMapProps {
  stages: RetrospectiveStage[];
  scope: RetrospectiveScope;
  personal: RetrospectivePersonalSummary | null;
  comparison: ResolvedComparison;
  selectedMonth: string | null;
  scale: RatingScale;
  onSelect: (month: string) => void;
}

const ROW_HEIGHT = 208;
const DESKTOP_SIZE = 84;
const MOBILE_SIZE = 60;
const CURVE_REACH = 16;

function buildNodes(stages: RetrospectiveStage[], scope: RetrospectiveScope, personal: RetrospectivePersonalSummary | null, comparison: ResolvedComparison, scale: RatingScale): MapNode[] {
  const compare = comparisonMember(comparison);
  return stages.map(stage => {
    const ratingText = (value: number | null | undefined) => (value == null ? 'sem nota' : formatRating(value, scale));
    if (scope === 'personal' && personal) {
      const mine = personal.stages.find(item => item.month === stage.month);
      const status = mine?.status ?? 'not_started';
      const tone = stageTone(status);
      return {
        stage,
        ratio: tone === 'finished' ? 1 : tone === 'started' ? 0.5 : 0,
        tone,
        meta: status === 'not_started' ? 'Pulou este ciclo' : [progressStatusLabels[status], ...(mine?.rating == null ? [] : [formatRating(mine.rating, scale)])].join(' · '),
        against: compare
          ? `${memberName(compare.profile)}: ${ratingText(compare.stages.find(item => item.month === stage.month)?.rating)}`
          : comparison.kind === 'club' ? `Clube: ${ratingText(stage.averageRating)}` : null,
      };
    }
    const percent = Math.round(stage.completionRatio * 100);
    return {
      stage,
      ratio: stage.completionRatio,
      tone: stage.finishersCount > 0 ? 'finished' : 'skipped',
      against: stage.averageRating === null ? null : `Média ${formatAverageRating(stage.averageRating, scale)}`,
      meta: `${percent}% zeraram`,
    };
  });
}

function trailPath(points: RetrospectiveMapPoint[]): string {
  if (!points.length) return '';
  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index];
    if (previous.y === point.y) return `${path} L ${point.x} ${point.y}`;
    const edge = previous.x >= 50 ? Math.max(previous.x, point.x) + CURVE_REACH : Math.min(previous.x, point.x) - CURVE_REACH;
    return `${path} C ${edge} ${previous.y}, ${edge} ${point.y}, ${point.x} ${point.y}`;
  }, `M ${points[0].x} ${points[0].y}`);
}

function MedallionVisual({ node, size, selected, scope }: { node: MapNode; size: number; selected: boolean; scope: RetrospectiveScope }) {
  const { stage } = node;
  const inset = Math.round(size * 0.09);
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <span className={cn('absolute inset-0 rounded-full transition', selected && 'shadow-[0_0_0_3px_var(--accent)]')} />
      <ProgressRing ratio={node.ratio} tone={node.tone} size={size} strokeWidth={size > 70 ? 5 : 4} />
      <span className={cn('absolute overflow-hidden rounded-full bg-fill-3', node.tone === 'skipped' && scope === 'personal' && 'opacity-45 grayscale')} style={{ inset }}>
        <CoverImage src={gameCoverUrl(stage.game.image_url)} alt="" />
      </span>
      {stage.reward && (
        <span title={stage.reward.name} className="absolute -right-0.5 -top-0.5 grid size-6 place-items-center rounded-full bg-raised text-label shadow-[0_0_0_1px_var(--separator)]">
          <Gift className="size-3.5" />
        </span>
      )}
    </span>
  );
}

function OriginLabel({ stage }: { stage: RetrospectiveStage }) {
  return <span className="whitespace-nowrap text-footnote text-label-2">{originLabel(stage)}</span>;
}

function DesktopMap({ nodes, points, scope, selectedMonth, reduced, onSelect }: { nodes: MapNode[]; points: RetrospectiveMapPoint[]; scope: RetrospectiveScope; selectedMonth: string | null; reduced: boolean; onSelect: (month: string) => void }) {
  const rows = new Set(points.map(point => point.y)).size;
  const first = points[0];
  return (
    <div className="relative hidden sm:block" style={{ height: rows * ROW_HEIGHT }}>
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible text-label-4">
        <path d={trailPath(points)} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 9" vectorEffect="non-scaling-stroke" />
      </svg>
      {first && (
        <div className="absolute flex -translate-x-1/2 flex-col items-center" style={{ left: `${first.x}%`, top: `calc(${first.y}% - ${DESKTOP_SIZE / 2 + 50}px)` }}>
          <OriginLabel stage={nodes[0].stage} />
          <span aria-hidden="true" className="h-5 border-l-2 border-dotted border-label-4" />
        </div>
      )}
      {nodes.map((node, index) => {
        const point = points[index];
        if (!point) return null;
        const selected = node.stage.month === selectedMonth;
        return (
          <button
            key={node.stage.month}
            type="button"
            onClick={() => onSelect(node.stage.month)}
            aria-pressed={selected}
            aria-label={`${node.stage.label}: ${node.stage.game.title}`}
            className="group absolute flex w-32 -translate-x-1/2 flex-col items-center rounded-control text-center"
            style={{ left: `${point.x}%`, top: `calc(${point.y}% - ${DESKTOP_SIZE / 2}px)` }}
          >
            <motion.span className="flex w-full flex-col items-center" initial={reduced ? false : { opacity: 0, scale: 0.7, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={revealTransition(reduced, index, 0.05)}>
              <span><MedallionVisual node={node} size={DESKTOP_SIZE} selected={selected} scope={scope} /></span>
              <span className="mt-3 text-footnote text-label-2">{node.stage.shortMonth}{node.stage.status === 'active' && <span className="text-accent-text"> · agora</span>}</span>
              <span className={cn('mt-0.5 w-full truncate text-subhead font-semibold', selected ? 'text-accent-text' : 'text-label')}>{node.stage.game.title}</span>
              <span className="mt-0.5 w-full truncate text-footnote text-label-2">{node.meta}</span>
              {node.against && <span className="w-full truncate text-footnote text-label-3">{node.against}</span>}
            </motion.span>
          </button>
        );
      })}
    </div>
  );
}

function MobileTrail({ nodes, scope, selectedMonth, reduced, onSelect }: { nodes: MapNode[]; scope: RetrospectiveScope; selectedMonth: string | null; reduced: boolean; onSelect: (month: string) => void }) {
  return (
    <div className="sm:hidden">
      <div className="flex flex-col items-start pl-1">
        <OriginLabel stage={nodes[0].stage} />
        <span aria-hidden="true" className="ml-[29px] h-4 border-l-2 border-dotted border-label-4" />
      </div>
      <ol className="space-y-3">
        {nodes.map((node, index) => {
          const selected = node.stage.month === selectedMonth;
          return (
            <motion.li key={node.stage.month} className="relative" initial={reduced ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={revealTransition(reduced, index)}>
              {index < nodes.length - 1 && <span aria-hidden="true" className="absolute bottom-[-12px] left-[33px] top-[64px] border-l-2 border-dotted border-label-4" />}
              <button
                type="button"
                onClick={() => onSelect(node.stage.month)}
                aria-pressed={selected}
                className={cn('flex min-h-[72px] w-full min-w-0 items-center gap-3.5 rounded-control p-1.5 pr-3 text-left transition-colors', selected ? 'bg-accent-soft' : 'hover:bg-fill-4')}
              >
                <span className="p-0.5"><MedallionVisual node={node} size={MOBILE_SIZE} selected={selected} scope={scope} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-footnote text-label-2">{node.stage.label}{node.stage.status === 'active' && <span className="text-accent-text"> · agora</span>}</span>
                  <span className="mt-0.5 block truncate text-body font-semibold text-label">{node.stage.game.title}</span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1 text-footnote text-label-2">
                    {node.tone === 'finished' && <CheckCircle2 className="size-3 shrink-0 tone-positive tone-text" />}
                    <span className="truncate">{node.meta}</span>
                  </span>
                  {node.against && <span className="block truncate text-footnote text-label-3">{node.against}</span>}
                </span>
              </button>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}

export function RetrospectiveMap({ stages, scope, personal, comparison, selectedMonth, scale, onSelect }: RetrospectiveMapProps) {
  const reduced = useRetrospectiveReducedMotion();
  const nodes = useMemo(() => buildNodes(stages, scope, personal, comparison, scale), [comparison, personal, scale, scope, stages]);
  const points = useMemo(() => computeRetrospectiveMapPoints(stages.length), [stages.length]);
  if (!nodes.length) return null;
  return (
    <div className="relative">
      <DesktopMap nodes={nodes} points={points} scope={scope} selectedMonth={selectedMonth} reduced={reduced} onSelect={onSelect} />
      <MobileTrail nodes={nodes} scope={scope} selectedMonth={selectedMonth} reduced={reduced} onSelect={onSelect} />
    </div>
  );
}
