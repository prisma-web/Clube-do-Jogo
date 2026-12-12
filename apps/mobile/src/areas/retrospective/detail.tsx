import type { ReactNode } from 'react';
import { View } from 'react-native';
import {
  formatAverageRating,
  formatRating,
  formatRetrospectiveCount,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveComparisonMember,
  retrospectiveCopy,
  retrospectiveHighlightLabels,
  retrospectiveHighlightText,
  retrospectiveMemberName,
  retrospectiveRatingCriteria,
  retrospectiveSupportVotes,
  voteChoiceLabels,
  voteChoicesByEra,
  voteReasonLabel,
  type RatingDetails,
  type RatingScale,
  type ResolvedRetrospectiveComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
  type RetrospectiveYearData,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { AfterEntry } from '@/ui/page-entry';
import { Notice } from '@/ui/form';
import { Card } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { AnimatedBar, MemberPicker, SectionTitle, StatGrid, StatTile, useRetrospectiveNav } from './shared';
import { CompareSection } from './compare';
import { bounded, CLUB_MEMBERS_MAX, FEW_MAX } from '@/ui/bounded';

const voteBarTone: Record<VoteChoice, string> = {
  would_play: 'bg-sys-green',
  neutral: 'bg-sys-gray',
  would_not_play: 'bg-sys-red',
};

function Panel({ children }: { children: ReactNode }) {
  return <Card className="p-4">{children}</Card>;
}

function PrivateNotice({ name }: { name: string }) {
  return <Text className="text-footnote text-label-2">{retrospectiveCopy.privateNotice(name)}</Text>;
}

export function SelfOnlyBadge() {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name="lock" size={12} color="label-2" />
      <Text className="text-footnote text-label-2">{retrospectiveCopy.selfOnly}</Text>
    </View>
  );
}

function HighlightsSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.highlights.length) return null;
  const stagesByMonth = new Map(data.stages.map((stage) => [stage.month, stage]));
  return (
    <Panel>
      <SectionTitle>{retrospectiveCopy.highlights}</SectionTitle>
      {bounded(data.highlights, FEW_MAX).map((highlight) => {
        const text = retrospectiveHighlightText(highlight, stagesByMonth.get(highlight.month), scale);
        return (
          <View key={highlight.kind} className="-mx-2 flex-row items-center gap-1">
            <Press feedback="row" label={highlight.gameTitle} onPress={() => onSelectStage(highlight.month)} className="min-w-0 flex-1 flex-row items-center gap-3 rounded-control p-2">
              <Poster src={highlight.coverUrl} title={highlight.gameTitle} width={48} radius={8} />
              <View className="min-w-0 flex-1">
                <Text className="text-footnote text-label-2">{retrospectiveHighlightLabels[highlight.kind]}</Text>
                <Text numberOfLines={1} className="mt-0.5 text-subhead font-semibold text-label">
                  {highlight.gameTitle}
                </Text>
                <Text numberOfLines={1} className="mt-0.5 text-footnote text-label-2">
                  <Text className="text-footnote font-semibold text-label">{text.value}</Text> · {text.detail}
                </Text>
              </View>
            </Press>
            <GameLink gameId={highlight.gameId} title={highlight.gameTitle} />
          </View>
        );
      })}
    </Panel>
  );
}

function GameLink({ gameId, title }: { gameId: string; title: string }) {
  const { openGame } = useRetrospectiveNav();
  return (
    <Press label={`Abrir ${title}`} hitSlop={6} onPress={() => openGame(gameId)} className="size-8 items-center justify-center rounded-button">
      <Icon name="info" size={16} color="label-2" />
    </Press>
  );
}

function CriteriaLeadersSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.criteriaLeaders.length) return null;
  return (
    <Panel>
      <SectionTitle>{retrospectiveCopy.criteriaLeaders}</SectionTitle>
      <View className="gap-2">
        {bounded(data.criteriaLeaders, FEW_MAX).map((leader, index) => (
          <Press key={leader.criterion} feedback="none" label={`${ratingCriterionLabels[leader.criterion]}: ${leader.gameTitle}`} onPress={() => onSelectStage(leader.month)} className="w-full py-1.5">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text numberOfLines={1} className="min-w-0 shrink text-footnote text-label-2">
                <Text className="text-footnote font-semibold text-label">{ratingCriterionLabels[leader.criterion]}</Text> · {leader.gameTitle}
              </Text>
              <Text className="tabular shrink-0 text-footnote font-semibold text-accent-text">{formatAverageRating(leader.average, scale)}</Text>
            </View>
            <AnimatedBar percent={leader.average * 10} tone="bg-accent" index={index} />
          </Press>
        ))}
      </View>
    </Panel>
  );
}

export function ClubOverview({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  return (
    <View className="gap-4">
      <AfterEntry className="gap-4">
        <HighlightsSection data={data} scale={scale} onSelectStage={onSelectStage} />
        <CriteriaLeadersSection data={data} scale={scale} onSelectStage={onSelectStage} />
      </AfterEntry>
      <AfterEntry>
      <Panel>
        <SectionTitle>{retrospectiveCopy.credits}</SectionTitle>
        <StatGrid>
          {[
            <StatTile key="finishes" label={retrospectiveCopy.finishes} value={formatRetrospectiveCount(data.totalFinishes)} />,
            <StatTile key="hours" label={retrospectiveCopy.estimatedHours} value={`${formatRetrospectiveCount(data.totalEstimatedHours)} h`} />,
            <StatTile key="comments" label={retrospectiveCopy.comments} value={formatRetrospectiveCount(data.totalComments)} />,
            <StatTile key="reactions" label={retrospectiveCopy.reactions} value={formatRetrospectiveCount(data.totalReactions)} />,
          ]}
        </StatGrid>
      </Panel>
      </AfterEntry>
    </View>
  );
}

function PrivateSection({ personal }: { personal: RetrospectivePersonalSummary }) {
  if (!personal.isSelf) {
    return (
      <Panel>
        <SectionTitle>{retrospectiveCopy.privateSection}</SectionTitle>
        <PrivateNotice name={retrospectiveMemberName(personal.profile)} />
      </Panel>
    );
  }
  const rewards = personal.privateRewardsUnlocked ?? [];
  return (
    <Panel>
      <View className="flex-row items-baseline justify-between gap-2">
        <SectionTitle>{retrospectiveCopy.privateSection}</SectionTitle>
        <SelfOnlyBadge />
      </View>
      <StatGrid>
        {[
          <StatTile key="notes" label={retrospectiveCopy.privateNotes} value={formatRetrospectiveCount(personal.privateNotesCount ?? 0)} />,
          <StatTile key="rewards" label={retrospectiveCopy.privateRewards} value={formatRetrospectiveCount(rewards.length)} />,
        ]}
      </StatGrid>
      {rewards.length > 0 ? <Text className="text-subhead text-label-2">{rewards.map((reward) => reward.name).join(', ')}</Text> : null}
    </Panel>
  );
}

export function PersonalOverview({ data, personal, comparison, scale, onSelectStage, onSelectMember, onSelectCompare, onOpenAffinity, onOpenAffinities }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary; comparison: ResolvedRetrospectiveComparison; scale: RatingScale; onSelectStage: (month: string) => void; onSelectMember: (id: string) => void; onSelectCompare: (param: string | null) => void; onOpenAffinity: (affinityMemberId: string) => void; onOpenAffinities: () => void }) {
  const outlier = personal.biggestOutlier;
  const { openGame } = useRetrospectiveNav();
  return (
    <View className="gap-4">
      <Panel>
        <SectionTitle>{retrospectiveCopy.journeyOf}</SectionTitle>
        <MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label={retrospectiveCopy.journeyOf} />
      </Panel>
      <AfterEntry>
        <CompareSection data={data} personal={personal} comparison={comparison} scale={scale} onSelectCompare={onSelectCompare} onSelectStage={onSelectStage} onOpenAffinity={onOpenAffinity} onOpenAffinities={onOpenAffinities} />
      </AfterEntry>
      <AfterEntry className="gap-4">
      <Panel>
        <SectionTitle>{retrospectiveCopy.yearSummary}</SectionTitle>
        <StatGrid>
          {[
            <StatTile key="finished" label={retrospectiveCopy.finished} value={`${personal.finishedCount}/${personal.totalCycles}`} />,
            <StatTile key="streak" label={retrospectiveCopy.longestStreak} value={retrospectiveCopy.streakValue(personal.longestStreak)} />,
            <StatTile key="hours" label={retrospectiveCopy.estimatedHours} value={`${formatRetrospectiveCount(personal.estimatedHours)} h`} />,
            <StatTile key="rating" label={retrospectiveCopy.averageRating} value={personal.averageRating === null ? '–' : formatAverageRating(personal.averageRating, scale)} />,
          ]}
        </StatGrid>
        {personal.gotyPersonalPicks.length > 0 ? (
          <View className="mt-1">
            <Text className="mb-2 text-footnote text-label-2">{retrospectiveCopy.yourGoty}</Text>
            <View className="gap-2">
              {personal.gotyPersonalPicks.slice(0, 6).map((pick) => (
                <View key={pick.categoryName} className="min-w-0 flex-row items-center gap-2.5">
                  <Poster src={pick.imageUrl} title={pick.gameTitle} width={32} radius={6} onPress={pick.gameId ? () => openGame(pick.gameId!) : undefined} />
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-footnote text-label-2">
                      {pick.categoryName}
                    </Text>
                    <Text numberOfLines={1} className="text-footnote font-semibold text-label">
                      {pick.gameTitle}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </Panel>
      {outlier ? (
        <Press feedback="row" label={retrospectiveCopy.outlierTitle} onPress={() => onSelectStage(outlier.month)}>
          <Panel>
            <Text className="text-headline text-label">{retrospectiveCopy.outlierTitle}</Text>
            <Text numberOfLines={1} className="mt-2 text-body text-label">
              {outlier.gameTitle}
            </Text>
            <Text className="mt-0.5 text-subhead text-label-2">
              {retrospectiveCopy.outlierDetail(formatRating(outlier.myRating, scale), formatAverageRating(outlier.clubAverage, scale), outlier.delta > 0 ? '+' : '−', formatAverageRating(Math.abs(outlier.delta), scale))}
            </Text>
          </Panel>
        </Press>
      ) : null}
      </AfterEntry>
      <AfterEntry>
        <PrivateSection personal={personal} />
      </AfterEntry>
    </View>
  );
}

function StageHero({ stage }: { stage: RetrospectiveStage }) {
  const { openGame } = useRetrospectiveNav();
  return (
    <Panel>
      <View className="flex-row items-center gap-4">
        <Poster src={stage.game.image_url} title={stage.game.title} width={80} radius={10} />
        <View className="min-w-0 flex-1">
          <Text className="text-footnote text-label-2">
            {stage.label}
            {stage.status === 'active' ? <Text className="text-footnote text-accent-text">{retrospectiveCopy.inProgressSuffix}</Text> : null}
          </Text>
          <Text display numberOfLines={2} className="mt-0.5 text-title2 text-label">
            {stage.game.title}
          </Text>
          <View className="mt-3 self-start">
            <Button variant="gray" size="sm" title={retrospectiveCopy.viewGame} onPress={() => openGame(stage.game.id)} />
          </View>
        </View>
      </View>
    </Panel>
  );
}

function VoteBlock({ stage }: { stage: RetrospectiveStage }) {
  const choices = voteChoicesByEra[stage.voteEra];
  const total = Math.max(1, choices.reduce((sum, choice) => sum + stage.voteCounts[choice], 0));
  const support = retrospectiveSupportVotes(stage);
  return (
    <Panel>
      <SectionTitle>{retrospectiveCopy.howItArrived}</SectionTitle>
      {stage.voteEra === 'legacy' ? (
        <Text className="text-subhead font-semibold text-label">
          <Text className="tabular text-title2 text-accent-text">{support.count}</Text> {support.noun} de apoio
        </Text>
      ) : (
        <View className="gap-2">
          {bounded(choices, FEW_MAX).map((choice, index) => (
            <View key={choice}>
              <View className="flex-row items-baseline justify-between">
                <Text className="text-footnote font-semibold text-label">{voteChoiceLabels[choice]}</Text>
                <Text className="tabular text-footnote font-semibold text-label-2">{formatRetrospectiveCount(stage.voteCounts[choice])}</Text>
              </View>
              <AnimatedBar percent={(stage.voteCounts[choice] / total) * 100} tone={voteBarTone[choice]} index={index} />
            </View>
          ))}
        </View>
      )}
      {stage.runnerUpTitle ? (
        <Text className="mt-3 text-footnote text-label-2">
          {retrospectiveCopy.runnerUp} <Text className="text-footnote text-label">{stage.runnerUpTitle}</Text>
        </Text>
      ) : null}
    </Panel>
  );
}

function PlayersBlock({ stage, scale, onOpenMember }: { stage: RetrospectiveStage; scale: RatingScale; onOpenMember: (id: string) => void }) {
  const players = stage.members.filter((member) => member.status !== 'not_started');
  return (
    <Panel>
      <View className="flex-row items-baseline justify-between gap-3">
        <SectionTitle>{retrospectiveCopy.whoPlayed}</SectionTitle>
        <Text className="tabular shrink-0 text-footnote text-label-2">{retrospectiveCopy.finishedOf(stage.finishersCount, stage.memberCount)}</Text>
      </View>
      {players.length ? (
        <View className="flex-row flex-wrap gap-x-5">
          {bounded(players, CLUB_MEMBERS_MAX).map((member) => (
            <Press key={member.profile.id} feedback="none" label={retrospectiveCopy.viewJourneyOf(retrospectiveMemberName(member.profile))} onPress={() => onOpenMember(member.profile.id)} className="min-h-11 flex-row items-center gap-2 rounded-button">
              <Avatar src={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} size={28} />
              <Text numberOfLines={1} className="max-w-24 text-subhead text-label">
                {retrospectiveMemberName(member.profile)}
              </Text>
              {member.status === 'finished' ? <Icon name="circle-check" size={14} color="sys-green" /> : <Text className="text-footnote text-label-2">{progressStatusLabels.started}</Text>}
              {member.rating !== null ? (
                <View className="flex-row items-center gap-0.5">
                  <Icon name="star" size={12} color="rating-star" fill />
                  <Text className="tabular text-subhead text-label-2">{formatRating(member.rating, scale)}</Text>
                </View>
              ) : null}
              {member.favorite ? <Icon name="heart" size={12} color="sys-pink" fill /> : null}
            </Press>
          ))}
        </View>
      ) : (
        <Text className="text-subhead text-label-2">{retrospectiveCopy.nobodyPlayed}</Text>
      )}
    </Panel>
  );
}

function CriteriaBlock({ stage, personalDetails, personalName, scale }: { stage: RetrospectiveStage; personalDetails: RatingDetails | null; personalName: string | null; scale: RatingScale }) {
  const hasClub = retrospectiveRatingCriteria.some((criterion) => stage.criteriaAverages[criterion] !== undefined);
  const hasPersonal = Boolean(personalDetails && retrospectiveRatingCriteria.some((criterion) => personalDetails[criterion] != null));
  return (
    <Panel>
      <SectionTitle>{retrospectiveCopy.criteria}</SectionTitle>
      {hasClub || hasPersonal ? (
        <>
          {personalName && hasPersonal ? (
            <View className="mb-2 flex-row gap-3">
              <View className="flex-row items-center gap-1">
                <View className="size-2 rounded-full bg-accent" />
                <Text className="text-footnote text-label-2">{personalName}</Text>
              </View>
              <View className="flex-row items-center gap-1">
                <View className="size-2 rounded-full bg-label-3" />
                <Text className="text-footnote text-label-2">{retrospectiveCopy.club}</Text>
              </View>
            </View>
          ) : null}
          <View className="gap-2.5">
            {bounded(retrospectiveRatingCriteria, FEW_MAX).map((criterion, index) => {
              const club = stage.criteriaAverages[criterion];
              const mine = personalDetails?.[criterion] ?? undefined;
              return (
                <View key={criterion}>
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text className="text-footnote font-semibold text-label">{ratingCriterionLabels[criterion]}</Text>
                    <Text className="tabular text-footnote font-semibold text-label-2">
                      {mine !== undefined ? <Text className="text-footnote font-semibold text-accent-text">{formatRating(mine, scale)}</Text> : null}
                      {mine !== undefined && club !== undefined ? ' · ' : ''}
                      {club !== undefined ? formatAverageRating(club, scale) : ''}
                    </Text>
                  </View>
                  {mine !== undefined ? <AnimatedBar percent={mine * 10} tone="bg-accent" index={index} /> : null}
                  {club !== undefined ? <AnimatedBar percent={club * 10} tone="bg-label-3" index={index} /> : null}
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <Text className="text-subhead text-label-2">{retrospectiveCopy.nobodyDetailed}</Text>
      )}
    </Panel>
  );
}

function TimelineBlock({ stage }: { stage: RetrospectiveStage }) {
  return (
    <Panel>
      <SectionTitle>{retrospectiveCopy.discussion}</SectionTitle>
      <View className="flex-row gap-2.5">
        <View className="flex-1">
          <StatTile label={retrospectiveCopy.comments} value={formatRetrospectiveCount(stage.commentsCount)} />
        </View>
        <View className="flex-1">
          <StatTile label={retrospectiveCopy.reactions} value={formatRetrospectiveCount(stage.reactionsCount)} />
        </View>
        <View className="flex-1">
          <StatTile label={retrospectiveCopy.mostUsed} value={stage.topReaction ? `${stage.topReaction.emoji} ${stage.topReaction.count}` : '–'} />
        </View>
      </View>
      {stage.reward ? (
        <View className="mt-4 border-t-hairline border-separator pt-4">
          <Text className="text-body font-semibold text-label">{stage.reward.name}</Text>
          {stage.reward.description ? <Text className="mt-0.5 text-subhead text-label-2">{stage.reward.description}</Text> : null}
        </View>
      ) : null}
    </Panel>
  );
}

function PassageRow({ label, children, last }: { label: ReactNode; children: ReactNode; last?: boolean }) {
  return (
    <View className={`flex-row items-baseline justify-between gap-4 py-2.5 ${last ? '' : 'border-b-hairline border-separator'}`}>
      <View className="min-w-0 shrink">{typeof label === 'string' ? <Text numberOfLines={1} className="text-subhead text-label-2">{label}</Text> : label}</View>
      <View className="min-w-0 flex-1 items-end">{typeof children === 'string' ? <Text className="tabular text-right text-subhead text-label">{children}</Text> : children}</View>
    </View>
  );
}

function PersonalStageBlock({ stage, personal, comparison, scale }: { stage: RetrospectiveStage; personal: RetrospectivePersonalSummary; comparison: ResolvedRetrospectiveComparison; scale: RatingScale }) {
  const compare = retrospectiveComparisonMember(comparison);
  const mine = personal.stages.find((item) => item.month === stage.month);
  const theirs = compare?.stages.find((item) => item.month === stage.month) ?? null;
  const name = retrospectiveMemberName(personal.profile);
  const rows: Array<{ key: string; label: ReactNode; value: ReactNode }> = [
    { key: 'progress', label: retrospectiveCopy.progress, value: progressStatusLabels[mine?.status ?? 'not_started'] },
    { key: 'rating', label: retrospectiveCopy.rating, value: mine?.rating == null ? '–' : formatRating(mine.rating, scale) },
  ];
  if (mine?.clubAverageRating != null) rows.push({ key: 'club-rating', label: retrospectiveCopy.clubRating, value: formatAverageRating(mine.clubAverageRating, scale) });
  rows.push({
    key: 'vote',
    label: retrospectiveCopy.vote,
    value: `${mine?.myVote ? voteChoiceLabels[mine.myVote] : retrospectiveCopy.noVote}${mine?.myVote === 'would_not_play' ? ` · ${voteReasonLabel(mine.myVoteReason)}` : ''}`,
  });
  if (comparison.kind === 'club') rows.push({ key: 'club', label: retrospectiveCopy.club, value: retrospectiveCopy.finishedOf(stage.finishersCount, stage.memberCount) });
  if (compare) rows.push({ key: 'compare', label: retrospectiveMemberName(compare.profile), value: `${progressStatusLabels[theirs?.status ?? 'not_started']} · ${theirs?.rating == null ? '–' : formatRating(theirs.rating, scale)}` });
  if (personal.isSelf) {
    rows.push({
      key: 'notes',
      label: (
        <View className="flex-row items-center gap-2">
          <Text className="text-subhead text-label-2">{retrospectiveCopy.notes}</Text>
          <SelfOnlyBadge />
        </View>
      ),
      value: formatRetrospectiveCount(mine?.notesCount ?? 0),
    });
  }
  return (
    <Panel>
      <View className="mb-3 flex-row items-center gap-2.5">
        <Avatar src={personal.profile.avatar_url} crop={personal.profile.avatar_crop} name={personal.profile.name} size={32} />
        <Text numberOfLines={1} className="min-w-0 flex-1 text-subhead font-semibold text-label">
          {personal.isSelf ? retrospectiveCopy.yourPassage : retrospectiveCopy.passageOf(name)}
        </Text>
      </View>
      {bounded(rows, FEW_MAX).map((row, index) => (
        <PassageRow key={row.key} label={row.label} last={index === rows.length - 1}>
          {row.value}
        </PassageRow>
      ))}
      {!personal.isSelf ? (
        <View className="mt-3">
          <PrivateNotice name={name} />
        </View>
      ) : null}
    </Panel>
  );
}

export function StageDetail({ stage, scope, personal, comparison, scale, onBack, onOpenMember }: { stage: RetrospectiveStage; scope: RetrospectiveScope; personal: RetrospectivePersonalSummary | null; comparison: ResolvedRetrospectiveComparison; scale: RatingScale; onBack: () => void; onOpenMember: (id: string) => void }) {
  const isPersonal = scope === 'personal' && personal;
  const personalDetails = isPersonal ? personal.stages.find((item) => item.month === stage.month)?.ratingDetails ?? null : null;
  return (
    <View className="gap-4 px-4 pb-6 pt-2">
      <StageHero stage={stage} />
      {stage.gameChange ? (
        <Notice tone="info" title={retrospectiveCopy.gameChange}>
          {retrospectiveCopy.gameChangeFrom(stage.gameChange.previousTitle)}
        </Notice>
      ) : null}
      {isPersonal ? <PersonalStageBlock stage={stage} personal={personal} comparison={comparison} scale={scale} /> : null}
      <VoteBlock stage={stage} />
      <PlayersBlock stage={stage} scale={scale} onOpenMember={onOpenMember} />
      <CriteriaBlock stage={stage} personalDetails={personalDetails} personalName={isPersonal ? retrospectiveMemberName(personal.profile) : null} scale={scale} />
      <TimelineBlock stage={stage} />
      <Button variant="gray" icon="arrow-left" title={retrospectiveCopy.backToYear} onPress={onBack} />
    </View>
  );
}

