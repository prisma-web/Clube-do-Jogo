import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import {
  formatAverageRating,
  formatRating,
  formatRetrospectiveCount,
  formatRetrospectiveDecimal,
  formatRetrospectiveSignedRating,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveAffinityRoleLabels,
  retrospectiveCopy,
  retrospectiveMemberName,
  retrospectiveRatingCriteria,
  retrospectiveRatingOrDash,
  retrospectiveSelfLabel,
  RETROSPECTIVE_AFFINITY_EXPLANATION,
  RETROSPECTIVE_CLUB_COMPARE_PARAM,
  RETROSPECTIVE_STILL_CLOSE_PERCENT,
  type ProgressStatus,
  type RatingScale,
  type ResolvedRetrospectiveComparison,
  type RetrospectiveAffinity,
  type RetrospectiveClubComparison,
  type RetrospectiveMemberComparison,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Disclosure } from '@/ui/disclosure';
import { Card } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { AnimatedBar, GameRowButton, MemberPicker, SectionTitle } from './shared';
import { bounded, CLUB_MEMBERS_MAX, FEW_MAX } from '@/ui/bounded';

function statusInk(status: ProgressStatus): string {
  if (status === 'finished') return 'text-sys-green';
  if (status === 'started') return 'text-sys-orange';
  return 'text-label-2';
}

function AffinityNumbers({ affinity, scale }: { affinity: RetrospectiveAffinity; scale: RatingScale }) {
  return (
    <View>
      <Text className="text-subhead font-semibold text-label">
        <Text className="tabular text-title3 text-accent-text">{affinity.affinityPercent}%</Text> {retrospectiveCopy.affinityPercent}
      </Text>
      <Text className="text-footnote text-label-2">{retrospectiveCopy.affinityCommon(affinity.commonGames, formatAverageRating(affinity.meanDelta, scale))}</Text>
    </View>
  );
}

function SeeCommonGames() {
  return (
    <View className="mt-1.5 flex-row items-center gap-1">
      <Text className="text-footnote font-semibold text-accent-text">{retrospectiveCopy.seeCommonGames}</Text>
      <Icon name="chevron-right" size={14} color="accent-text" />
    </View>
  );
}

function AffinityCard({ role, affinity, scale, onOpen }: { role: 'closest' | 'furthest'; affinity: RetrospectiveAffinity; scale: RatingScale; onOpen: () => void }) {
  return (
    <Press feedback="row" label={`${retrospectiveAffinityRoleLabels[role]}: ${retrospectiveMemberName(affinity.profile)}`} onPress={onOpen} className="min-w-0 flex-row items-start gap-3 rounded-control py-2">
      <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} size={40} />
      <View className="min-w-0 flex-1">
        <Text className="text-footnote text-label-2">{retrospectiveAffinityRoleLabels[role]}</Text>
        <Text numberOfLines={1} className="text-subhead font-semibold text-label">
          {retrospectiveMemberName(affinity.profile)}
        </Text>
        <AffinityNumbers affinity={affinity} scale={scale} />
        {role === 'furthest' && affinity.affinityPercent >= RETROSPECTIVE_STILL_CLOSE_PERCENT ? <Text className="mt-1 text-footnote text-sys-green">{retrospectiveCopy.stillClose}</Text> : null}
        <SeeCommonGames />
      </View>
    </Press>
  );
}

export function AffinityDetail({ personal, affinity, scale, onCompare, onSelectStage }: { personal: RetrospectivePersonalSummary; affinity: RetrospectiveAffinity; scale: RatingScale; onCompare: () => void; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const right = retrospectiveMemberName(affinity.profile);
  return (
    <View className="px-4 pb-6 pt-2">
      <AffinityNumbers affinity={affinity} scale={scale} />
      <Text className="mt-2 text-footnote text-label-2">{RETROSPECTIVE_AFFINITY_EXPLANATION}</Text>
      <View className="mt-4 flex-row items-end gap-2 pr-6">
        <Text className="min-w-0 flex-1 text-footnote text-label-2">{retrospectiveCopy.game}</Text>
        <Text numberOfLines={1} className="w-12 text-right text-footnote text-accent-text">
          {left}
        </Text>
        <Text numberOfLines={1} className="w-12 text-right text-footnote text-label-2">
          {right}
        </Text>
        <Text numberOfLines={1} className="w-[3.25rem] text-right text-footnote text-label-2">
          {retrospectiveCopy.difference}
        </Text>
      </View>
      <View className="mt-1.5 gap-2">
        {bounded(affinity.sharedGames, FEW_MAX).map((game) => (
          <GameRowButton key={`${game.month}-${game.gameId}`} month={game.month} gameId={game.gameId} title={game.gameTitle} coverUrl={game.coverUrl} onPress={() => onSelectStage(game.month)}>
            <View className="shrink-0 flex-row gap-2">
              <Text className="tabular w-12 text-right text-footnote font-semibold text-accent-text">{formatRating(game.leftRating, scale)}</Text>
              <Text className="tabular w-12 text-right text-footnote font-semibold text-label">{formatRating(game.rightRating, scale)}</Text>
              <Text className={`tabular w-[3.25rem] text-right text-footnote font-semibold ${game.absDelta === 0 ? 'text-sys-green' : 'text-label-2'}`}>
                {game.absDelta === 0 ? retrospectiveCopy.equal : formatRetrospectiveSignedRating(game.delta, scale)}
              </Text>
            </View>
          </GameRowButton>
        ))}
      </View>
      <View className="mt-4">
        <Button block title={retrospectiveCopy.compareOnMap} onPress={onCompare} />
      </View>
    </View>
  );
}

export function AllAffinities({ affinities, scale, onOpen }: { affinities: RetrospectiveAffinity[]; scale: RatingScale; onOpen: (affinity: RetrospectiveAffinity) => void }) {
  return (
    <View className="px-4 pb-6 pt-2">
      <Text className="mb-3 text-footnote text-label-2">{RETROSPECTIVE_AFFINITY_EXPLANATION}</Text>
      {bounded(affinities, CLUB_MEMBERS_MAX).map((affinity, index) => (
        <Press key={affinity.profile.id} feedback="row" label={retrospectiveMemberName(affinity.profile)} onPress={() => onOpen(affinity)} className="w-full min-w-0 flex-row items-center gap-3 rounded-control py-2">
          <Text className="tabular w-5 text-center text-footnote font-semibold text-label-3">{index + 1}</Text>
          <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} size={36} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-subhead font-semibold text-label">
              {retrospectiveMemberName(affinity.profile)}
            </Text>
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {retrospectiveCopy.affinityShort(affinity.commonGames, formatAverageRating(affinity.meanDelta, scale))}
            </Text>
          </View>
          <Text className="tabular shrink-0 text-headline font-semibold text-accent-text">{affinity.affinityPercent}%</Text>
          <Icon name="chevron-right" size={16} color="label-3" />
        </Press>
      ))}
    </View>
  );
}

function ComparisonTable({ leftLabel, rightLabel, rows }: { leftLabel: string; rightLabel: string; rows: Array<{ label: string; left: string; right: string; note?: string }> }) {
  return (
    <View>
      <View className="flex-row gap-2 pb-2">
        <View style={{ width: '38%' }} />
        <Text numberOfLines={1} className="min-w-0 flex-1 text-right text-caption font-semibold text-accent-text">
          {leftLabel}
        </Text>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-right text-caption font-semibold text-label-2">
          {rightLabel}
        </Text>
      </View>
      {bounded(rows, FEW_MAX).map((row) => (
        <View key={row.label} className="flex-row gap-2 border-t-hairline border-separator py-2">
          <View style={{ width: '38%' }}>
            <Text className="text-footnote font-semibold text-label-2">{row.label}</Text>
            {row.note ? <Text className="mt-0.5 text-footnote text-label-3">{row.note}</Text> : null}
          </View>
          <Text className="tabular min-w-0 flex-1 text-right text-footnote font-semibold text-label">{row.left}</Text>
          <Text className="tabular min-w-0 flex-1 text-right text-footnote text-label-2">{row.right}</Text>
        </View>
      ))}
    </View>
  );
}

function GameByGame({ count, children }: { count: number; children: ReactNode }) {
  return (
    <Disclosure summary={retrospectiveCopy.gameByGame(count)} className="mt-4" triggerClassName="min-h-11">
      <View className="px-2">{children}</View>
    </Disclosure>
  );
}

function Legend({ left }: { left: string }) {
  return (
    <View className="mb-2 flex-row gap-3">
      <View className="flex-row items-center gap-1">
        <View className="size-2 rounded-full bg-accent" />
        <Text className="text-footnote text-label-2">{left}</Text>
      </View>
      <View className="flex-row items-center gap-1">
        <View className="size-2 rounded-full bg-label-3" />
        <Text className="text-footnote text-label-2">{retrospectiveCopy.club}</Text>
      </View>
    </View>
  );
}

function ClubComparisonBlock({ personal, club, scale, onSelectStage }: { personal: RetrospectivePersonalSummary; club: RetrospectiveClubComparison; scale: RatingScale; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const criteria = retrospectiveRatingCriteria.filter((criterion) => personal.criteriaAverages[criterion] !== undefined || club.clubCriteriaAverages[criterion] !== undefined);
  return (
    <View className="mt-5 border-t-hairline border-separator pt-4">
      <Text className="text-subhead font-semibold text-label">{retrospectiveCopy.versusClub(left)}</Text>
      <Text className="mb-3 mt-0.5 text-footnote text-label-2">{retrospectiveCopy.clubAverageNote(club.memberCount)}</Text>
      <ComparisonTable
        leftLabel={left}
        rightLabel={retrospectiveCopy.club}
        rows={[
          { label: retrospectiveCopy.finishedGames, left: formatRetrospectiveCount(personal.finishedCount), right: formatRetrospectiveDecimal(club.clubAvgFinished), note: retrospectiveCopy.finishesRank(club.finishesRank, club.memberCount) },
          { label: retrospectiveCopy.estimatedHours, left: `${formatRetrospectiveCount(personal.estimatedHours)} h`, right: `${formatRetrospectiveDecimal(club.clubAvgHours)} h` },
          {
            label: retrospectiveCopy.averageRating,
            left: retrospectiveRatingOrDash(personal.averageRating, scale),
            right: retrospectiveRatingOrDash(club.clubAverageRating, scale),
            note: club.ratingDelta === null ? undefined : club.ratingDelta === 0 ? retrospectiveCopy.equalToClub : retrospectiveCopy.versusClubDelta(formatRetrospectiveSignedRating(club.ratingDelta, scale)),
          },
          { label: retrospectiveCopy.comments, left: formatRetrospectiveCount(personal.commentsCount), right: formatRetrospectiveDecimal(club.clubAvgComments) },
        ]}
      />
      {criteria.length > 0 ? (
        <View className="mt-4">
          <Legend left={left} />
          <View className="gap-2.5">
            {bounded(criteria, FEW_MAX).map((criterion, index) => {
              const mine = personal.criteriaAverages[criterion];
              const theirs = club.clubCriteriaAverages[criterion];
              return (
                <View key={criterion}>
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text className="text-footnote font-semibold text-label">{ratingCriterionLabels[criterion]}</Text>
                    <Text className="tabular text-footnote font-semibold">
                      <Text className="text-footnote font-semibold text-accent-text">{mine === undefined ? '–' : formatAverageRating(mine, scale)}</Text>
                      <Text className="text-footnote text-label-3"> · </Text>
                      <Text className="text-footnote font-semibold text-label-2">{theirs === undefined ? '–' : formatAverageRating(theirs, scale)}</Text>
                    </Text>
                  </View>
                  {mine !== undefined ? <AnimatedBar percent={mine * 10} tone="bg-accent" index={index} /> : null}
                  {theirs !== undefined ? <AnimatedBar percent={theirs * 10} tone="bg-label-3" index={index} /> : null}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      <GameByGame count={club.stageComparisons.length}>
        {bounded(club.stageComparisons, FEW_MAX).map((stage) => (
          <GameRowButton key={`${stage.month}-${stage.gameId}`} month={stage.month} gameId={stage.gameId} title={stage.gameTitle} coverUrl={stage.coverUrl} onPress={() => onSelectStage(stage.month)}>
            <View className="shrink-0 items-end">
              <Text className={`text-footnote ${statusInk(stage.myStatus)}`}>
                {progressStatusLabels[stage.myStatus]} · <Text className="tabular text-footnote font-semibold text-accent-text">{retrospectiveRatingOrDash(stage.myRating, scale)}</Text>
              </Text>
              <Text className="text-footnote text-label-2">
                {retrospectiveCopy.club} <Text className="tabular text-footnote font-semibold text-label">{retrospectiveRatingOrDash(stage.clubAverageRating, scale)}</Text>
              </Text>
              <Text className="tabular text-footnote text-label-2">{retrospectiveCopy.finishedOf(stage.clubFinishersCount, stage.clubMemberCount)}</Text>
            </View>
          </GameRowButton>
        ))}
      </GameByGame>
    </View>
  );
}

function MemberComparisonBlock({ personal, member, result, scale, onOpenAffinity, onSelectStage }: { personal: RetrospectivePersonalSummary; member: RetrospectivePersonalSummary; result: RetrospectiveMemberComparison; scale: RatingScale; onOpenAffinity: (memberId: string) => void; onSelectStage: (month: string) => void }) {
  const left = retrospectiveSelfLabel(personal);
  const right = retrospectiveMemberName(member.profile);
  const affinity = result.affinity;
  const counts = [
    { label: retrospectiveCopy.onlyLabel(left), value: result.leftOnlyFinishedCount },
    { label: retrospectiveCopy.finishedInCommon, value: result.bothFinishedCount },
    { label: retrospectiveCopy.onlyLabel(right), value: result.rightOnlyFinishedCount },
  ];
  return (
    <View className="mt-3 gap-3">
      {affinity ? (
        <Press feedback="none" label={retrospectiveCopy.seeCommonGames} onPress={() => onOpenAffinity(affinity.profile.id)} className="w-full">
          <AffinityNumbers affinity={affinity} scale={scale} />
          <SeeCommonGames />
        </Press>
      ) : (
        <Text className="text-subhead text-label-2">{retrospectiveCopy.affinityMissing(left, right)}</Text>
      )}
      <View>
        <ComparisonTable
          leftLabel={left}
          rightLabel={right}
          rows={[
            { label: retrospectiveCopy.finished, left: formatRetrospectiveCount(personal.finishedCount), right: formatRetrospectiveCount(member.finishedCount) },
            { label: retrospectiveCopy.estimatedHours, left: `${formatRetrospectiveCount(personal.estimatedHours)} h`, right: `${formatRetrospectiveCount(member.estimatedHours)} h` },
            { label: retrospectiveCopy.averageRating, left: retrospectiveRatingOrDash(personal.averageRating, scale), right: retrospectiveRatingOrDash(member.averageRating, scale) },
            { label: retrospectiveCopy.comments, left: formatRetrospectiveCount(personal.commentsCount), right: formatRetrospectiveCount(member.commentsCount) },
          ]}
        />
        <View className="mt-3 flex-row gap-2">
          {bounded(counts, FEW_MAX).map((item) => (
            <View key={item.label} className="min-w-0 flex-1 items-center">
              <Text className="tabular text-headline text-label">{formatRetrospectiveCount(item.value)}</Text>
              <Text className="text-center text-footnote text-label-2">{item.label}</Text>
            </View>
          ))}
        </View>
        <GameByGame count={result.stageComparisons.length}>
          {bounded(result.stageComparisons, FEW_MAX).map((stage) => (
            <GameRowButton key={`${stage.month}-${stage.gameId}`} month={stage.month} gameId={stage.gameId} title={stage.gameTitle} coverUrl={stage.coverUrl} onPress={() => onSelectStage(stage.month)}>
              <View className="shrink-0 items-end">
                <Text className={`text-footnote ${statusInk(stage.leftStatus)}`}>
                  <Text className="text-footnote text-accent-text">{left}</Text> · {progressStatusLabels[stage.leftStatus]} · <Text className="tabular text-footnote font-semibold text-accent-text">{retrospectiveRatingOrDash(stage.leftRating, scale)}</Text>
                </Text>
                <Text className={`text-footnote ${statusInk(stage.rightStatus)}`}>
                  <Text className="text-footnote text-label-2">{right}</Text> · {progressStatusLabels[stage.rightStatus]} · <Text className="tabular text-footnote font-semibold text-label">{retrospectiveRatingOrDash(stage.rightRating, scale)}</Text>
                </Text>
              </View>
            </GameRowButton>
          ))}
        </GameByGame>
      </View>
    </View>
  );
}

export function CompareSection({ data, personal, comparison, scale, onSelectCompare, onSelectStage, onOpenAffinity, onOpenAffinities }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary; comparison: ResolvedRetrospectiveComparison; scale: RatingScale; onSelectCompare: (param: string | null) => void; onSelectStage: (month: string) => void; onOpenAffinity: (memberId: string) => void; onOpenAffinities: () => void }) {
  const others = data.members.filter((member) => member.id !== personal.profile.id);
  const compareMemberId = comparison.kind === 'member' ? comparison.member.profile.id : null;
  const clubActive = comparison.kind === 'club';
  const comparisonKey = comparison.kind === 'member' ? `member-${compareMemberId}` : comparison.kind;
  return (
    <Card className="p-4">
      <SectionTitle>{retrospectiveCopy.compareWith}</SectionTitle>
      <View className="flex-row flex-wrap items-center gap-2">
        <Press
          label={retrospectiveCopy.clubAverage}
          accessibilityState={{ selected: clubActive }}
          onPress={() => onSelectCompare(clubActive ? null : RETROSPECTIVE_CLUB_COMPARE_PARAM)}
          className={`min-h-11 justify-center rounded-button px-4 ${clubActive ? 'bg-accent-soft' : 'bg-fill-3'}`}
        >
          <Text className={`text-subhead ${clubActive ? 'font-semibold text-accent-text' : 'text-label-2'}`}>{retrospectiveCopy.clubAverage}</Text>
        </Press>
        <MemberPicker members={others} selectedId={compareMemberId} onSelect={(id) => onSelectCompare(id === compareMemberId ? null : id)} label={retrospectiveCopy.compareMember} />
        {comparison.kind !== 'none' ? <Button variant="plain" size="sm" title={retrospectiveCopy.clear} onPress={() => onSelectCompare(null)} /> : null}
      </View>

      <Animated.View key={comparisonKey} entering={FadeIn.duration(timing.open.duration)} exiting={FadeOut.duration(timing.quick.duration)}>
        {comparison.kind === 'club' ? <ClubComparisonBlock personal={personal} club={comparison.club} scale={scale} onSelectStage={onSelectStage} /> : null}
        {comparison.kind === 'member' ? <MemberComparisonBlock personal={personal} member={comparison.member} result={comparison.result} scale={scale} onOpenAffinity={onOpenAffinity} onSelectStage={onSelectStage} /> : null}
      </Animated.View>

      {personal.tasteTwin || personal.tasteNemesis ? (
        <View className="mt-4 gap-y-3 border-t-hairline border-separator pt-4">
          {personal.tasteTwin ? <AffinityCard role="closest" affinity={personal.tasteTwin} scale={scale} onOpen={() => onOpenAffinity(personal.tasteTwin!.profile.id)} /> : null}
          {personal.tasteNemesis ? <AffinityCard role="furthest" affinity={personal.tasteNemesis} scale={scale} onOpen={() => onOpenAffinity(personal.tasteNemesis!.profile.id)} /> : null}
        </View>
      ) : null}
      {personal.affinities.length > 2 ? (
        <View className="-ml-3.5 mt-2 self-start">
          <Button variant="plain" size="sm" title={retrospectiveCopy.allAffinitiesCount(personal.affinities.length)} onPress={onOpenAffinities} />
        </View>
      ) : null}
    </Card>
  );
}
