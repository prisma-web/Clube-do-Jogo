'use client';

import { useMemo } from 'react';
import { CheckCircle2, Flag, Sparkles, Star } from 'lucide-react';
import {
  computeRetrospectiveMapPoints,
  gameCoverUrl,
  progressStatusLabels,
  type RatingScale,
  type RetrospectiveMapPoint,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { CoverImage, formatRating, originLabel, ProgressRing, stageTone, type StageTone } from './retrospective-shared';

interface MapNode {
  stage: RetrospectiveStage;
  ratio: number;
  tone: StageTone;
  rating: number | null;
  compareRating: number | null;
  meta: string;
}

interface RetrospectiveMapProps {
  stages: RetrospectiveStage[];
  scope: RetrospectiveScope;
  personal: RetrospectivePersonalSummary | null;
  compare: RetrospectivePersonalSummary | null;
  selectedMonth: string | null;
  scale: RatingScale;
  onSelect: (month: string) => void;
}

const ROW_HEIGHT = 208;
const DESKTOP_SIZE = 84;
const MOBILE_SIZE = 60;
const CURVE_REACH = 16;

function buildNodes(stages: RetrospectiveStage[], scope: RetrospectiveScope, personal: RetrospectivePersonalSummary | null, compare: RetrospectivePersonalSummary | null, scale: RatingScale): MapNode[] {
  return stages.map(stage => {
    const compareRating = compare?.stages.find(item => item.month === stage.month)?.rating ?? null;
    if (scope === 'personal' && personal) {
      const mine = personal.stages.find(item => item.month === stage.month);
      const status = mine?.status ?? 'not_started';
      const tone = stageTone(status);
      return {
        stage,
        ratio: tone === 'finished' ? 1 : tone === 'started' ? 0.5 : 0,
        tone,
        rating: mine?.rating ?? null,
        compareRating,
        meta: status === 'not_started' ? 'Pulou este ciclo' : progressStatusLabels[status],
      };
    }
    const percent = Math.round(stage.completionRatio * 100);
    return {
      stage,
      ratio: stage.completionRatio,
      tone: stage.finishersCount > 0 ? 'finished' : 'skipped',
      rating: stage.averageRating,
      compareRating: null,
      meta: stage.averageRating === null ? `${percent}% zeraram` : `${percent}% zeraram · ${formatRating(stage.averageRating, scale)}`,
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

function MedallionVisual({ node, size, selected, scope, compare, scale }: { node: MapNode; size: number; selected: boolean; scope: RetrospectiveScope; compare: RetrospectivePersonalSummary | null; scale: RatingScale }) {
  const { stage } = node;
  const inset = Math.round(size * 0.09);
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      {stage.status === 'active' && <span aria-hidden="true" className="absolute -inset-1.5 rounded-full border-2 border-violet-400/50 motion-safe:animate-pulse" />}
      <span className={cn('absolute inset-0 rounded-full transition', selected && 'ring-2 ring-violet-300 ring-offset-2 ring-offset-zinc-950')} />
      <ProgressRing ratio={node.ratio} tone={node.tone} size={size} strokeWidth={size > 70 ? 5 : 4} />
      <span className={cn('absolute overflow-hidden rounded-full bg-zinc-900', node.tone === 'skipped' && scope === 'personal' && 'opacity-45 grayscale')} style={{ inset }}>
        <CoverImage src={gameCoverUrl(stage.game.image_url)} alt="" />
      </span>
      {stage.reward && (
        <span title={stage.reward.name} className="absolute -right-0.5 -top-0.5 grid size-6 place-items-center rounded-full border-2 border-zinc-950 bg-amber-400 text-black shadow-lg">
          <Sparkles className="size-3.5" />
        </span>
      )}
      {scope === 'personal' && node.rating !== null && (
        <span className="absolute -bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-full border border-violet-400/30 bg-zinc-950 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-violet-200 shadow">
          <Star className="size-2.5 fill-current" />{formatRating(node.rating, scale)}
        </span>
      )}
      {scope === 'personal' && compare && (
        <span title={`${compare.profile.name || 'Membro'}: ${node.compareRating === null ? 'sem nota' : formatRating(node.compareRating, scale)}`} className="absolute -left-2 bottom-0 inline-flex items-center gap-0.5 rounded-full border border-sky-400/40 bg-zinc-950 p-0.5 pr-1.5 shadow">
          <Avatar src={compare.profile.avatar_url} crop={compare.profile.avatar_crop} name={compare.profile.name} className="size-5 border-0 text-[8px]" />
          <span className="text-[9px] font-black tabular-nums text-sky-200">{node.compareRating === null ? '–' : formatRating(node.compareRating, scale)}</span>
        </span>
      )}
    </span>
  );
}

function OriginPill({ stage }: { stage: RetrospectiveStage }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-violet-200">
      <Flag className="size-3" />{originLabel(stage)}
    </span>
  );
}

function DesktopMap({ nodes, points, scope, compare, selectedMonth, scale, onSelect }: { nodes: MapNode[]; points: RetrospectiveMapPoint[]; scope: RetrospectiveScope; compare: RetrospectivePersonalSummary | null; selectedMonth: string | null; scale: RatingScale; onSelect: (month: string) => void }) {
  const rows = new Set(points.map(point => point.y)).size;
  const first = points[0];
  return (
    <div className="relative hidden sm:block" style={{ height: rows * ROW_HEIGHT }}>
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible text-zinc-700">
        <path d={trailPath(points)} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 9" vectorEffect="non-scaling-stroke" />
      </svg>
      {first && (
        <div className="absolute flex -translate-x-1/2 flex-col items-center" style={{ left: `${first.x}%`, top: `calc(${first.y}% - ${DESKTOP_SIZE / 2 + 50}px)` }}>
          <OriginPill stage={nodes[0].stage} />
          <span aria-hidden="true" className="h-5 border-l-2 border-dotted border-zinc-700" />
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
            className="group absolute flex w-32 -translate-x-1/2 flex-col items-center rounded-2xl text-center outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            style={{ left: `${point.x}%`, top: `calc(${point.y}% - ${DESKTOP_SIZE / 2}px)` }}
          >
            <span className="transition duration-200 group-hover:scale-105"><MedallionVisual node={node} size={DESKTOP_SIZE} selected={selected} scope={scope} compare={compare} scale={scale} /></span>
            <span className="mt-3 text-[10px] font-black uppercase tracking-wider text-zinc-500">{node.stage.shortMonth}{node.stage.status === 'active' && <span className="text-violet-300"> · agora</span>}</span>
            <span className={cn('mt-0.5 w-full truncate text-xs font-extrabold', selected ? 'text-violet-200' : 'text-zinc-200')}>{node.stage.game.title}</span>
            <span className="mt-0.5 w-full truncate text-[10px] font-bold text-zinc-500">{node.meta}</span>
          </button>
        );
      })}
    </div>
  );
}

function MobileTrail({ nodes, scope, compare, selectedMonth, scale, onSelect }: { nodes: MapNode[]; scope: RetrospectiveScope; compare: RetrospectivePersonalSummary | null; selectedMonth: string | null; scale: RatingScale; onSelect: (month: string) => void }) {
  return (
    <div className="sm:hidden">
      <div className="flex flex-col items-start pl-1">
        <OriginPill stage={nodes[0].stage} />
        <span aria-hidden="true" className="ml-[29px] h-4 border-l-2 border-dotted border-zinc-700" />
      </div>
      <ol className="space-y-3">
        {nodes.map((node, index) => {
          const selected = node.stage.month === selectedMonth;
          return (
            <li key={node.stage.month} className="relative">
              {index < nodes.length - 1 && <span aria-hidden="true" className="absolute bottom-[-12px] left-[33px] top-[64px] border-l-2 border-dotted border-zinc-700" />}
              <button
                type="button"
                onClick={() => onSelect(node.stage.month)}
                aria-pressed={selected}
                className={cn('flex min-h-[72px] w-full min-w-0 items-center gap-3.5 rounded-2xl border p-1.5 pr-3 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-violet-400', selected ? 'border-violet-400/30 bg-violet-500/10' : 'border-transparent hover:bg-white/[0.03]')}
              >
                <span className="p-0.5"><MedallionVisual node={node} size={MOBILE_SIZE} selected={selected} scope={scope} compare={compare} scale={scale} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-zinc-500">{node.stage.label}{node.stage.status === 'active' && <span className="text-violet-300"> · agora</span>}</span>
                  <span className="mt-0.5 block truncate text-sm font-extrabold text-zinc-100">{node.stage.game.title}</span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-bold text-zinc-500">
                    {node.tone === 'finished' && <CheckCircle2 className="size-3 shrink-0 text-emerald-400" />}
                    <span className="truncate">{node.meta}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function RetrospectiveMap({ stages, scope, personal, compare, selectedMonth, scale, onSelect }: RetrospectiveMapProps) {
  const nodes = useMemo(() => buildNodes(stages, scope, personal, compare, scale), [compare, personal, scale, scope, stages]);
  const points = useMemo(() => computeRetrospectiveMapPoints(stages.length), [stages.length]);
  if (!nodes.length) return null;
  return (
    <div className="relative">
      <DesktopMap nodes={nodes} points={points} scope={scope} compare={compare} selectedMonth={selectedMonth} scale={scale} onSelect={onSelect} />
      <MobileTrail nodes={nodes} scope={scope} compare={compare} selectedMonth={selectedMonth} scale={scale} onSelect={onSelect} />
    </div>
  );
}
