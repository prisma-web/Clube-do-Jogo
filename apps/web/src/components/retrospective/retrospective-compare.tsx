'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronRight, Heart, ListOrdered, Map as MapIcon, Swords, Users, X } from 'lucide-react';
import {
  progressStatusLabels,
  RETROSPECTIVE_AFFINITY_EXPLANATION,
  ratingCriterionLabels,
  retrospectiveAffinityRoleLabels,
  retrospectiveRatingCriteria,
  type ProgressStatus,
  type RatingScale,
  type RetrospectiveAffinity,
  type RetrospectiveClubComparison,
  type RetrospectiveMemberComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';
import {
  AnimatedBar,
  CLUB_COMPARE_PARAM,
  formatCount,
  formatDecimal,
  formatRating,
  formatSignedRating,
  GameRowButton,
  memberName,
  MemberPicker,
  SectionTitle,
  type ResolvedComparison,
} from './retrospective-shared';

const STILL_CLOSE_PERCENT = 85;

type AffinityDialogState = { kind: 'detail'; affinity: RetrospectiveAffinity } | { kind: 'all' } | null;

interface CompareSectionProps {
  data: RetrospectiveYearData;
  personal: RetrospectivePersonalSummary;
  comparison: ResolvedComparison;
  scale: RatingScale;
  onSelectCompare: (param: string | null) => void;
  onSelectStage: (month: string) => void;
}

function selfLabel(personal: RetrospectivePersonalSummary): string {
  return personal.isSelf ? 'Você' : memberName(personal.profile);
}

function statusTone(status: ProgressStatus): string {
  if (status === 'finished') return 'text-emerald-300';
  if (status === 'started') return 'text-amber-300';
  return 'text-zinc-500';
}

function ratingOrDash(value: number | null, scale: RatingScale): string {
  return value === null ? '–' : formatRating(value, scale);
}

function AffinityNumbers({ affinity, scale }: { affinity: RetrospectiveAffinity; scale: RatingScale }) {
  return (
    <>
      <span className="block whitespace-normal text-sm font-bold text-zinc-300"><strong className="text-xl font-black tabular-nums text-sky-200">{affinity.affinityPercent}%</strong> de afinidade de notas</span>
      <span className="block whitespace-normal text-[11px] font-bold text-zinc-500">{affinity.commonGames} jogos avaliados em comum · diferença média de {formatRating(affinity.meanDelta, scale)}</span>
    </>
  );
}

function AffinityCard({ role, affinity, scale, onOpen }: { role: 'closest' | 'furthest'; affinity: RetrospectiveAffinity; scale: RatingScale; onOpen: () => void }) {
  const Icon = role === 'closest' ? Heart : Swords;
  return (
    <button type="button" onClick={onOpen} className="group flex min-w-0 items-start gap-3 rounded-2xl border border-white/6 bg-black/20 p-3 text-left outline-none transition hover:border-sky-400/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400">
      <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-zinc-500"><Icon className="size-3" />{retrospectiveAffinityRoleLabels[role]}</span>
        <span className="block truncate text-sm font-extrabold text-zinc-100">{memberName(affinity.profile)}</span>
        <AffinityNumbers affinity={affinity} scale={scale} />
        {role === 'furthest' && affinity.affinityPercent >= STILL_CLOSE_PERCENT && <span className="mt-1 block whitespace-normal text-[11px] font-bold text-emerald-300/90">Mesmo sendo o mais diferente do grupo, vocês ainda concordaram bastante.</span>}
        <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-300">Ver jogos em comum<ChevronRight className="size-3 transition group-hover:translate-x-0.5" /></span>
      </span>
    </button>
  );
}

function AffinityDetail({ personal, affinity, scale, onCompare, onSelectStage }: { personal: RetrospectivePersonalSummary; affinity: RetrospectiveAffinity; scale: RatingScale; onCompare: () => void; onSelectStage: (month: string) => void }) {
  const left = selfLabel(personal);
  const right = memberName(affinity.profile);
  return (
    <div className="max-h-[min(64dvh,560px)] overflow-y-auto p-4">
      <div className="rounded-2xl border border-sky-400/25 bg-sky-400/10 p-3.5">
        <AffinityNumbers affinity={affinity} scale={scale} />
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">{RETROSPECTIVE_AFFINITY_EXPLANATION}</p>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_3rem_3rem_3.25rem] items-end gap-2 px-2 text-[9px] font-black uppercase tracking-wider text-zinc-500">
        <span>Jogo</span>
        <span className="truncate text-right text-sky-300" title={left}>{left}</span>
        <span className="truncate text-right text-violet-300" title={right}>{right}</span>
        <span className="text-right">Diferença</span>
      </div>
      <ul className="mt-1.5 space-y-2">
        {affinity.sharedGames.map(game => (
          <li key={`${game.month}-${game.gameId}`}>
            <GameRowButton month={game.month} title={game.gameTitle} coverUrl={game.coverUrl} onClick={() => onSelectStage(game.month)}>
              <span className="grid shrink-0 grid-cols-[3rem_3rem_3.25rem] gap-2 text-right text-xs font-black tabular-nums">
                <span className="text-sky-200">{formatRating(game.leftRating, scale)}</span>
                <span className="text-violet-200">{formatRating(game.rightRating, scale)}</span>
                <span className={cn(game.absDelta === 0 ? 'text-emerald-300' : 'text-zinc-300')}>{game.absDelta === 0 ? 'igual' : formatSignedRating(game.delta, scale)}</span>
              </span>
            </GameRowButton>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onCompare} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-extrabold text-white transition hover:bg-violet-500"><MapIcon className="size-4" />Comparar jornada no mapa</button>
    </div>
  );
}

function AllAffinities({ affinities, scale, onOpen }: { affinities: RetrospectiveAffinity[]; scale: RatingScale; onOpen: (affinity: RetrospectiveAffinity) => void }) {
  return (
    <div className="max-h-[min(64dvh,560px)] overflow-y-auto p-4">
      <p className="mb-3 text-xs leading-relaxed text-zinc-400">{RETROSPECTIVE_AFFINITY_EXPLANATION}</p>
      <ol className="space-y-2">
        {affinities.map((affinity, index) => (
          <li key={affinity.profile.id}>
            <button type="button" onClick={() => onOpen(affinity)} className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-white/6 bg-black/20 p-2.5 text-left outline-none transition hover:border-sky-400/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400">
              <span className="w-5 shrink-0 text-center text-xs font-black tabular-nums text-zinc-600">{index + 1}</span>
              <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} className="size-9 text-[10px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-zinc-100">{memberName(affinity.profile)}</span>
                <span className="block truncate text-[11px] font-bold text-zinc-500">{affinity.commonGames} jogos em comum · diferença média de {formatRating(affinity.meanDelta, scale)}</span>
              </span>
              <strong className="shrink-0 text-base font-black tabular-nums text-sky-200">{affinity.affinityPercent}%</strong>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ComparisonTable({ leftLabel, rightLabel, rows }: { leftLabel: string; rightLabel: string; rows: Array<{ label: string; left: string; right: string; note?: string }> }) {
  return (
    <table className="w-full table-fixed text-xs">
      <thead>
        <tr className="text-[9px] font-black uppercase tracking-wider">
          <th className="w-[38%] pb-2 text-left font-black text-zinc-500" scope="col"><span className="sr-only">Métrica</span></th>
          <th className="truncate pb-2 text-right text-sky-300" scope="col">{leftLabel}</th>
          <th className="truncate pb-2 text-right text-violet-300" scope="col">{rightLabel}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white/6">
        {rows.map(row => (
          <tr key={row.label}>
            <th scope="row" className="py-2 text-left font-bold text-zinc-400">{row.label}{row.note && <span className="mt-0.5 block text-[10px] font-black text-zinc-600">{row.note}</span>}</th>
            <td className="py-2 text-right font-black tabular-nums text-zinc-100">{row.left}</td>
            <td className="py-2 text-right font-black tabular-nums text-zinc-300">{row.right}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GameByGame({ count, children }: { count: number; children: React.ReactNode }) {
  const reduced = useRetrospectiveReducedMotion();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="mt-3">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)} className="inline-flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-white/8 bg-black/20 px-3 text-xs font-extrabold text-zinc-300 transition hover:text-white">
        <span className="inline-flex items-center gap-2"><ListOrdered className="size-4 text-violet-300" />Jogo a jogo ({count})</span>
        <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduced ? undefined : { height: 0, opacity: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.26, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-0.5">{children}</ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ClubComparisonBlock({ personal, club, scale, onSelectStage }: { personal: RetrospectivePersonalSummary; club: RetrospectiveClubComparison; scale: RatingScale; onSelectStage: (month: string) => void }) {
  const left = selfLabel(personal);
  const criteria = retrospectiveRatingCriteria.filter(criterion => personal.criteriaAverages[criterion] !== undefined || club.clubCriteriaAverages[criterion] !== undefined);
  return (
    <div className="mt-3 rounded-2xl border border-violet-400/25 bg-violet-500/[0.07] p-3.5">
      <strong className="block text-sm font-black text-zinc-100">{left} vs Média do clube</strong>
      <p className="mb-3 mt-0.5 text-[11px] font-bold text-zinc-500">A média do clube divide o total do ano pelos {club.memberCount} membros.</p>
      <ComparisonTable
        leftLabel={left}
        rightLabel="Clube"
        rows={[
          { label: 'Jogos finalizados', left: formatCount(personal.finishedCount), right: formatDecimal(club.clubAvgFinished), note: `${club.finishesRank}º de ${club.memberCount}` },
          { label: 'Horas estimadas', left: `${formatCount(personal.estimatedHours)} h`, right: `${formatDecimal(club.clubAvgHours)} h` },
          {
            label: 'Nota média',
            left: ratingOrDash(personal.averageRating, scale),
            right: ratingOrDash(club.clubAverageRating, scale),
            note: club.ratingDelta === null ? undefined : club.ratingDelta === 0 ? 'igual ao clube' : `${formatSignedRating(club.ratingDelta, scale)} vs clube`,
          },
          { label: 'Comentários', left: formatCount(personal.commentsCount), right: formatDecimal(club.clubAvgComments) },
        ]}
      />
      {criteria.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 flex gap-3 text-[10px] font-bold text-zinc-500"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-sky-400" />{left}</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-violet-400" />Clube</span></p>
          <ul className="space-y-2.5">
            {criteria.map((criterion, index) => {
              const mine = personal.criteriaAverages[criterion];
              const theirs = club.clubCriteriaAverages[criterion];
              return (
                <li key={criterion}>
                  <span className="flex items-baseline justify-between gap-2 text-xs font-bold">
                    <span className="text-zinc-300">{ratingCriterionLabels[criterion]}</span>
                    <span className="tabular-nums"><span className="text-sky-200">{mine === undefined ? '–' : formatRating(mine, scale)}</span><span className="text-zinc-600"> · </span><span className="text-violet-200">{theirs === undefined ? '–' : formatRating(theirs, scale)}</span></span>
                  </span>
                  {mine !== undefined && <AnimatedBar percent={mine * 10} className="bg-sky-400" index={index} />}
                  {theirs !== undefined && <AnimatedBar percent={theirs * 10} className="bg-violet-400" index={index} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <GameByGame count={club.stageComparisons.length}>
        {club.stageComparisons.map(stage => (
          <li key={`${stage.month}-${stage.gameId}`}>
            <GameRowButton month={stage.month} title={stage.gameTitle} coverUrl={stage.coverUrl} onClick={() => onSelectStage(stage.month)}>
              <span className="shrink-0 text-right text-[11px] font-bold">
                <span className={cn('block', statusTone(stage.myStatus))}>{progressStatusLabels[stage.myStatus]} · <strong className="tabular-nums text-sky-200">{ratingOrDash(stage.myRating, scale)}</strong></span>
                <span className="block text-zinc-500">Clube <strong className="tabular-nums text-violet-200">{ratingOrDash(stage.clubAverageRating, scale)}</strong> · {stage.clubFinishersCount}/{stage.clubMemberCount} zeraram</span>
              </span>
            </GameRowButton>
          </li>
        ))}
      </GameByGame>
    </div>
  );
}

function MemberComparisonBlock({ personal, member, result, scale, onOpenAffinity, onSelectStage }: { personal: RetrospectivePersonalSummary; member: RetrospectivePersonalSummary; result: RetrospectiveMemberComparison; scale: RatingScale; onOpenAffinity: (affinity: RetrospectiveAffinity) => void; onSelectStage: (month: string) => void }) {
  const left = selfLabel(personal);
  const right = memberName(member.profile);
  const affinity = result.affinity;
  return (
    <div className="mt-3 space-y-3">
      {affinity ? (
        <button type="button" onClick={() => onOpenAffinity(affinity)} className="group block w-full rounded-2xl border border-sky-400/25 bg-sky-400/10 p-3.5 text-left outline-none transition hover:border-sky-400/45 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400">
          <AffinityNumbers affinity={affinity} scale={scale} />
          <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-extrabold text-sky-300">Ver jogos em comum<ChevronRight className="size-3 transition group-hover:translate-x-0.5" /></span>
        </button>
      ) : (
        <p className="rounded-2xl border border-white/8 bg-black/20 p-3.5 text-sm font-bold text-zinc-400">Ainda faltam pelo menos 2 jogos avaliados por {left === 'Você' ? 'vocês dois' : `${left} e ${right}`} para calcular a afinidade.</p>
      )}
      <div className="rounded-2xl border border-white/8 bg-black/20 p-3.5">
        <ComparisonTable
          leftLabel={left}
          rightLabel={right}
          rows={[
            { label: 'Finalizados', left: formatCount(personal.finishedCount), right: formatCount(member.finishedCount) },
            { label: 'Horas estimadas', left: `${formatCount(personal.estimatedHours)} h`, right: `${formatCount(member.estimatedHours)} h` },
            { label: 'Nota média', left: ratingOrDash(personal.averageRating, scale), right: ratingOrDash(member.averageRating, scale) },
            { label: 'Comentários', left: formatCount(personal.commentsCount), right: formatCount(member.commentsCount) },
          ]}
        />
        <p className="mt-2 text-[11px] font-bold text-zinc-500"><strong className="text-zinc-200">{formatCount(result.bothFinishedCount)}</strong> zerados em comum · {formatCount(result.leftOnlyFinishedCount)} só {left === 'Você' ? 'você' : left} · {formatCount(result.rightOnlyFinishedCount)} só {right}</p>
        <GameByGame count={result.stageComparisons.length}>
          {result.stageComparisons.map(stage => (
            <li key={`${stage.month}-${stage.gameId}`}>
              <GameRowButton month={stage.month} title={stage.gameTitle} coverUrl={stage.coverUrl} onClick={() => onSelectStage(stage.month)}>
                <span className="shrink-0 text-right text-[11px] font-bold">
                  <span className={cn('block', statusTone(stage.leftStatus))}><span className="text-sky-300">{left}</span> · {progressStatusLabels[stage.leftStatus]} · <strong className="tabular-nums text-sky-200">{ratingOrDash(stage.leftRating, scale)}</strong></span>
                  <span className={cn('block', statusTone(stage.rightStatus))}><span className="text-violet-300">{right}</span> · {progressStatusLabels[stage.rightStatus]} · <strong className="tabular-nums text-violet-200">{ratingOrDash(stage.rightRating, scale)}</strong></span>
                </span>
              </GameRowButton>
            </li>
          ))}
        </GameByGame>
      </div>
    </div>
  );
}

export function CompareSection({ data, personal, comparison, scale, onSelectCompare, onSelectStage }: CompareSectionProps) {
  const reduced = useRetrospectiveReducedMotion();
  const [dialog, setDialog] = useState<AffinityDialogState>(null);
  const others = data.members.filter(member => member.id !== personal.profile.id);
  const compareMemberId = comparison.kind === 'member' ? comparison.member.profile.id : null;
  const clubActive = comparison.kind === 'club';
  const closeAndSelect = (month: string) => {
    setDialog(null);
    onSelectStage(month);
  };
  const comparisonKey = comparison.kind === 'member' ? `member-${compareMemberId}` : comparison.kind;

  return (
    <section className="rounded-3xl border border-white/8 bg-white/[0.025] p-4 sm:p-5">
      <SectionTitle icon={Users}>Comparar com</SectionTitle>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={clubActive} onClick={() => onSelectCompare(clubActive ? null : CLUB_COMPARE_PARAM)} className={cn('inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-xs font-extrabold outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400', clubActive ? 'border-violet-400/50 bg-violet-500/20 text-violet-100' : 'border-violet-400/25 bg-violet-500/[0.07] text-violet-200 hover:bg-violet-500/15')}>
          <Users className="size-4" />Média do clube
        </button>
        <MemberPicker members={others} selectedId={compareMemberId} onSelect={id => onSelectCompare(id === compareMemberId ? null : id)} label="Comparar com um membro" />
        {comparison.kind !== 'none' && <button type="button" onClick={() => onSelectCompare(null)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-zinc-500 hover:text-zinc-200"><X className="size-3.5" />Limpar</button>}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={comparisonKey}
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -4 }}
          transition={reduced ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
        >
          {comparison.kind === 'club' && <ClubComparisonBlock personal={personal} club={comparison.club} scale={scale} onSelectStage={onSelectStage} />}
          {comparison.kind === 'member' && <MemberComparisonBlock personal={personal} member={comparison.member} result={comparison.result} scale={scale} onOpenAffinity={affinity => setDialog({ kind: 'detail', affinity })} onSelectStage={onSelectStage} />}
        </motion.div>
      </AnimatePresence>

      {(personal.tasteTwin || personal.tasteNemesis) && (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
          {personal.tasteTwin && <AffinityCard role="closest" affinity={personal.tasteTwin} scale={scale} onOpen={() => setDialog({ kind: 'detail', affinity: personal.tasteTwin! })} />}
          {personal.tasteNemesis && <AffinityCard role="furthest" affinity={personal.tasteNemesis} scale={scale} onOpen={() => setDialog({ kind: 'detail', affinity: personal.tasteNemesis! })} />}
        </div>
      )}
      {personal.affinities.length > 2 && (
        <button type="button" onClick={() => setDialog({ kind: 'all' })} className="mt-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-xs font-extrabold text-sky-300 transition hover:text-sky-200">
          Ver todas as afinidades ({personal.affinities.length})<ChevronRight className="size-3.5" />
        </button>
      )}

      {dialog?.kind === 'detail' && (
        <Sheet open onOpenChange={open => { if (!open) setDialog(null); }} title={`Afinidade com ${memberName(dialog.affinity.profile)}`} description="Notas de cada jogo que vocês dois avaliaram.">
          <AffinityDetail
            personal={personal}
            affinity={dialog.affinity}
            scale={scale}
            onSelectStage={closeAndSelect}
            onCompare={() => { setDialog(null); onSelectCompare(dialog.affinity.profile.id); }}
          />
        </Sheet>
      )}
      {dialog?.kind === 'all' && (
        <Sheet open onOpenChange={open => { if (!open) setDialog(null); }} title="Todas as afinidades" description={`Do mais parecido ao mais diferente de ${personal.isSelf ? 'você' : memberName(personal.profile)}.`}>
          <AllAffinities affinities={personal.affinities} scale={scale} onOpen={affinity => setDialog({ kind: 'detail', affinity })} />
        </Sheet>
      )}
    </section>
  );
}
