import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Polyline, Rect } from 'react-native-svg';
import {
  formatClosingScore,
  formatRating,
  monthClosingHighlightText,
  monthClosingLabels,
  monthClosingNextText,
  monthClosingResult,
  monthClosingStillPlayingText,
  monthClosingSubtitle,
  monthStoryMilestoneText,
  type MonthClosing,
  type MonthStoryMilestone,
  type MonthStoryMilestoneKind,
  gameHref,
} from '@clube-do-jogo/domain';
import { useMonthClosing } from '@clube-do-jogo/client';
import { go } from '@/lib/nav';
import { useRatingScale } from '@/lib/rating-scale';
import { useColor } from '@/theme';
import { Icon, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Card } from '@/ui/list';
import { Skeleton } from '@/ui/feedback';
import { Avatar, Poster } from '@/ui/media';
import { bounded, CLUB_MEMBERS_MAX, MONTH_DAYS_MAX } from '@/ui/bounded';

const milestoneIcon: Readonly<Record<MonthStoryMilestoneKind, IconName>> = {
  first_finish: 'flag',
  discussion_peak: 'message-circle',
  closed: 'lock',
};

function Cover({ closing, width }: { closing: Pick<MonthClosing, 'game'>; width: number }) {
  return <Poster src={closing.game.image_url} title={closing.game.title} width={width} onPress={() => go(gameHref(closing.game))} />;
}

export function MonthClosingPost({ month, slug }: { month: string; slug: string }) {
  const query = useMonthClosing(month);
  const closing = query.data;
  const [scale] = useRatingScale();
  if (query.isPending) return <Skeleton className="h-[280px] w-full rounded-card" />;
  if (!closing) return null;
  return (
    <Card className="p-4">
      <View className="flex-row items-center gap-4">
        <Cover closing={closing} width={56} />
        <View className="min-w-0 flex-1">
          <Text heading="subheading" className="text-headline">
            {closing.monthName} fechou
          </Text>
          <Text numberOfLines={1} className="mt-0.5 text-subhead text-label-2">
            {closing.game.title}
          </Text>
        </View>
      </View>
      <Text className="mt-4 text-body">
        {monthClosingResult(closing, scale)}
        {closing.highlight ? ` ${monthClosingHighlightText(closing.highlight)}` : ''}
      </Text>
      {closing.finishers.length > 0 ? (
        <View accessibilityLabel="Notas de quem terminou" className="mt-3 flex-row flex-wrap gap-x-4 gap-y-2">
          {bounded(closing.finishers, CLUB_MEMBERS_MAX).map((finisher) => (
            <View key={finisher.profile.id} className="flex-row items-center gap-1.5">
              <Avatar src={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} size={24} />
              <Text className="text-footnote font-semibold tabular text-label-2">
                {finisher.rating === null ? monthClosingLabels.noRatings : formatRating(finisher.rating, scale)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {closing.stillPlaying.length > 0 ? <Text className="mt-3 text-footnote text-label-2">{monthClosingStillPlayingText(closing.stillPlaying)}</Text> : null}
      {closing.next ? <Text className="mt-3 text-subhead text-label-2">{monthClosingNextText(closing.next)}</Text> : null}
      <View className="mt-4 self-start">
        <Button size="sm" title={monthClosingLabels.openShelf} icon="arrow-right" onPress={() => go(`/c/${slug}?aba=estante&mes=${closing.month}`)} />
      </View>
    </Card>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View className="min-w-0 flex-1">
      <Text className="text-title3 font-bold tabular">{value}</Text>
      <Text className="text-caption2 text-label-2">{label}</Text>
    </View>
  );
}

export function MonthBackCover({ closing, slug }: { closing: MonthClosing; slug: string }) {
  const [scale] = useRatingScale();
  const ring = useColor('label');
  return (
    <View accessibilityLabel={`Contracapa de ${closing.label}`} className="p-1">
      <View className="flex-row gap-4">
        <Cover closing={closing} width={104} />
        <View className="min-w-0 flex-1">
          <Text className="text-footnote text-label-2">{monthClosingSubtitle(closing)}</Text>
          <Text accessibilityRole="header" display className="mt-0.5 text-title2">
            {closing.game.title}
          </Text>
          <View className="mt-3 flex-row gap-2">
            <Stat value={closing.averageRating === null ? '–' : formatClosingScore(closing.averageRating, scale)} label={monthClosingLabels.clubRating} />
            <Stat value={`${closing.finishers.length}/${closing.memberCount}`} label={monthClosingLabels.finished} />
            <Stat value={closing.game.duration_hours ? `${closing.game.duration_hours} h` : '–'} label={monthClosingLabels.duration} />
          </View>
          {closing.finishers.length > 0 ? (
            <View accessibilityLabel="Quem terminou" className="mt-3 flex-row">
              {bounded(closing.finishers, CLUB_MEMBERS_MAX).map((finisher, index) => (
                <View key={finisher.profile.id} className="size-7 overflow-hidden rounded-full" style={{ marginLeft: index ? -8 : 0 }}>
                  <Avatar src={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} size={28} />
                  <View pointerEvents="none" className="absolute inset-0 rounded-full" style={{ borderWidth: 2, borderColor: ring }} />
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
      {closing.highlight ? (
        <View className="mt-5 border-t-hairline border-separator pt-4">
          <View className="max-w-full self-start rounded-[18px] bg-fill-3 px-4 py-3">
            <Text className="text-body">{closing.highlight.body}</Text>
          </View>
          <View className="mt-2 flex-row items-center gap-2">
            {closing.highlight.profile ? (
              <Avatar src={closing.highlight.profile.avatar_url} crop={closing.highlight.profile.avatar_crop} name={closing.highlight.profile.name} size={24} />
            ) : null}
            <Text className="min-w-0 flex-1 text-footnote text-label-2">
              {closing.highlight.profile?.name ?? 'Membro'}, {monthClosingLabels.highlight}
            </Text>
            <View className="shrink-0 rounded-button bg-fill-3 px-2.5 py-1">
              <Text className="text-footnote tabular">
                {closing.highlight.emoji} {closing.highlight.count}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
      <View className="mt-4 self-start">
        <Button variant="gray" size="sm" icon="message-circle" title={`Ver a discussão de ${closing.monthName.toLowerCase()}`} onPress={() => go(`/c/${slug}/ciclos/${closing.month}`)} />
      </View>
    </View>
  );
}

const CHART_HEIGHT = 140;
const CHART_PAD = 14;
const MARK_ROOM = 22;

function groupMilestones(milestones: readonly MonthStoryMilestone[]) {
  const groups = new Map<number, MonthStoryMilestone[]>();
  for (const milestone of milestones) {
    const current = groups.get(milestone.dayIndex);
    if (current) current.push(milestone);
    else groups.set(milestone.dayIndex, [milestone]);
  }
  return [...groups.entries()];
}

export function MonthStoryTimeline({ closing }: { closing: MonthClosing }) {
  const [scale] = useRatingScale();
  const [width, setWidth] = useState(0);
  const [accent, green, mark] = [useColor('accent'), useColor('sys-green'), useColor('label-3')];
  const { story } = closing;
  const last = Math.max(1, story.days.length - 1);
  const x = (index: number) => CHART_PAD + (index * (width - CHART_PAD * 2)) / last;
  const base = CHART_HEIGHT - CHART_PAD;
  const room = base - MARK_ROOM;
  const playingY = (value: number) => base - (value / Math.max(1, story.peakPlaying)) * room;
  const barHeight = (value: number) => (value / Math.max(1, story.peakComments)) * room * 0.7;
  const barWidth = Math.max(3, Math.min(12, (width - CHART_PAD * 2) / Math.max(1, story.days.length) - 3));
  const grouped = groupMilestones(story.milestones);
  return (
    <View accessibilityLabel={`${monthClosingLabels.story}: ${closing.monthName}`} className="mt-5">
      <Text heading="subheading" className="text-headline">
        Como foi {closing.monthName.toLowerCase()}
      </Text>
      <View className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1">
        <View className="flex-row items-center gap-1.5">
          <View className="h-0.5 w-4 rounded-full bg-sys-green" />
          <Text className="text-footnote text-label-2">{monthClosingLabels.playingLegend}</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="size-2.5 rounded-sm bg-accent opacity-50" />
          <Text className="text-footnote text-label-2">{monthClosingLabels.commentsLegend}</Text>
        </View>
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`De ${story.firstDayLabel} a ${story.lastDayLabel}: até ${story.peakPlaying} jogando ao mesmo tempo e até ${story.peakComments} comentários num dia.`}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        className="mt-2 w-full"
        style={{ height: CHART_HEIGHT }}
      >
        {width ? (
          <>
            <Svg width={width} height={CHART_HEIGHT}>
              {bounded(story.days, MONTH_DAYS_MAX).map((day, index) =>
                day.comments > 0 ? <Rect key={day.day} x={x(index) - barWidth / 2} y={base - barHeight(day.comments)} width={barWidth} height={barHeight(day.comments)} rx={2} fill={accent} fillOpacity={0.45} /> : null,
              )}
              {bounded(grouped, MONTH_DAYS_MAX).map(([dayIndex]) => (
                <Line key={dayIndex} x1={x(dayIndex)} x2={x(dayIndex)} y1={MARK_ROOM - 4} y2={base} stroke={mark} strokeOpacity={0.5} strokeDasharray="3 3" />
              ))}
              <Polyline points={bounded(story.days, MONTH_DAYS_MAX).map((day, index) => `${x(index)},${playingY(day.playing)}`).join(' ')} fill="none" stroke={green} strokeWidth={2.5} strokeLinejoin="round" />
            </Svg>
            {bounded(grouped, MONTH_DAYS_MAX).map(([dayIndex, items]) => (
              <View key={dayIndex} pointerEvents="none" className="absolute top-0 flex-row gap-0.5" style={{ left: x(dayIndex), transform: [{ translateX: '-50%' }] }}>
                {bounded(items, CLUB_MEMBERS_MAX).map((item) => (
                  <Icon key={item.kind} name={milestoneIcon[item.kind]} size={14} color="label-2" />
                ))}
              </View>
            ))}
          </>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text className="text-footnote tabular text-label-3">{story.firstDayLabel}</Text>
        <Text className="text-footnote tabular text-label-3">{story.lastDayLabel}</Text>
      </View>
      <View className="mt-3">
        {bounded(story.milestones, CLUB_MEMBERS_MAX).map((milestone) => (
          <View key={milestone.kind} className="flex-row items-start gap-3 border-t-hairline border-separator py-2.5">
            <Text className="w-12 shrink-0 pt-0.5 text-footnote tabular text-label-3">{milestone.dayLabel}</Text>
            {milestone.profile ? (
              <Avatar src={milestone.profile.avatar_url} crop={milestone.profile.avatar_crop} name={milestone.profile.name} size={24} />
            ) : (
              <View className="size-6 shrink-0 items-center justify-center">
                <Icon name={milestoneIcon[milestone.kind]} size={14} color="label-2" />
              </View>
            )}
            <Text className="min-w-0 flex-1 text-subhead text-label-2">{monthStoryMilestoneText(milestone, closing, scale)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function MonthClosingSkeleton() {
  return (
    <View className="gap-4">
      <Skeleton className="h-[300px] w-full rounded-card" />
      <Skeleton className="h-[370px] w-full rounded-card" />
    </View>
  );
}
