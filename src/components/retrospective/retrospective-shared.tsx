import {
  ratingForScale,
  type Profile,
  type ProgressStatus,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

export type RetrospectiveView = 'club' | 'personal' | 'card';

export type StageTone = 'finished' | 'started' | 'skipped';

export interface PairAffinity {
  affinityPercent: number;
  commonGames: number;
}

const MIN_COMMON_RATED_GAMES = 2;

export function formatRating(value: number, scale: RatingScale): string {
  return ratingForScale(value, scale).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatCount(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function originLabel(stage: RetrospectiveStage): string {
  return `Início · ${stage.shortMonth.toLowerCase()}/${stage.month.slice(0, 4)}`;
}

export function stageTone(status: ProgressStatus): StageTone {
  if (status === 'finished') return 'finished';
  if (status === 'started') return 'started';
  return 'skipped';
}

export function pairAffinity(left: RetrospectivePersonalSummary, right: RetrospectivePersonalSummary): PairAffinity | null {
  const theirs = new Map(right.stages.map(stage => [stage.month, stage.rating]));
  const deltas = left.stages.flatMap(stage => {
    const other = theirs.get(stage.month) ?? null;
    return stage.rating === null || other === null ? [] : [Math.abs(stage.rating - other)];
  });
  if (deltas.length < MIN_COMMON_RATED_GAMES) return null;
  const meanDelta = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
  return {
    affinityPercent: Math.max(0, Math.min(100, Math.round(100 - meanDelta * 10))),
    commonGames: deltas.length,
  };
}

export function CoverImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <img src={src} alt={alt} loading="lazy" decoding="async" draggable={false} className={cn('size-full object-cover', className)} />;
}

const toneRingClass: Record<StageTone, string> = {
  finished: 'text-emerald-400',
  started: 'text-amber-400',
  skipped: 'text-zinc-600',
};

export function ProgressRing({ ratio, tone, size, strokeWidth = 4 }: { ratio: number; tone: StageTone; size: number; strokeWidth?: number }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pointer-events-none absolute inset-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={strokeWidth} className="stroke-zinc-800" />
      {clamped > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference * clamped} ${circumference}`}
          className={cn('transition-[stroke-dasharray] duration-500', toneRingClass[tone])}
        />
      )}
    </svg>
  );
}

export function SectionTitle({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return <h3 className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500"><Icon className="size-3.5 text-violet-300" />{children}</h3>;
}

export function memberName(profile: Profile): string {
  return profile.name || 'Membro';
}

export function MemberPicker({ members, selectedId, onSelect, label }: { members: Profile[]; selectedId: string | null; onSelect: (id: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {members.map(member => {
        const selected = member.id === selectedId;
        return (
          <button key={member.id} type="button" role="radio" aria-checked={selected} onClick={() => onSelect(member.id)} title={memberName(member)} className={cn('inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-extrabold outline-none transition focus-visible:ring-2 focus-visible:ring-violet-400', selected ? 'border-violet-400/40 bg-violet-500/15 text-violet-100' : 'border-white/8 bg-black/20 text-zinc-400 hover:text-zinc-200')}>
            <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} className="size-8 text-[10px]" />
            <span className="max-w-24 truncate">{memberName(member)}</span>
          </button>
        );
      })}
    </div>
  );
}
