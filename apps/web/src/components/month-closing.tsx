'use client';

import Link from '@/components/app-link';
import { useMemo } from 'react';
import { ArrowRight, ChevronRight, Gamepad2, Library, Lock, MessageCircle } from 'lucide-react';
import {
  buildClubShelf,
  formatClosingScore,
  gameCoverUrl,
  monthClosingHighlightText,
  monthClosingLabels,
  monthClosingNextText,
  monthClosingResult,
  monthClosingStillPlayingText,
  monthClosingSubtitle,
  monthStoryMilestoneText,
  type ClubShelfBox,
  type MonthClosing,
  type MonthStoryMilestone,
} from '@clube-do-jogo/domain';
import { useApp } from '@/components/app-provider';
import { useClub } from '@/components/club-provider';
import { Avatar } from '@/components/ui/avatar';
import { ButtonLink } from '@/components/ui/button';
import { DelayedSkeleton, Skeleton } from '@/components/ui/skeleton';
import { useStaleQuery } from '@/hooks/use-stale-query';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { cn } from '@/lib/utils';

export function useMonthClosing(month: string | null) {
  const { dataClient, user, isDemo, clubRevision } = useApp();
  const { clubId } = useClub();
  return useStaleQuery<MonthClosing | null>(
    `month-closing:${isDemo}:${user?.id ?? ''}:${month}:${clubRevision}`,
    () => dataClient.readMonthClosing({ userId: user?.id ?? '', isDemo, month: month! }),
    Boolean(month && (isDemo || (user && clubId))),
  );
}

function useShelfHref(month?: string) {
  const { club } = useClub();
  const base = club ? `/c/${club.slug}/estante` : '/estante';
  return month ? `${base}?mes=${month}` : base;
}

function Cover({ closing, className }: { closing: Pick<MonthClosing, 'game'>; className?: string }) {
  return <img src={gameCoverUrl(closing.game.image_url)} alt={`Capa de ${closing.game.title}`} className={cn('aspect-[3/4] shrink-0 rounded-lg object-cover shadow-lg', className)} />;
}

export function MonthClosingPost({ month }: { month: string }) {
  const query = useMonthClosing(month);
  const closing = query.data;
  const [scale] = useRatingScale();
  const href = useShelfHref(month);
  if (query.isInitialLoading) return <DelayedSkeleton loading fallback={<Skeleton className="h-56 w-full rounded-3xl" />} />;
  if (!closing) return null;
  return (
    <section aria-label={`Fechamento de ${closing.label}`} className="month-closing-post">
      <div className="mb-3 flex items-center gap-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-label-3 before:h-px before:flex-1 before:bg-separator after:h-px after:flex-1 after:bg-separator">{closing.monthName} fechou</div>
      <article className="rounded-2xl border border-accent/35 bg-accent-soft p-4">
        <header className="mb-3 flex items-center gap-3">
          <Cover closing={closing} className="w-9" />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-label"><span className="theme-logo grid size-5 place-items-center rounded-md bg-accent-solid text-accent-fg"><Gamepad2 className="size-3" /></span>{monthClosingLabels.author}</p>
            <p className="mt-0.5 truncate text-xs text-label-2">{closing.game.title} terminou em {closing.monthName.toLowerCase()}</p>
          </div>
        </header>
        <p className="text-sm leading-relaxed text-label">{monthClosingResult(closing, scale)}{closing.highlight ? ` ${monthClosingHighlightText(closing.highlight)}` : ''}</p>
        {(closing.finishers.length > 0 || closing.stillPlaying.length > 0) && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Notas de quem terminou">
            {closing.finishers.map(finisher => (
              <li key={finisher.profile.id} className="inline-flex items-center gap-1.5 rounded-full border border-separator bg-fill-4 py-0.5 pl-0.5 pr-2 text-[11px] font-bold text-label-2">
                <Avatar src={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} className="size-5 text-[8px]" />
                {finisher.rating === null ? monthClosingLabels.noRatings : formatClosingScore(finisher.rating, scale)}
              </li>
            ))}
            {closing.stillPlaying.length > 0 && <li className="inline-flex items-center rounded-full border border-separator bg-fill-4 px-2 py-0.5 text-[11px] text-label-2">{monthClosingStillPlayingText(closing.stillPlaying)}</li>}
          </ul>
        )}
        {closing.next && <p className="mt-3 text-sm text-label-2">{monthClosingNextText(closing.next)}</p>}
        <ButtonLink href={href} size="sm" className="mt-3">
          {monthClosingLabels.openShelf}<ArrowRight aria-hidden />
        </ButtonLink>
      </article>
    </section>
  );
}

export function ClubShelf({ boxes, selectedMonth, onSelect }: { boxes: ClubShelfBox[]; selectedMonth: string | null; onSelect: (month: string) => void }) {
  return (
    <div className="overflow-x-auto pb-1">
      <ul className="flex min-w-max items-end gap-3 px-2 pt-4" aria-label={monthClosingLabels.shelf}>
        {boxes.map(box => {
          const selected = box.month === selectedMonth;
          return (
            <li key={box.month} className="flex flex-col items-center gap-1.5">
              {box.closed && box.game ? (
                <button type="button" onClick={() => onSelect(box.month)} aria-pressed={selected} aria-label={`${box.label}: ${box.game.title}`} className={cn('club-shelf-box block w-16 overflow-hidden rounded-lg transition duration-200 sm:w-20', selected ? '-translate-y-2 ring-2 ring-accent' : 'opacity-80 hover:-translate-y-1 hover:opacity-100')}>
                  <img src={gameCoverUrl(box.game.image_url)} alt="" className="aspect-[3/4] w-full object-cover" />
                </button>
              ) : (
                <span className="grid aspect-[3/4] w-16 place-items-center rounded-lg border border-dashed border-separator text-[10px] font-bold text-label-3 sm:w-20" aria-label={`${box.label}: em andamento`}>{box.game ? <Lock className="size-3.5" /> : null}</span>
              )}
              <span className={cn('text-[10px] font-extrabold uppercase tracking-wider', selected ? 'text-accent-text' : 'text-label-3')}>{box.shortLabel}</span>
            </li>
          );
        })}
      </ul>
      <div className="club-shelf-plank mx-1 h-2 rounded-full bg-fill-3 shadow-[0_6px_14px_rgba(0,0,0,.35)]" aria-hidden="true" />
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <div className="min-w-0"><b className="block text-xl font-black leading-tight text-label sm:text-2xl">{value}</b><span className="block text-[11px] leading-tight text-label-2">{label}</span></div>;
}

export function MonthBackCover({ closing }: { closing: MonthClosing }) {
  const { club } = useClub();
  const [scale] = useRatingScale();
  return (
    <article aria-label={`Contracapa de ${closing.label}`} className="month-back-cover rounded-3xl border border-separator bg-fill-4 p-4 sm:p-5">
      <div className="grid grid-cols-[6.5rem_1fr] gap-4 sm:grid-cols-[8.5rem_1fr]">
        <Cover closing={closing} className="w-full rounded-xl" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-label-2">{monthClosingSubtitle(closing)}</p>
          <h2 className="mt-1 text-xl font-black tracking-[-0.02em] text-label sm:text-2xl">{closing.game.title}</h2>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Stat value={closing.averageRating === null ? '–' : formatClosingScore(closing.averageRating, scale)} label={monthClosingLabels.clubRating} />
            <Stat value={`${closing.finishers.length}/${closing.memberCount}`} label={monthClosingLabels.finished} />
            <Stat value={closing.game.duration_hours ? `${closing.game.duration_hours} h` : '–'} label={monthClosingLabels.duration} />
          </div>
          {closing.finishers.length > 0 && (
            <div className="mt-3 flex -space-x-2" aria-label="Quem terminou">
              {closing.finishers.map(finisher => <Avatar key={finisher.profile.id} src={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} className="participant-avatar size-7 border-2 text-[9px]" />)}
            </div>
          )}
        </div>
      </div>
      {closing.highlight && (
        <figure className="mt-4 border-l-2 border-accent/50 pl-3">
          <blockquote className="text-sm italic leading-relaxed text-label">“{closing.highlight.body}”</blockquote>
          <figcaption className="mt-1 text-[11px] text-label-2">{closing.highlight.profile?.name ?? 'Membro'}, {monthClosingLabels.highlight} · {closing.highlight.count} {closing.highlight.emoji}</figcaption>
        </figure>
      )}
      {club && <ButtonLink href={`/c/${club.slug}/ciclos/${closing.month}`} variant="gray" size="sm" className="mt-4"><MessageCircle aria-hidden />Ver a discussão de {closing.monthName.toLowerCase()}</ButtonLink>}
    </article>
  );
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 140;
const CHART_PAD = 14;
const MARK_ROOM = 22;

export function MonthStoryTimeline({ closing }: { closing: MonthClosing }) {
  const [scale] = useRatingScale();
  const { story } = closing;
  const last = Math.max(1, story.days.length - 1);
  const x = (index: number) => CHART_PAD + (index * (CHART_WIDTH - CHART_PAD * 2)) / last;
  const base = CHART_HEIGHT - CHART_PAD;
  const room = base - MARK_ROOM;
  const playingY = (value: number) => base - (value / Math.max(1, story.peakPlaying)) * room;
  const barHeight = (value: number) => (value / Math.max(1, story.peakComments)) * room * 0.7;
  const barWidth = Math.max(3, Math.min(12, (CHART_WIDTH - CHART_PAD * 2) / story.days.length - 3));
  const groupedMilestones = useMemo(() => {
    const groups = new Map<number, MonthStoryMilestone[]>();
    for (const milestone of story.milestones) {
      const current = groups.get(milestone.dayIndex);
      if (current) current.push(milestone);
      else groups.set(milestone.dayIndex, [milestone]);
    }
    return [...groups.entries()];
  }, [story.milestones]);
  return (
    <section aria-label={`${monthClosingLabels.story}: ${closing.monthName}`} className="month-story mt-5">
      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-label-3">Como foi {closing.monthName.toLowerCase()}</h3>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-label-2">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-sys-green" />{monthClosingLabels.playingLegend}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-accent/50" />{monthClosingLabels.commentsLegend}</span>
      </p>
      <div className="relative mt-2 h-36 w-full">
        <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label={`De ${story.firstDayLabel} a ${story.lastDayLabel}: até ${story.peakPlaying} jogando ao mesmo tempo e até ${story.peakComments} comentários num dia.`}>
          <g className="text-accent" fill="currentColor" fillOpacity={0.45}>
            {story.days.map((day, index) => day.comments > 0 && <rect key={day.day} x={x(index) - barWidth / 2} y={base - barHeight(day.comments)} width={barWidth} height={barHeight(day.comments)} rx={2} />)}
          </g>
          <g className="text-label-3" stroke="currentColor" strokeOpacity={0.5} strokeDasharray="3 3">
            {groupedMilestones.map(([dayIndex]) => <line key={dayIndex} x1={x(dayIndex)} x2={x(dayIndex)} y1={MARK_ROOM - 4} y2={base} />)}
          </g>
          <polyline className="text-sys-green" points={story.days.map((day, index) => `${x(index)},${playingY(day.playing)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0">
          {groupedMilestones.map(([dayIndex, items]) => (
            <span
              key={dayIndex}
              style={{ left: `${(x(dayIndex) / CHART_WIDTH) * 100}%` }}
              className="month-story-marker absolute top-0 inline-flex -translate-x-1/2 items-center gap-0.5 text-[13px] leading-none"
            >
              {items.map(item => item.emoji).join('')}
            </span>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-[10px] font-semibold text-label-3"><span>{story.firstDayLabel}</span><span>{story.lastDayLabel}</span></div>
      <ol className="mt-3">
        {story.milestones.map(milestone => (
          <li key={milestone.kind} className="flex items-start gap-3 border-t border-separator py-2.5 text-sm text-label-2">
            <span className="w-12 shrink-0 pt-0.5 text-[11px] font-semibold text-label-3">{milestone.dayLabel}</span>
            {milestone.profile ? <Avatar src={milestone.profile.avatar_url} crop={milestone.profile.avatar_crop} name={milestone.profile.name} className="size-6 text-[8px]" /> : <span className="grid size-6 shrink-0 place-items-center text-sm" aria-hidden="true">{milestone.emoji}</span>}
            <span className="min-w-0 flex-1">{milestone.profile ? `${milestone.emoji} ` : ''}{monthStoryMilestoneText(milestone, closing, scale)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ClubShelfEntry({ className }: { className?: string }) {
  const { cycles } = useApp();
  const href = useShelfHref();
  const closed = useMemo(() => buildClubShelf(cycles).filter(box => box.closed && box.game), [cycles]);
  if (!closed.length) return null;
  return (
    <Link href={href} className={cn('club-shelf-entry card flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-fill-4', className)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text"><Library className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-extrabold text-label">{monthClosingLabels.shelf}</span>
        <span className="block truncate text-[11px] text-label-3">{closed.length} {closed.length === 1 ? 'mês fechado' : 'meses fechados'} · {closed[closed.length - 1].game!.title} foi o último</span>
      </span>
      <span className="flex -space-x-3" aria-hidden="true">{closed.slice(-3).map(box => <img key={box.month} src={gameCoverUrl(box.game!.image_url)} alt="" className="aspect-[3/4] w-7 rounded-md border border-separator object-cover shadow" />)}</span>
      <ChevronRight className="size-4 shrink-0 text-label-3" />
    </Link>
  );
}

export function MonthClosingSkeleton() {
  return <div className="space-y-4"><Skeleton className="h-56 w-full rounded-3xl" /><Skeleton className="h-44 w-full rounded-3xl" /></div>;
}
