import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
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
import { Avatar } from '@/components/Avatar';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { useApp } from '@/state/app-provider';
import { useClubCycles } from '@/state/club-queries';
import { useMonthClosing } from '@/state/month-closing-queries';
import { decorInk, decorInkText, decorPanel, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export function openShelf(router: ReturnType<typeof useRouter>, month?: string) {
  router.push({ pathname: '/(app)/estante', params: month ? { mes: month } : {} });
}

export function MonthClosingPost({ month }: { month: string }) {
  const styles = useStyles();
  const router = useRouter();
  const [scale] = useRatingScale();
  const { data: closing } = useMonthClosing(month);
  if (!closing) return null;
  return (
    <View accessibilityLabel={`Fechamento de ${closing.label}`} testID="month-closing-post">
      <View style={styles.divider}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>{closing.monthName} fechou</Text>
        <View style={styles.dividerLine} />
      </View>
      <View style={styles.post}>
        <View style={styles.postHeader}>
          <Image source={{ uri: gameCoverUrl(closing.game.image_url) }} style={styles.postCover} contentFit="cover" />
          <View style={styles.flex}>
            <Text style={styles.postAuthor}>{monthClosingLabels.author}</Text>
            <Text style={styles.muted}>{closing.game.title} terminou em {closing.monthName.toLowerCase()}</Text>
          </View>
        </View>
        <Text style={styles.body}>{monthClosingResult(closing, scale)}{closing.highlight ? ` ${monthClosingHighlightText(closing.highlight)}` : ''}</Text>
        {closing.finishers.length || closing.stillPlaying.length ? (
          <View style={styles.chips}>
            {closing.finishers.map(finisher => (
              <View key={finisher.profile.id} style={styles.chip}>
                <Avatar uri={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} size={20} />
                <Text style={styles.chipText}>{finisher.rating === null ? monthClosingLabels.noRatings : formatClosingScore(finisher.rating, scale)}</Text>
              </View>
            ))}
            {closing.stillPlaying.length ? <View style={[styles.chip, styles.chipPlain]}><Text style={styles.chipMuted}>{monthClosingStillPlayingText(closing.stillPlaying)}</Text></View> : null}
          </View>
        ) : null}
        {closing.next ? <Text style={styles.body}>{monthClosingNextText(closing.next)}</Text> : null}
        <Pressable onPress={() => openShelf(router, closing.month)} accessibilityRole="button" accessibilityLabel={monthClosingLabels.openShelf} testID="month-closing-open-shelf" style={styles.cta}>
          <Text style={styles.ctaText}>{monthClosingLabels.openShelf}</Text>
          <Ionicons name="arrow-forward" size={14} color={styles.ctaText.color as string} />
        </Pressable>
      </View>
    </View>
  );
}

export function ClubShelfEntry() {
  const styles = useStyles();
  const colors = useThemeColors();
  const router = useRouter();
  const { data } = useClubCycles();
  const cycles = data?.cycles;
  const closed = useMemo(() => buildClubShelf(cycles ?? []).filter(box => box.closed && box.game), [cycles]);
  if (!closed.length) return null;
  const last = closed[closed.length - 1];
  return (
    <Pressable onPress={() => openShelf(router)} accessibilityRole="button" accessibilityLabel={`${monthClosingLabels.shelf}, ${closed.length} ${closed.length === 1 ? 'mês fechado' : 'meses fechados'}`} testID="club-shelf-entry" style={styles.entry}>
      <View style={styles.entryIcon}><Ionicons name="library-outline" size={18} color={colors.violet300} /></View>
      <View style={styles.flex}>
        <Text style={styles.entryTitle}>{monthClosingLabels.shelf}</Text>
        <Text style={styles.muted} numberOfLines={1}>{closed.length} {closed.length === 1 ? 'mês fechado' : 'meses fechados'} · {last.game!.title} foi o último</Text>
      </View>
      <View style={styles.entryCovers}>
        {closed.slice(-3).map((box, index) => <Image key={box.month} source={{ uri: gameCoverUrl(box.game!.image_url) }} style={[styles.entryCover, index > 0 && styles.entryCoverOverlap]} contentFit="cover" />)}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.zinc500} />
    </Pressable>
  );
}

export function ClubShelf({ boxes, selectedMonth, onSelect }: { boxes: ClubShelfBox[]; selectedMonth: string | null; onSelect: (month: string) => void }) {
  const styles = useStyles();
  const colors = useThemeColors();
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
        {boxes.map(box => {
          const selected = box.month === selectedMonth;
          return (
            <View key={box.month} style={styles.shelfSlot}>
              {box.closed && box.game ? (
                <Pressable onPress={() => onSelect(box.month)} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${box.label}: ${box.game.title}`} testID={`shelf-box-${box.month}`} style={[styles.shelfBox, selected && styles.shelfBoxSelected]}>
                  <Image source={{ uri: gameCoverUrl(box.game.image_url) }} style={styles.fill} contentFit="cover" />
                </Pressable>
              ) : (
                <View accessible accessibilityLabel={`${box.label}: em andamento`} style={[styles.shelfBox, styles.shelfBoxOpen]}>
                  <Ionicons name="lock-closed-outline" size={14} color={colors.zinc500} />
                </View>
              )}
              <Text style={[styles.shelfLabel, selected && styles.shelfLabelSelected]}>{box.shortLabel}</Text>
            </View>
          );
        })}
      </ScrollView>
      <View style={styles.plank} />
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return <View style={styles.flex}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

export function MonthBackCover({ closing }: { closing: MonthClosing }) {
  const styles = useStyles();
  const colors = useThemeColors();
  const router = useRouter();
  const { setSelectedMonth } = useApp();
  const [scale] = useRatingScale();
  function openDiscussion() {
    setSelectedMonth(closing.month);
    router.navigate({ pathname: '/(app)/(tabs)/jogo-do-mes', params: { section: 'timeline' } });
  }
  return (
    <View accessibilityLabel={`Contracapa de ${closing.label}`} testID="month-back-cover" style={styles.backCover}>
      <View style={styles.backTop}>
        <Image source={{ uri: gameCoverUrl(closing.game.image_url) }} style={styles.backImage} contentFit="cover" />
        <View style={[styles.flex, styles.backInfo]}>
          <Text style={styles.muted}>{monthClosingSubtitle(closing)}</Text>
          <Text style={styles.backTitle}>{closing.game.title}</Text>
          <View style={styles.stats}>
            <Stat value={closing.averageRating === null ? '–' : formatClosingScore(closing.averageRating, scale)} label={monthClosingLabels.clubRating} />
            <Stat value={`${closing.finishers.length}/${closing.memberCount}`} label={monthClosingLabels.finished} />
            <Stat value={closing.game.duration_hours ? `${closing.game.duration_hours} h` : '–'} label={monthClosingLabels.duration} />
          </View>
          <View style={styles.faces}>
            {closing.finishers.map((finisher, index) => <View key={finisher.profile.id} style={index > 0 && styles.faceOverlap}><Avatar uri={finisher.profile.avatar_url} crop={finisher.profile.avatar_crop} name={finisher.profile.name} size={26} /></View>)}
          </View>
        </View>
      </View>
      {closing.highlight ? (
        <View style={styles.quote}>
          <Text style={styles.quoteText}>“{closing.highlight.body}”</Text>
          <Text style={styles.muted}>{closing.highlight.profile?.name ?? 'Membro'}, {monthClosingLabels.highlight} · {closing.highlight.count} {closing.highlight.emoji}</Text>
        </View>
      ) : null}
      <Pressable onPress={openDiscussion} accessibilityRole="button" testID="month-back-cover-discussion" style={styles.secondary}>
        <Ionicons name="chatbubble-outline" size={14} color={colors.zinc300} />
        <Text style={styles.secondaryText}>Ver a discussão de {closing.monthName.toLowerCase()}</Text>
      </Pressable>
    </View>
  );
}

const CHART_HEIGHT = 120;
const MARK_ROOM = 22;

export function MonthStory({ closing }: { closing: MonthClosing }) {
  const styles = useStyles();
  const [scale] = useRatingScale();
  const { story } = closing;
  const room = CHART_HEIGHT - MARK_ROOM;
  const marks = useMemo(() => {
    const grouped = new Map<number, MonthStoryMilestone[]>();
    for (const milestone of story.milestones) {
      const current = grouped.get(milestone.dayIndex);
      if (current) current.push(milestone);
      else grouped.set(milestone.dayIndex, [milestone]);
    }
    return grouped;
  }, [story.milestones]);
  return (
    <View accessibilityLabel={`${monthClosingLabels.story}: ${closing.monthName}`} testID="month-story" style={styles.story}>
      <Text style={styles.storyTitle}>Como foi {closing.monthName.toLowerCase()}</Text>
      <View style={styles.legend}>
        <View style={styles.legendItem}><View style={styles.legendLine} /><Text style={styles.muted}>{monthClosingLabels.playingLegend}</Text></View>
        <View style={styles.legendItem}><View style={styles.legendBar} /><Text style={styles.muted}>{monthClosingLabels.commentsLegend}</Text></View>
      </View>
      <View accessible style={styles.chart} accessibilityLabel={`De ${story.firstDayLabel} a ${story.lastDayLabel}: até ${story.peakPlaying} jogando ao mesmo tempo e até ${story.peakComments} comentários num dia.`}>
        {story.days.map((day, index) => {
          const dayMarks = marks.get(index);
          return (
            <View key={day.day} style={styles.chartColumn}>
              {dayMarks ? <View style={styles.markLine} /> : null}
              {dayMarks ? <Text style={styles.markEmoji}>{dayMarks.map(item => item.emoji).join('')}</Text> : null}
              {day.comments ? <View style={[styles.commentBar, { height: (day.comments / Math.max(1, story.peakComments)) * room * 0.7 }]} /> : null}
              <View style={[styles.playingStep, { bottom: (day.playing / Math.max(1, story.peakPlaying)) * room }]} />
            </View>
          );
        })}
      </View>
      <View style={styles.axis}><Text style={styles.axisText}>{story.firstDayLabel}</Text><Text style={styles.axisText}>{story.lastDayLabel}</Text></View>
      {story.milestones.map(milestone => (
        <View key={milestone.kind} style={styles.milestone}>
          <Text style={styles.milestoneDay}>{milestone.dayLabel}</Text>
          {milestone.profile ? <Avatar uri={milestone.profile.avatar_url} crop={milestone.profile.avatar_crop} name={milestone.profile.name} size={24} /> : <Text style={styles.milestoneEmoji}>{milestone.emoji}</Text>}
          <Text style={[styles.body, styles.flex]}>{milestone.profile ? `${milestone.emoji} ` : ''}{monthStoryMilestoneText(milestone, closing, scale)}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  flex: { flex: 1, minWidth: 0 },
  fill: { width: '100%', height: '100%' },
  muted: { ...typography.small, fontWeight: '500', color: colors.zinc400 },
  body: { ...typography.body, color: colors.zinc300, lineHeight: 20 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.md },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.hairline },
  dividerText: { ...typography.tiny, color: colors.zinc500 },
  post: { gap: spacing.md, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.violet500, backgroundColor: colors.surfaceSoft, padding: spacing.lg, ...decorPanel(decor), ...(decor && { borderLeftWidth: decor.accentWidth, borderLeftColor: decor.ink }) },
  postHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  postCover: { width: 36, height: 48, borderRadius: radii.sm },
  postAuthor: { ...typography.small, fontWeight: '800', color: colors.foreground },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingVertical: 2, paddingLeft: 2, paddingRight: spacing.sm, ...(decor && { borderRadius: 0 }) },
  chipPlain: { paddingLeft: spacing.sm },
  chipText: { ...typography.small, fontWeight: '800', color: colors.zinc300 },
  chipMuted: { ...typography.small, fontWeight: '500', color: colors.zinc400 },
  cta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 36, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.lg, ...decorInk(decor) },
  ctaText: { ...typography.small, fontWeight: '800', color: colors.primaryOn, ...decorInkText(decor) },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, ...decorPanel(decor) },
  entryIcon: { width: 36, height: 36, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSofter },
  entryTitle: { ...typography.small, fontWeight: '800', color: colors.foreground },
  entryCovers: { flexDirection: 'row' },
  entryCover: { width: 24, height: 32, borderRadius: 4, borderWidth: 1, borderColor: colors.hairline },
  entryCoverOverlap: { marginLeft: -10 },
  shelfRow: { alignItems: 'flex-end', gap: spacing.md, paddingHorizontal: spacing.xs, paddingTop: spacing.lg },
  shelfSlot: { alignItems: 'center', gap: spacing.xs },
  shelfBox: { width: 64, height: 86, overflow: 'hidden', borderRadius: radii.sm, opacity: 0.8 },
  shelfBoxSelected: { opacity: 1, transform: [{ translateY: -8 }], borderWidth: 2, borderColor: colors.violet400 },
  shelfBoxOpen: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.zinc700, opacity: 1 },
  shelfLabel: { ...typography.tiny, color: colors.zinc500 },
  shelfLabelSelected: { color: colors.violet300 },
  plank: { height: 8, marginTop: spacing.xs, borderRadius: radii.full, backgroundColor: colors.surfaceSofter, ...(decor && { borderRadius: 0, backgroundColor: decor.ink }) },
  backCover: { gap: spacing.md, borderRadius: radii.xxl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceDeep, padding: spacing.lg, ...decorPanel(decor) },
  backTop: { flexDirection: 'row', gap: spacing.md },
  backImage: { width: 96, height: 128, borderRadius: radii.md },
  backInfo: { gap: spacing.xs },
  backTitle: { ...typography.h2, color: colors.foreground },
  stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  statValue: { fontSize: 20, fontWeight: '900', color: colors.foreground },
  statLabel: { fontSize: 10, fontWeight: '600', lineHeight: 12, color: colors.zinc400 },
  faces: { flexDirection: 'row', marginTop: spacing.xs },
  faceOverlap: { marginLeft: -8 },
  quote: { gap: spacing.xs, borderLeftWidth: 2, borderLeftColor: colors.violet400, paddingLeft: spacing.md },
  quoteText: { ...typography.body, fontStyle: 'italic', color: colors.zinc300, lineHeight: 20 },
  secondary: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 36, borderRadius: radii.md, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md, ...(decor && { borderRadius: 0 }) },
  secondaryText: { ...typography.small, fontWeight: '800', color: colors.zinc300 },
  story: { gap: spacing.sm, marginTop: spacing.lg },
  storyTitle: { ...typography.tiny, color: colors.zinc500 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendLine: { width: 14, height: 3, borderRadius: 2, backgroundColor: colors.emerald400 },
  legendBar: { width: 9, height: 9, borderRadius: 2, backgroundColor: colors.violet400, opacity: 0.55 },
  chart: { flexDirection: 'row', height: CHART_HEIGHT, marginTop: spacing.xs },
  chartColumn: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  commentBar: { width: '62%', borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: colors.violet400, opacity: 0.5 },
  playingStep: { position: 'absolute', left: 0, right: 0, height: 3, backgroundColor: colors.emerald400 },
  markLine: { position: 'absolute', top: MARK_ROOM - 4, bottom: 0, width: 1, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: colors.zinc600 },
  markEmoji: { position: 'absolute', top: 0, minWidth: 24, width: 42, textAlign: 'center', fontSize: 12 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontSize: 10, fontWeight: '600', color: colors.zinc500 },
  milestone: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.hairline, paddingVertical: spacing.sm },
  milestoneDay: { width: 44, paddingTop: 2, fontSize: 11, fontWeight: '600', color: colors.zinc500 },
  milestoneEmoji: { width: 24, textAlign: 'center', fontSize: 14 },
}));
