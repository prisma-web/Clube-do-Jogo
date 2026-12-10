'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import {
  formatAverageRating,
  formatRating,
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
  RETROSPECTIVE_CLUB_COMPARE_PARAM,
  formatRetrospectiveCount,
  formatRetrospectiveDecimal,
  formatRetrospectiveSignedRating,
  retrospectiveMemberName,
  type ResolvedRetrospectiveComparison,
  retrospectiveSelfLabel,
  retrospectiveRatingOrDash,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';
import {
  AnimatedBar,
  GameRowButton,
  MemberPicker,
  SectionTitle,
} from './retrospective-shared';

const STILL_CLOSE_PERCENT = 85;

type AffinityDialogState = { kind: 'detail'; affinity: RetrospectiveAffinity } | { kind: 'all' } | null;

interface CompareSectionProps {
  data: RetrospectiveYearData;
  personal: RetrospectivePersonalSummary;
  comparison: ResolvedRetrospectiveComparison;
  scale: RatingScale;
  onSelectCompare: (param: string | null) => void;
  onSelectStage: (month: string) => void;
}

function statusTone(status: ProgressStatus): string {
  if (status === 'finished') return 'tone-positive tone-text';
  if (status === 'started') return 'tone-warning tone-text';
  return 'text-label-2';
}

function AffinityNumbers({ affinity, scale }: { affinity: RetrospectiveAffinity; scale: RatingScale }) {
  return (
    <>
      <span className="block whitespace-normal text-subhead font-semibold text-label"><strong className="text-title3 font-semibold tabular text-accent-text">{affinity.affinityPercent}%</strong> de afinidade de notas</span>
      <span className="block whitespace-normal text-footnote text-label-2">{affinity.commonGames} jogos avaliados em comum · diferença média de {formatAverageRating(affinity.meanDelta, scale)}</span>
    </>
  );
}

function AffinityCard({ role, affinity, scale, onOpen }: { role: 'closest' | 'furthest'; affinity: RetrospectiveAffinity; scale: RatingScale; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex min-w-0 items-start gap-3 rounded-control py-2 text-left">
      <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="block text-footnote text-label-2">{retrospectiveAffinityRoleLabels[role]}</span>
        <span className="block truncate text-subhead font-semibold text-label">{retrospectiveMemberName(affinity.profile)}</span>
        <AffinityNumbers affinity={affinity} scale={scale} />
        {role === 'furthest' && affinity.affinityPercent >= STILL_CLOSE_PERCENT && <span className="mt-1 block whitespace-normal text-footnote tone-positive tone-text">Mesmo sendo o mais diferente do grupo, vocês ainda concordaram bastante.</span>}
        <span className="mt-1.5 inline-flex items-center gap-1 text-footnote font-semibold text-accent-text">Ver jogos em comum<ChevronRight className="size-3.5" /></span>
      </span>
    </button>
  );
}

function AffinityDetail({ personal, affinity, scale, onCompare, onSelectStage }: { personal: RetrospectivePersonalSummary; affinity: RetrospectiveAffinity; scale: RatingScale; onCompare: () => void; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const right = retrospectiveMemberName(affinity.profile);
  return (
    <div className="max-h-[min(64dvh,560px)] overflow-y-auto px-6 py-4">
      <div>
        <AffinityNumbers affinity={affinity} scale={scale} />
        <p className="mt-2 text-footnote text-label-2">{RETROSPECTIVE_AFFINITY_EXPLANATION}</p>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_3rem_3rem_3.25rem] items-end gap-2 pr-6 text-footnote text-label-2">
        <span>Jogo</span>
        <span className="truncate text-right text-accent-text" title={left}>{left}</span>
        <span className="truncate text-right" title={right}>{right}</span>
        <span className="text-right">Diferença</span>
      </div>
      <ul className="mt-1.5 space-y-2">
        {affinity.sharedGames.map(game => (
          <li key={`${game.month}-${game.gameId}`}>
            <GameRowButton month={game.month} gameId={game.gameId} title={game.gameTitle} coverUrl={game.coverUrl} onClick={() => onSelectStage(game.month)}>
              <span className="grid shrink-0 grid-cols-[3rem_3rem_3.25rem] gap-2 text-right text-footnote font-semibold tabular">
                <span className="text-accent-text">{formatRating(game.leftRating, scale)}</span>
                <span className="text-label">{formatRating(game.rightRating, scale)}</span>
                <span className={cn(game.absDelta === 0 ? 'tone-positive tone-text' : 'text-label-2')}>{game.absDelta === 0 ? 'igual' : formatRetrospectiveSignedRating(game.delta, scale)}</span>
              </span>
            </GameRowButton>
          </li>
        ))}
      </ul>
      <Button block className="mt-4" onClick={onCompare}>Comparar no mapa</Button>
    </div>
  );
}

function AllAffinities({ affinities, scale, onOpen }: { affinities: RetrospectiveAffinity[]; scale: RatingScale; onOpen: (affinity: RetrospectiveAffinity) => void }) {
  return (
    <div className="max-h-[min(64dvh,560px)] overflow-y-auto px-6 py-4">
      <p className="mb-3 text-footnote text-label-2">{RETROSPECTIVE_AFFINITY_EXPLANATION}</p>
      <ol className="space-y-2">
        {affinities.map((affinity, index) => (
          <li key={affinity.profile.id}>
            <button type="button" onClick={() => onOpen(affinity)} className="flex w-full min-w-0 items-center gap-3 rounded-control py-2 text-left transition-colors hover:bg-fill-4">
              <span className="w-5 shrink-0 text-center text-footnote font-semibold tabular text-label-3">{index + 1}</span>
              <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} className="size-9 text-[10px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead font-semibold text-label">{retrospectiveMemberName(affinity.profile)}</span>
                <span className="block truncate text-footnote text-label-2">{affinity.commonGames} jogos em comum · diferença média de {formatAverageRating(affinity.meanDelta, scale)}</span>
              </span>
              <strong className="shrink-0 text-headline font-semibold tabular text-accent-text">{affinity.affinityPercent}%</strong>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-label-3 transition group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ComparisonTable({ leftLabel, rightLabel, rows }: { leftLabel: string; rightLabel: string; rows: Array<{ label: string; left: string; right: string; note?: string }> }) {
  return (
    <table className="w-full table-fixed text-footnote">
      <thead>
        <tr className="text-caption font-semibold">
          <th className="w-[38%] pb-2 text-left font-semibold text-label-2" scope="col"><span className="sr-only">Métrica</span></th>
          <th className="truncate pb-2 text-right text-accent-text" scope="col">{leftLabel}</th>
          <th className="truncate pb-2 text-right font-semibold text-label-2" scope="col">{rightLabel}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-separator">
        {rows.map(row => (
          <tr key={row.label}>
            <th scope="row" className="py-2 text-left font-semibold text-label-2">{row.label}{row.note && <span className="mt-0.5 block text-footnote text-label-3">{row.note}</span>}</th>
            <td className="py-2 text-right font-semibold tabular text-label">{row.left}</td>
            <td className="py-2 text-right tabular text-label-2">{row.right}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GameByGame({ count, children }: { count: number; children: React.ReactNode }) {
  return (
    <Disclosure
      summary={`Jogo a jogo (${count})`}
      className="mt-4"
      triggerClassName="min-h-11 text-subhead font-semibold text-label"
    >
      <ul className="max-h-80 space-y-0.5 overflow-y-auto px-2">{children}</ul>
    </Disclosure>
  );
}

function ClubComparisonBlock({ personal, club, scale, onSelectStage }: { personal: RetrospectivePersonalSummary; club: RetrospectiveClubComparison; scale: RatingScale; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const criteria = retrospectiveRatingCriteria.filter(criterion => personal.criteriaAverages[criterion] !== undefined || club.clubCriteriaAverages[criterion] !== undefined);
  return (
    <div className="mt-5 pt-4 hairline-t">
      <strong className="block text-subhead font-semibold text-label">{left} vs Média do clube</strong>
      <p className="mb-3 mt-0.5 text-footnote text-label-2">A média do clube divide o total do ano pelos {club.memberCount} membros.</p>
      <ComparisonTable
        leftLabel={left}
        rightLabel="Clube"
        rows={[
          { label: 'Jogos finalizados', left: formatRetrospectiveCount(personal.finishedCount), right: formatRetrospectiveDecimal(club.clubAvgFinished), note: `${club.finishesRank}º de ${club.memberCount}` },
          { label: 'Horas estimadas', left: `${formatRetrospectiveCount(personal.estimatedHours)} h`, right: `${formatRetrospectiveDecimal(club.clubAvgHours)} h` },
          {
            label: 'Nota média',
            left: retrospectiveRatingOrDash(personal.averageRating, scale),
            right: retrospectiveRatingOrDash(club.clubAverageRating, scale),
            note: club.ratingDelta === null ? undefined : club.ratingDelta === 0 ? 'igual ao clube' : `${formatRetrospectiveSignedRating(club.ratingDelta, scale)} vs clube`,
          },
          { label: 'Comentários', left: formatRetrospectiveCount(personal.commentsCount), right: formatRetrospectiveDecimal(club.clubAvgComments) },
        ]}
      />
      {criteria.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 flex gap-3 text-footnote text-label-2"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-accent" />{left}</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-label-3" />Clube</span></p>
          <ul className="space-y-2.5">
            {criteria.map((criterion, index) => {
              const mine = personal.criteriaAverages[criterion];
              const theirs = club.clubCriteriaAverages[criterion];
              return (
                <li key={criterion}>
                  <span className="flex items-baseline justify-between gap-2 text-footnote font-semibold">
                    <span className="text-label">{ratingCriterionLabels[criterion]}</span>
                    <span className="tabular"><span className="text-accent-text">{mine === undefined ? '–' : formatAverageRating(mine, scale)}</span><span className="text-label-3"> · </span><span className="text-label-2">{theirs === undefined ? '–' : formatAverageRating(theirs, scale)}</span></span>
                  </span>
                  {mine !== undefined && <AnimatedBar percent={mine * 10} className="bg-accent" index={index} />}
                  {theirs !== undefined && <AnimatedBar percent={theirs * 10} className="bg-label-3" index={index} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <GameByGame count={club.stageComparisons.length}>
        {club.stageComparisons.map(stage => (
          <li key={`${stage.month}-${stage.gameId}`}>
            <GameRowButton month={stage.month} gameId={stage.gameId} title={stage.gameTitle} coverUrl={stage.coverUrl} onClick={() => onSelectStage(stage.month)}>
              <span className="shrink-0 text-right text-footnote">
                <span className={cn('block', statusTone(stage.myStatus))}>{progressStatusLabels[stage.myStatus]} · <strong className="tabular text-accent-text">{retrospectiveRatingOrDash(stage.myRating, scale)}</strong></span>
                <span className="block text-label-2">Clube <strong className="tabular text-label">{retrospectiveRatingOrDash(stage.clubAverageRating, scale)}</strong></span>
                <span className="tabular block text-label-2">{stage.clubFinishersCount} de {stage.clubMemberCount} zeraram</span>
              </span>
            </GameRowButton>
          </li>
        ))}
      </GameByGame>
    </div>
  );
}

function MemberComparisonBlock({ personal, member, result, scale, onOpenAffinity, onSelectStage }: { personal: RetrospectivePersonalSummary; member: RetrospectivePersonalSummary; result: RetrospectiveMemberComparison; scale: RatingScale; onOpenAffinity: (affinity: RetrospectiveAffinity) => void; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const right = retrospectiveMemberName(member.profile);
  const affinity = result.affinity;
  return (
    <div className="mt-3 space-y-3">
      {affinity ? (
        <button type="button" onClick={() => onOpenAffinity(affinity)} className="block w-full text-left">
          <AffinityNumbers affinity={affinity} scale={scale} />
          <span className="mt-1.5 inline-flex items-center gap-1 text-footnote font-semibold text-accent-text">Ver jogos em comum<ChevronRight className="size-3.5" /></span>
        </button>
      ) : (
        <p className="text-subhead text-label-2">Ainda faltam pelo menos 2 jogos avaliados por {left === 'Você' ? 'vocês dois' : `${left} e ${right}`} para calcular a afinidade.</p>
      )}
      <div>
        <ComparisonTable
          leftLabel={left}
          rightLabel={right}
          rows={[
            { label: 'Finalizados', left: formatRetrospectiveCount(personal.finishedCount), right: formatRetrospectiveCount(member.finishedCount) },
            { label: 'Horas estimadas', left: `${formatRetrospectiveCount(personal.estimatedHours)} h`, right: `${formatRetrospectiveCount(member.estimatedHours)} h` },
            { label: 'Nota média', left: retrospectiveRatingOrDash(personal.averageRating, scale), right: retrospectiveRatingOrDash(member.averageRating, scale) },
            { label: 'Comentários', left: formatRetrospectiveCount(personal.commentsCount), right: formatRetrospectiveCount(member.commentsCount) },
          ]}
        />
        <ul className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: `Só ${left === 'Você' ? 'você' : left}`, value: result.leftOnlyFinishedCount },
            { label: 'Zerados em comum', value: result.bothFinishedCount },
            { label: `Só ${right}`, value: result.rightOnlyFinishedCount },
          ].map(item => (
            <li key={item.label} className="min-w-0">
              <span className="block text-headline tabular text-label">{formatRetrospectiveCount(item.value)}</span>
              <span className="block text-footnote text-label-2 [overflow-wrap:anywhere]">{item.label}</span>
            </li>
          ))}
        </ul>
        <GameByGame count={result.stageComparisons.length}>
          {result.stageComparisons.map(stage => (
            <li key={`${stage.month}-${stage.gameId}`}>
              <GameRowButton month={stage.month} gameId={stage.gameId} title={stage.gameTitle} coverUrl={stage.coverUrl} onClick={() => onSelectStage(stage.month)}>
                <span className="shrink-0 text-right text-footnote">
                  <span className={cn('block', statusTone(stage.leftStatus))}><span className="text-accent-text">{left}</span> · {progressStatusLabels[stage.leftStatus]} · <strong className="tabular text-accent-text">{retrospectiveRatingOrDash(stage.leftRating, scale)}</strong></span>
                  <span className={cn('block', statusTone(stage.rightStatus))}><span className="text-label-2">{right}</span> · {progressStatusLabels[stage.rightStatus]} · <strong className="tabular text-label">{retrospectiveRatingOrDash(stage.rightRating, scale)}</strong></span>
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
    <section className="card p-4 sm:p-5">
      <SectionTitle>Comparar com</SectionTitle>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={clubActive} onClick={() => onSelectCompare(clubActive ? null : RETROSPECTIVE_CLUB_COMPARE_PARAM)} className={cn('inline-flex min-h-11 items-center rounded-button px-4 text-subhead transition-colors', clubActive ? 'bg-accent-soft font-semibold text-accent-text' : 'bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label')}>
          Média do clube
        </button>
        <MemberPicker members={others} selectedId={compareMemberId} onSelect={id => onSelectCompare(id === compareMemberId ? null : id)} label="Comparar com um membro" />
        {comparison.kind !== 'none' && <Button variant="plain" size="sm" onClick={() => onSelectCompare(null)}>Limpar</Button>}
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
        <div className="mt-4 grid gap-x-5 gap-y-3 pt-4 hairline-t sm:grid-cols-2 xl:grid-cols-1">
          {personal.tasteTwin && <AffinityCard role="closest" affinity={personal.tasteTwin} scale={scale} onOpen={() => setDialog({ kind: 'detail', affinity: personal.tasteTwin! })} />}
          {personal.tasteNemesis && <AffinityCard role="furthest" affinity={personal.tasteNemesis} scale={scale} onOpen={() => setDialog({ kind: 'detail', affinity: personal.tasteNemesis! })} />}
        </div>
      )}
      {personal.affinities.length > 2 && (
        <Button variant="plain" size="sm" className="-ml-3.5 mt-2" onClick={() => setDialog({ kind: 'all' })}>Ver todas as afinidades ({personal.affinities.length})</Button>
      )}

      {dialog?.kind === 'detail' && (
        <Sheet open onOpenChange={open => { if (!open) setDialog(null); }} title={`Afinidade com ${retrospectiveMemberName(dialog.affinity.profile)}`} description="Notas de cada jogo que vocês dois avaliaram.">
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
        <Sheet open onOpenChange={open => { if (!open) setDialog(null); }} title="Todas as afinidades" description={`Do mais parecido ao mais diferente de ${personal.isSelf ? 'você' : retrospectiveMemberName(personal.profile)}.`}>
          <AllAffinities affinities={personal.affinities} scale={scale} onOpen={affinity => setDialog({ kind: 'detail', affinity })} />
        </Sheet>
      )}
    </section>
  );
}
