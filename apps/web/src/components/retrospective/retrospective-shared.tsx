import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import {
  computeRetrospectiveClubComparison,
  computeRetrospectiveMemberComparison,
  formatMonth,
  gameCoverUrl,
  parseRetrospectiveCompareParam,
  ratingForScale,
  type Profile,
  type ProgressStatus,
  type RatingScale,
  type RetrospectiveClubComparison,
  type RetrospectiveMemberComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';

export type RetrospectiveView = 'club' | 'personal' | 'card';

export type StageTone = 'finished' | 'started' | 'skipped';

export function formatRating(value: number, scale: RatingScale): string {
  return ratingForScale(value, scale).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatSignedRating(delta: number, scale: RatingScale): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${formatRating(Math.abs(delta), scale)}`;
}

export function formatCount(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function formatDecimal(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function shortMonthLabel(month: string): string {
  return formatMonth(month, { includeYear: false });
}

export const CLUB_COMPARE_PARAM = 'clube';

export type ResolvedComparison =
  | { kind: 'none' }
  | { kind: 'club'; club: RetrospectiveClubComparison }
  | { kind: 'member'; member: RetrospectivePersonalSummary; result: RetrospectiveMemberComparison };

const NO_COMPARISON: ResolvedComparison = { kind: 'none' };

export function resolveComparison(data: RetrospectiveYearData, personal: RetrospectivePersonalSummary | null, param: string | null): ResolvedComparison {
  if (!personal) return NO_COMPARISON;
  const target = parseRetrospectiveCompareParam(param, personal.profile.id);
  if (target.kind === 'club') return { kind: 'club', club: computeRetrospectiveClubComparison(data, personal) };
  const member = target.kind === 'member' ? data.personalByUserId[target.memberId] : undefined;
  if (member) return { kind: 'member', member, result: computeRetrospectiveMemberComparison(personal, member) };
  return NO_COMPARISON;
}

export function comparisonMember(comparison: ResolvedComparison): RetrospectivePersonalSummary | null {
  return comparison.kind === 'member' ? comparison.member : null;
}

export function originLabel(stage: RetrospectiveStage): string {
  return `Início · ${stage.shortMonth.toLowerCase()}/${stage.month.slice(0, 4)}`;
}

export function stageTone(status: ProgressStatus): StageTone {
  if (status === 'finished') return 'finished';
  if (status === 'started') return 'started';
  return 'skipped';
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
          <button key={member.id} type="button" role="radio" aria-checked={selected} onClick={() => onSelect(member.id)} title={memberName(member)} className={cn('inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-xs font-extrabold outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400', selected ? 'border-violet-400/40 bg-violet-500/15 text-violet-100' : 'border-white/8 bg-black/20 text-zinc-400 hover:text-zinc-200')}>
            <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} className="size-8 text-[10px]" />
            <span className="max-w-24 truncate">{memberName(member)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AnimatedBar({ percent, className, index = 0 }: { percent: number; className: string; index?: number }) {
  const reduced = useRetrospectiveReducedMotion();
  const width = `${Math.max(0, Math.min(100, percent))}%`;
  return (
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-800">
      <motion.span className={cn('block h-full rounded-full', className)} initial={reduced ? false : { width: 0 }} animate={{ width }} transition={revealTransition(reduced, index, 0.05)} />
    </span>
  );
}

export function GameRowButton({ month, title, coverUrl, onClick, children }: { month: string; title: string; coverUrl: string | null; onClick: () => void; children?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-white/6 bg-black/20 p-2 text-left outline-none transition hover:border-violet-400/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400">
      <span className="block h-12 w-9 shrink-0 overflow-hidden rounded-md bg-zinc-900"><CoverImage src={gameCoverUrl(coverUrl)} alt="" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[10px] font-black uppercase tracking-wider text-zinc-500">{shortMonthLabel(month)}</span>
        <span className="block truncate text-sm font-extrabold text-zinc-100">{title}</span>
      </span>
      {children}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-violet-300" />
    </button>
  );
}
