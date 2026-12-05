'use client';

import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, CheckCircle2, Heart, Lock, Star } from 'lucide-react';
import {
  formatAverageRating,
  formatRating,
  gameCoverUrl,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveHighlightLabels,
  retrospectiveRatingCriteria,
  voteChoiceLabels,
  voteChoicesByEra,
  voteReasonLabel,
  type RatingDetails,
  type RatingScale,
  type RetrospectiveHighlight,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
  type RetrospectiveYearData,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { GameInfoLink } from '@/components/game/game-info-link';
import { Avatar } from '@/components/ui/avatar';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { gameHref } from '@/lib/sections';
import { cn } from '@/lib/utils';
import { CompareSection } from './retrospective-compare';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';
import { AnimatedBar, comparisonMember, CoverImage, formatCount, memberName, MemberPicker, SectionTitle, type ResolvedComparison } from './retrospective-shared';

interface RetrospectiveDetailPanelProps {
  data: RetrospectiveYearData;
  stage: RetrospectiveStage | null;
  scope: RetrospectiveScope;
  personal: RetrospectivePersonalSummary | null;
  comparison: ResolvedComparison;
  scale: RatingScale;
  onSelectStage: (month: string | null) => void;
  onSelectMember: (id: string) => void;
  onOpenMember: (id: string) => void;
  onSelectCompare: (param: string | null) => void;
}

const voteBarClass: Record<VoteChoice, string> = {
  would_play: 'bg-sys-green',
  neutral: 'bg-sys-gray',
  would_not_play: 'bg-sys-red',
};

function highlightText(highlight: RetrospectiveHighlight, stage: RetrospectiveStage | undefined, scale: RatingScale) {
  if (!stage) return { value: highlight.valueLabel, detail: highlight.detail };
  if (highlight.kind === 'top_rated' && stage.averageRating !== null) {
    return { value: formatAverageRating(stage.averageRating, scale), detail: highlight.detail };
  }
  if (highlight.kind === 'most_divisive' && stage.ratingStdDev !== null) {
    const ratings = stage.members.flatMap(member => member.rating === null ? [] : [member.rating]);
    return {
      value: `±${formatAverageRating(stage.ratingStdDev, scale)}`,
      detail: ratings.length ? `Notas de ${formatRating(Math.min(...ratings), scale)} a ${formatRating(Math.max(...ratings), scale)}` : highlight.detail,
    };
  }
  return { value: highlight.valueLabel, detail: highlight.detail };
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('card p-4 sm:p-5', className)}>{children}</section>;
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <strong className="tabular block truncate text-title2 text-label">{value}</strong>
      <span className="block text-footnote text-label-2">{label}</span>
    </div>
  );
}

function PrivateNotice({ name }: { name: string }) {
  return <p className="text-footnote text-label-2">As anotações do diário e as recompensas de {name} são privadas.</p>;
}

function SelfOnlyBadge() {
  return <span className="inline-flex items-center gap-1 text-footnote text-label-2"><Lock aria-hidden className="size-3" />Só você vê</span>;
}

function HighlightsSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.highlights.length) return null;
  const stagesByMonth = new Map(data.stages.map(stage => [stage.month, stage]));
  return (
    <Card>
      <SectionTitle>Destaques do ano</SectionTitle>
      <div className="grid gap-x-5 gap-y-1 sm:grid-cols-2 xl:grid-cols-1">
        {data.highlights.map(highlight => {
          const text = highlightText(highlight, stagesByMonth.get(highlight.month), scale);
          return (
            <div key={highlight.kind} className="-mx-2 flex min-w-0 items-center gap-1">
              <button type="button" onClick={() => onSelectStage(highlight.month)} className="flex min-w-0 flex-1 items-center gap-3 rounded-control p-2 text-left transition-colors hover:bg-fill-4">
                <span className="block h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-fill-3"><CoverImage src={gameCoverUrl(highlight.coverUrl)} alt="" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-footnote text-label-2">{retrospectiveHighlightLabels[highlight.kind]}</span>
                  <span className="mt-0.5 block truncate text-subhead font-semibold text-label">{highlight.gameTitle}</span>
                  <span className="mt-0.5 block truncate text-footnote text-label-2"><strong className="text-label">{text.value}</strong> · {text.detail}</span>
                </span>
              </button>
              <GameInfoLink gameId={highlight.gameId} title={highlight.gameTitle} size="sm" />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function CriteriaLeadersSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.criteriaLeaders.length) return null;
  return (
    <Card>
      <SectionTitle>Campeões por critério</SectionTitle>
      <ul className="space-y-2">
        {data.criteriaLeaders.map((leader, index) => (
          <li key={leader.criterion}>
            <button type="button" onClick={() => onSelectStage(leader.month)} className="w-full rounded-control py-1.5 text-left">
              <span className="flex items-baseline justify-between gap-3 text-footnote">
                <span className="min-w-0 truncate"><strong className="font-semibold text-label">{ratingCriterionLabels[leader.criterion]}</strong><span className="text-label-2"> · {leader.gameTitle}</span></span>
                <strong className="shrink-0 tabular text-accent-text">{formatAverageRating(leader.average, scale)}</strong>
              </span>
              <AnimatedBar percent={leader.average * 10} className="bg-accent" index={index} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ClubOverview({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  return (
    <div className="space-y-4">
      <HighlightsSection data={data} scale={scale} onSelectStage={onSelectStage} />
      <CriteriaLeadersSection data={data} scale={scale} onSelectStage={onSelectStage} />
      <Card>
        <SectionTitle>Créditos do ano</SectionTitle>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <StatTile label="Zeradas" value={formatCount(data.totalFinishes)} />
          <StatTile label="Horas estimadas" value={`${formatCount(data.totalEstimatedHours)} h`} />
          <StatTile label="Comentários" value={formatCount(data.totalComments)} />
          <StatTile label="Reações" value={formatCount(data.totalReactions)} />
        </div>
      </Card>
    </div>
  );
}

function PrivateSection({ personal }: { personal: RetrospectivePersonalSummary }) {
  if (!personal.isSelf) {
    return <Card><SectionTitle>Diário e recompensas</SectionTitle><PrivateNotice name={memberName(personal.profile)} /></Card>;
  }
  const rewards = personal.privateRewardsUnlocked ?? [];
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-2"><SectionTitle>Diário e recompensas</SectionTitle><SelfOnlyBadge /></div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        <StatTile label="Anotações" value={formatCount(personal.privateNotesCount ?? 0)} />
        <StatTile label="Recompensas" value={formatCount(rewards.length)} />
      </div>
      {rewards.length > 0 && (
        <p className="mt-3 text-subhead text-label-2">{rewards.map(reward => reward.name).join(', ')}</p>
      )}
    </Card>
  );
}

function PersonalOverview({ data, personal, comparison, scale, onSelectStage, onSelectMember, onSelectCompare }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary; comparison: ResolvedComparison; scale: RatingScale; onSelectStage: (month: string) => void; onSelectMember: (id: string) => void; onSelectCompare: (param: string | null) => void }) {
  const outlier = personal.biggestOutlier;
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Jornada de</SectionTitle>
        <MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label="Jornada de" />
      </Card>
      <CompareSection data={data} personal={personal} comparison={comparison} scale={scale} onSelectCompare={onSelectCompare} onSelectStage={onSelectStage} />
      <Card>
        <SectionTitle>Resumo do ano</SectionTitle>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <StatTile label="Finalizados" value={`${personal.finishedCount}/${personal.totalCycles}`} />
          <StatTile label="Maior sequência" value={`${personal.longestStreak} ${personal.longestStreak === 1 ? 'ciclo' : 'ciclos'}`} />
          <StatTile label="Horas estimadas" value={`${formatCount(personal.estimatedHours)} h`} />
          <StatTile label="Nota média" value={personal.averageRating === null ? '–' : formatAverageRating(personal.averageRating, scale)} />
        </div>
        {personal.gotyPersonalPicks.length > 0 && (
          <div className="mt-4">
            <span className="mb-2 block text-footnote text-label-2">Seu GOTY</span>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {personal.gotyPersonalPicks.slice(0, 6).map(pick => (
                <li key={pick.categoryName} className="flex min-w-0 items-center gap-2.5">
                  <span className="block h-11 w-8 shrink-0 overflow-hidden rounded-md bg-fill-3"><CoverImage src={gameCoverUrl(pick.imageUrl)} alt={pick.gameId ? pick.gameTitle : ''} gameId={pick.gameId ?? undefined} /></span>
                  <span className="min-w-0"><span className="block truncate text-footnote text-label-2">{pick.categoryName}</span><span className="block truncate text-footnote font-semibold text-label">{pick.gameTitle}</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {outlier && (
        <button type="button" onClick={() => onSelectStage(outlier.month)} className="card block w-full p-4 text-left transition-colors hover:bg-bg-3 sm:p-5">
          <span className="block text-headline text-label">Onde mais discordou do clube</span>
          <span className="mt-2 block truncate text-body text-label">{outlier.gameTitle}</span>
          <span className="mt-0.5 block text-subhead text-label-2">Nota {formatRating(outlier.myRating, scale)} contra média {formatAverageRating(outlier.clubAverage, scale)} do clube ({outlier.delta > 0 ? '+' : '−'}{formatAverageRating(Math.abs(outlier.delta), scale)})</span>
        </button>
      )}
      <PrivateSection personal={personal} />
    </div>
  );
}

function StageHero({ stage }: { stage: RetrospectiveStage }) {
  return (
    <div className="card flex items-center gap-4 p-4 sm:p-5">
      <span className="block aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-lg sm:w-24"><CoverImage src={gameCoverUrl(stage.game.image_url)} alt={stage.game.title} gameId={stage.game.id} hiddenLink /></span>
      <div className="min-w-0 flex-1">
        <p className="text-footnote text-label-2">{stage.label}{stage.status === 'active' && <span className="text-accent-text"> · em andamento</span>}</p>
        <h2 className="font-display mt-0.5 line-clamp-2 text-title2 text-label">{stage.game.title}</h2>
        <ButtonLink href={gameHref(stage.game.id)} variant="gray" size="sm" className="mt-3">Ver jogo</ButtonLink>
      </div>
    </div>
  );
}

function VoteBlock({ stage }: { stage: RetrospectiveStage }) {
  const choices = voteChoicesByEra[stage.voteEra];
  const total = Math.max(1, choices.reduce((sum, choice) => sum + stage.voteCounts[choice], 0));
  return (
    <Card>
      <SectionTitle>Como chegou aqui</SectionTitle>
      {stage.voteEra === 'legacy' ? (
        <p className="text-subhead font-semibold text-label"><strong className="text-title2 font-semibold tabular text-accent-text">{formatCount(stage.voteCounts.would_play || stage.voteTotal)}</strong> {(stage.voteCounts.would_play || stage.voteTotal) === 1 ? 'voto' : 'votos'} de apoio</p>
      ) : (
        <ul className="space-y-2">
          {choices.map((choice, index) => (
            <li key={choice}>
              <span className="flex items-baseline justify-between text-footnote font-semibold"><span className="text-label">{voteChoiceLabels[choice]}</span><span className="tabular text-label-2">{formatCount(stage.voteCounts[choice])}</span></span>
              <AnimatedBar percent={(stage.voteCounts[choice] / total) * 100} className={voteBarClass[choice]} index={index} />
            </li>
          ))}
        </ul>
      )}
      {stage.runnerUpTitle && <p className="mt-3 text-footnote text-label-2">2º lugar na votação: <span className="text-label">{stage.runnerUpTitle}</span></p>}
    </Card>
  );
}

function PlayersBlock({ stage, scale, onOpenMember }: { stage: RetrospectiveStage; scale: RatingScale; onOpenMember: (id: string) => void }) {
  const players = stage.members.filter(member => member.status !== 'not_started');
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <SectionTitle>Quem jogou</SectionTitle>
        <span className="tabular shrink-0 text-footnote text-label-2">{stage.finishersCount} de {stage.memberCount} zeraram</span>
      </div>
      {players.length ? (
        <ul className="flex flex-wrap gap-x-5">
          {players.map(member => (
            <li key={member.profile.id}>
              <button type="button" onClick={() => onOpenMember(member.profile.id)} title={`Ver a jornada de ${memberName(member.profile)}`} className="inline-flex min-h-11 items-center gap-2 rounded-button text-subhead transition-colors hover:text-accent-text">
              <Avatar src={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} className="size-7 text-[9px]" />
              <span className="max-w-24 truncate">{memberName(member.profile)}</span>
              {member.status === 'finished' ? <CheckCircle2 aria-label="Finalizou" className="size-3.5 tone-positive tone-text" /> : <span className="text-footnote text-label-2">{progressStatusLabels.started}</span>}
              {member.rating !== null && <span className="inline-flex items-center gap-0.5 tabular text-label-2"><Star className="rating-star size-3 fill-current" />{formatRating(member.rating, scale)}</span>}
              {member.favorite && <Heart aria-label="Favorito" className="size-3 fill-current text-sys-pink" />}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-subhead text-label-2">Ninguém registrou progresso neste ciclo.</p>}
    </Card>
  );
}

function CriteriaBlock({ stage, personalDetails, personalName, scale }: { stage: RetrospectiveStage; personalDetails: RatingDetails | null; personalName: string | null; scale: RatingScale }) {
  const hasClub = retrospectiveRatingCriteria.some(criterion => stage.criteriaAverages[criterion] !== undefined);
  const hasPersonal = Boolean(personalDetails && retrospectiveRatingCriteria.some(criterion => personalDetails[criterion] != null));
  return (
    <Card>
      <SectionTitle>Critérios</SectionTitle>
      {hasClub || hasPersonal ? (
        <>
          {personalName && hasPersonal && <p className="mb-2 flex gap-3 text-footnote text-label-2"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-accent" />{personalName}</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-label-3" />Clube</span></p>}
          <ul className="space-y-2.5">
            {retrospectiveRatingCriteria.map((criterion, index) => {
              const club = stage.criteriaAverages[criterion];
              const mine = personalDetails?.[criterion] ?? undefined;
              return (
                <li key={criterion}>
                  <span className="flex items-baseline justify-between gap-2 text-footnote font-semibold">
                    <span className="text-label">{ratingCriterionLabels[criterion]}</span>
                    <span className="tabular text-label-2">
                      {mine !== undefined && <span className="text-accent-text">{formatRating(mine, scale)}</span>}
                      {mine !== undefined && club !== undefined && ' · '}
                      {club !== undefined && <span>{formatAverageRating(club, scale)}</span>}
                    </span>
                  </span>
                  {mine !== undefined && <AnimatedBar percent={mine * 10} className="bg-accent" index={index} />}
                  {club !== undefined && <AnimatedBar percent={club * 10} className="bg-label-3" index={index} />}
                </li>
              );
            })}
          </ul>
        </>
      ) : <p className="text-subhead text-label-2">Ninguém detalhou os critérios deste jogo.</p>}
    </Card>
  );
}

function TimelineBlock({ stage }: { stage: RetrospectiveStage }) {
  return (
    <Card>
      <SectionTitle>Discussão e recompensa</SectionTitle>
      <div className="grid grid-cols-3 gap-2.5">
        <StatTile label="Comentários" value={formatCount(stage.commentsCount)} />
        <StatTile label="Reações" value={formatCount(stage.reactionsCount)} />
        <StatTile label="Mais usada" value={stage.topReaction ? `${stage.topReaction.emoji} ${stage.topReaction.count}` : '–'} />
      </div>
      {stage.reward && (
        <div className="mt-4 pt-4 hairline-t">
          <strong className="block text-body font-semibold text-label">{stage.reward.name}</strong>
          {stage.reward.description && <p className="mt-0.5 text-subhead text-label-2">{stage.reward.description}</p>}
        </div>
      )}
    </Card>
  );
}

function PersonalStageBlock({ stage, personal, comparison, scale }: { stage: RetrospectiveStage; personal: RetrospectivePersonalSummary; comparison: ResolvedComparison; scale: RatingScale }) {
  const compare = comparisonMember(comparison);
  const mine = personal.stages.find(item => item.month === stage.month);
  const theirs = compare?.stages.find(item => item.month === stage.month) ?? null;
  const name = memberName(personal.profile);
  return (
    <Card>
      <div className="mb-3 flex items-center gap-2.5">
        <Avatar src={personal.profile.avatar_url} crop={personal.profile.avatar_crop} name={personal.profile.name} className="size-8 text-[10px]" />
        <strong className="min-w-0 flex-1 truncate text-subhead font-semibold text-label">{personal.isSelf ? 'Sua passagem' : `Passagem de ${name}`}</strong>
      </div>
      <dl className="divide-y divide-separator text-subhead [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dd]:text-right [&_dd]:text-label [&_dt]:min-w-0 [&_dt]:text-label-2">
        <div><dt>Progresso</dt><dd>{progressStatusLabels[mine?.status ?? 'not_started']}</dd></div>
        <div><dt>Nota</dt><dd className="tabular">{mine?.rating == null ? '–' : formatRating(mine.rating, scale)}</dd></div>
        {mine?.clubAverageRating != null && <div><dt>Nota do clube</dt><dd className="tabular">{formatAverageRating(mine.clubAverageRating, scale)}</dd></div>}
        <div><dt>Voto</dt><dd>{mine?.myVote ? voteChoiceLabels[mine.myVote] : 'Sem voto registrado'}{mine?.myVote === 'would_not_play' && <span className="text-label-2"> · {voteReasonLabel(mine.myVoteReason)}</span>}</dd></div>
        {comparison.kind === 'club' && <div><dt>Clube</dt><dd className="tabular">{stage.finishersCount} de {stage.memberCount} zeraram</dd></div>}
        {compare && <div><dt className="truncate">{memberName(compare.profile)}</dt><dd className="tabular">{progressStatusLabels[theirs?.status ?? 'not_started']} · {theirs?.rating == null ? '–' : formatRating(theirs.rating, scale)}</dd></div>}
        {personal.isSelf && <div><dt className="flex items-center gap-2">Anotações <SelfOnlyBadge /></dt><dd className="tabular">{formatCount(mine?.notesCount ?? 0)}</dd></div>}
      </dl>
      {!personal.isSelf && <div className="mt-3"><PrivateNotice name={name} /></div>}
    </Card>
  );
}

function StageDetail({ stage, scope, personal, comparison, scale, onBack, onOpenMember }: { stage: RetrospectiveStage; scope: RetrospectiveScope; personal: RetrospectivePersonalSummary | null; comparison: ResolvedComparison; scale: RatingScale; onBack: () => void; onOpenMember: (id: string) => void }) {
  const isPersonal = scope === 'personal' && personal;
  const personalDetails = isPersonal ? personal.stages.find(item => item.month === stage.month)?.ratingDetails ?? null : null;
  return (
    <div className="space-y-4">
      <Button variant="plain" size="sm" className="-ml-2" onClick={onBack}><ArrowLeft aria-hidden />Voltar ao ano</Button>
      <StageHero stage={stage} />
      {stage.gameChange && (
        <Notice tone="info" title="Troca de jogo">{stage.gameChange.previousTitle ? `O ciclo começou com ${stage.gameChange.previousTitle}.` : 'O jogo deste ciclo foi trocado no caminho.'}</Notice>
      )}
      {isPersonal && <PersonalStageBlock stage={stage} personal={personal} comparison={comparison} scale={scale} />}
      <VoteBlock stage={stage} />
      <PlayersBlock stage={stage} scale={scale} onOpenMember={onOpenMember} />
      <CriteriaBlock stage={stage} personalDetails={personalDetails} personalName={isPersonal ? memberName(personal.profile) : null} scale={scale} />
      <TimelineBlock stage={stage} />
    </div>
  );
}

export function RetrospectiveDetailPanel({ data, stage, scope, personal, comparison, scale, onSelectStage, onSelectMember, onOpenMember, onSelectCompare }: RetrospectiveDetailPanelProps) {
  const reduced = useRetrospectiveReducedMotion();
  const personalScope = scope === 'personal' && personal;
  const key = stage ? `stage-${stage.month}` : personalScope ? 'personal' : 'club';
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={key}
        initial={reduced ? false : { opacity: 0, x: stage ? 16 : -16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={reduced ? undefined : { opacity: 0, x: stage ? -12 : 12 }}
        transition={reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
      >
        {stage ? (
          <StageDetail stage={stage} scope={scope} personal={personal} comparison={comparison} scale={scale} onBack={() => onSelectStage(null)} onOpenMember={onOpenMember} />
        ) : personalScope ? (
          <PersonalOverview data={data} personal={personal} comparison={comparison} scale={scale} onSelectStage={onSelectStage} onSelectMember={onSelectMember} onSelectCompare={onSelectCompare} />
        ) : (
          <ClubOverview data={data} scale={scale} onSelectStage={onSelectStage} />
        )}
      </motion.div>
    </AnimatePresence>
  );
}
