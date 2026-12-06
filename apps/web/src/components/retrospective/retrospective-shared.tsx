import { motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import {
  computeRetrospectiveClubComparison,
  computeRetrospectiveMemberComparison,
  formatMonth,
  gameCoverUrl,
  parseRetrospectiveCompareParam,
  formatAverageRating,
  type Profile,
  type ProgressStatus,
  type RatingScale,
  type RetrospectiveClubComparison,
  type RetrospectiveMemberComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { GameInfoLink } from '@/components/game/game-info-link';
import { Avatar } from '@/components/ui/avatar';
import { CoverLink } from '@/components/ui/poster';
import { cn } from '@/lib/utils';
import { revealTransition, useRetrospectiveReducedMotion } from './retrospective-motion';

export type RetrospectiveView = 'club' | 'personal' | 'card';

export type StageTone = 'finished' | 'started' | 'skipped';

export function formatSignedRating(delta: number, scale: RatingScale): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${formatAverageRating(Math.abs(delta), scale)}`;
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

export function CoverImage({ src, alt, gameId, hiddenLink, className }: { src: string; alt: string; gameId?: string; hiddenLink?: boolean; className?: string }) {
  const image = <img src={src} alt={gameId ? '' : alt} loading="lazy" decoding="async" draggable={false} className={cn('size-full object-cover', className)} />;
  if (!gameId) return image;
  return (
    <CoverLink gameId={gameId} title={alt} hidden={hiddenLink} className="block size-full">
      {image}
    </CoverLink>
  );
}

const toneRingClass: Record<StageTone, string> = {
  finished: 'text-sys-green',
  started: 'text-sys-orange',
  skipped: 'text-label-3',
};

export function ProgressRing({ ratio, tone, size, strokeWidth = 4 }: { ratio: number; tone: StageTone; size: number; strokeWidth?: number }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pointer-events-none absolute inset-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={strokeWidth} className="stroke-[var(--fill-2)]" />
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

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 text-headline text-label">{children}</h3>;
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
          <button key={member.id} type="button" role="radio" aria-checked={selected} onClick={() => onSelect(member.id)} title={memberName(member)} className={cn('inline-flex min-h-11 items-center gap-2 rounded-button py-1 pl-1.5 pr-3.5 text-subhead transition-colors', selected ? 'bg-accent-soft font-semibold text-accent-text' : 'bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label')}>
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
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-fill-2">
      <motion.span className={cn('block h-full rounded-full', className)} initial={reduced ? false : { width: 0 }} animate={{ width }} transition={revealTransition(reduced, index, 0.05)} />
    </span>
  );
}

export function GameRowButton({ month, gameId, title, coverUrl, onClick, children }: { month: string; gameId: string; title: string; coverUrl: string | null; onClick: () => void; children?: React.ReactNode }) {
  return (
    <div className="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-center gap-1">
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-fill-4">
        <span className="block h-12 w-9 shrink-0 overflow-hidden rounded-md bg-fill-3"><CoverImage src={gameCoverUrl(coverUrl)} alt="" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-footnote text-label-2">{shortMonthLabel(month)}</span>
          <span className="block truncate text-body text-label">{title}</span>
        </span>
        {children}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-label-4" />
      </button>
      <GameInfoLink gameId={gameId} title={title} size="sm" />
    </div>
  );
}
