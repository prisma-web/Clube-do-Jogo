import { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  formatRating,
  gameCoverUrl,
  openGameShortLabel,
  progressStatusLabels,
  type ProgressStatus,
  type RatingScale,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { useOpenGame } from '@/components/game-link';
import { radii, spacing, themedStyles, typography, useThemeColors, type ThemeColors } from '@/theme';
import { formatScore, stageMonthTag, trailNodes, trailSegment, type TrailNodeLayout } from './retrospective-format';
import { AnimatedPressable, PulseHalo, useStaggeredEntrance } from './retrospective-motion';
import type { RetrospectiveResolvedComparison } from './RetrospectiveOverview';

const ROW_HEIGHT = 136;
const MEDALLION = 78;
const LINE = 4;
const TOP_SPACE = 56;
const BOTTOM_SPACE = 64;
const LABEL_GAP = spacing.sm;
const PILL_WIDTH = 176;

function statusColor(status: ProgressStatus, colors: ThemeColors): string {
  if (status === 'finished') return colors.emerald400;
  return status === 'started' ? colors.amber400 : colors.zinc600;
}

export function RetrospectiveTrail({ stages, member, compare, scale, endLabel, onOpenStage }: {
  stages: readonly RetrospectiveStage[];
  member: RetrospectivePersonalSummary | null;
  compare: RetrospectiveResolvedComparison;
  scale: RatingScale;
  endLabel: string;
  onOpenStage: (index: number) => void;
}) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const nodes = trailNodes(stages.length, width, ROW_HEIGHT, MEDALLION / 2 + spacing.sm, TOP_SPACE);
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const start: TrailNodeLayout | null = first ? { x: first.x, y: TOP_SPACE / 2 } : null;
  const end: TrailNodeLayout | null = last ? { x: last.x, y: last.y + ROW_HEIGHT / 2 + BOTTOM_SPACE / 2 - spacing.sm } : null;
  const path = start && end ? [start, ...nodes, end] : [];
  const height = TOP_SPACE + ROW_HEIGHT * stages.length + BOTTOM_SPACE;

  function onLayout(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  return (
    <View style={[styles.trail, { height }]} onLayout={onLayout} accessibilityLabel="Mapa do ano">
      {width > 0 ? (
        <>
          {path.slice(1).map((point, index) => {
            const segment = trailSegment(path[index], point, LINE);
            return (
              <View
                key={`segment-${index}`}
                style={[styles.segment, { left: segment.left, top: segment.top, width: segment.length, transform: [{ rotate: segment.angle }] }]}
              />
            );
          })}
          {start && stages[0] ? <TrailPill point={start} icon="flag-outline" label={`Início · ${stageMonthTag(stages[0])}`} /> : null}
          {end ? <TrailPill point={end} icon="navigate-outline" label={endLabel} /> : null}
          {stages.map((stage, index) => (
            <TrailStop
              key={stage.month}
              index={index}
              stage={stage}
              point={nodes[index]}
              width={width}
              member={member}
              compare={compare}
              scale={scale}
              onPress={() => onOpenStage(index)}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

function TrailPill({ point, icon, label }: { point: TrailNodeLayout; icon: keyof typeof Ionicons.glyphMap; label: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={[styles.pillAnchor, { left: point.x - PILL_WIDTH / 2, top: point.y - 14 }]} pointerEvents="none">
      <View style={styles.pill}>
        <Ionicons name={icon} size={12} color={colors.violet300} />
        <Text style={styles.pillLabel} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

function TrailStop({ index, stage, point, width, member, compare, scale, onPress }: {
  index: number;
  stage: RetrospectiveStage;
  point: TrailNodeLayout;
  width: number;
  member: RetrospectivePersonalSummary | null;
  compare: RetrospectiveResolvedComparison;
  scale: RatingScale;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const mine = member?.stages.find(item => item.month === stage.month) ?? null;
  const compareSummary = compare.kind === 'member' ? compare.compare : null;
  const theirs = compareSummary?.stages.find(item => item.month === stage.month) ?? null;
  const entering = useStaggeredEntrance(index);
  const openGame = useOpenGame();
  const score = member ? mine?.rating ?? null : stage.averageRating;
  const scoreText = score === null ? null : member ? formatRating(score, scale) : formatScore(score, scale);
  const ringColor = mine
    ? statusColor(mine.status, colors)
    : stage.status === 'active' ? colors.emerald300 : stage.completionRatio >= 0.5 ? colors.violet400 : colors.zinc600;
  const labelOnRight = point.x <= width / 2 + 1;
  const labelLeft = labelOnRight ? point.x + MEDALLION / 2 + LABEL_GAP : 0;
  const labelWidth = labelOnRight ? width - labelLeft : point.x - MEDALLION / 2 - LABEL_GAP;
  const meta = mine ? progressStatusLabels[mine.status] : `${stage.finishersCount}/${stage.memberCount} zeraram`;
  const compareText = compare.kind === 'club' && stage.averageRating !== null
    ? `. Média do clube ${formatScore(stage.averageRating, scale)}`
    : compareSummary && theirs ? `. ${compareSummary.profile.name ?? 'Membro'}: ${theirs.rating !== null ? formatRating(theirs.rating, scale) : 'sem nota'}` : '';
  const accessibility = `${stage.label}: ${stage.game.title}. ${meta}${scoreText ? `. Nota ${scoreText}` : ''}${compareText}`;
  return (
    <>
      {stage.status === 'active' ? (
        <View pointerEvents="none" style={[styles.haloAnchor, { left: point.x - MEDALLION / 2, top: point.y - MEDALLION / 2 }]}>
          <PulseHalo size={MEDALLION} color={colors.emerald300} />
        </View>
      ) : null}
      <AnimatedPressable
        entering={entering}
        onPress={onPress}
        onLongPress={() => openGame(stage.game.id)}
        accessibilityRole="button"
        accessibilityLabel={accessibility}
        accessibilityActions={[{ name: 'longpress', label: openGameShortLabel }]}
        onAccessibilityAction={event => {
          if (event.nativeEvent.actionName === 'longpress') openGame(stage.game.id);
        }}
        style={[styles.medallion, { left: point.x - MEDALLION / 2, top: point.y - MEDALLION / 2, borderColor: ringColor }, mine?.status === 'not_started' && styles.dimmed]}
      >
        <Image source={{ uri: gameCoverUrl(stage.game.image_url) }} style={styles.cover} contentFit="cover" accessible={false} />
        {stage.status === 'active' ? (
          <View style={[styles.badge, styles.badgeActive]}>
            <Text style={styles.badgeActiveLabel}>Ativo</Text>
          </View>
        ) : scoreText ? (
          <View style={styles.badge}>
            <Text style={styles.badgeLabel}>{scoreText}</Text>
          </View>
        ) : null}
        {stage.reward ? (
          <View style={styles.rewardPip}>
            <Ionicons name="trophy" size={11} color={colors.amber950} />
          </View>
        ) : null}
        {compareSummary && theirs ? (
          <View style={styles.comparePip}>
            <Avatar uri={compareSummary.profile.avatar_url} crop={compareSummary.profile.avatar_crop} name={compareSummary.profile.name} size={18} />
            <Text style={styles.compareLabel}>{theirs.rating !== null ? formatRating(theirs.rating, scale) : '–'}</Text>
          </View>
        ) : null}
        {compare.kind === 'club' && stage.averageRating !== null ? (
          <View style={styles.comparePip}>
            <Ionicons name="earth-outline" size={12} color={colors.sky400} />
            <Text style={styles.compareLabel}>Clube {formatScore(stage.averageRating, scale)}</Text>
          </View>
        ) : null}
      </AnimatedPressable>
      <Pressable
        onPress={onPress}
        accessible={false}
        style={[styles.label, { left: labelLeft, top: point.y - MEDALLION / 2, width: Math.max(0, labelWidth), alignItems: labelOnRight ? 'flex-start' : 'flex-end' }]}
      >
        <Text style={styles.labelMonth}>{stageMonthTag(stage)}</Text>
        <Text style={[styles.labelTitle, !labelOnRight && styles.textRight]} numberOfLines={2}>{stage.game.title}</Text>
        <Text style={[styles.labelMeta, !labelOnRight && styles.textRight]} numberOfLines={1}>{meta}</Text>
        {!mine ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(stage.completionRatio * 100)}%` }]} />
          </View>
        ) : null}
      </Pressable>
    </>
  );
}

const useStyles = themedStyles(colors => ({
  trail: { position: 'relative', marginBottom: spacing.lg },
  segment: { position: 'absolute', height: LINE, borderRadius: radii.full, backgroundColor: colors.violet600, opacity: 0.55 },
  pillAnchor: { position: 'absolute', width: PILL_WIDTH, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, borderRadius: radii.full, borderWidth: 1, borderColor: colors.violet600, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
  pillLabel: { ...typography.small, color: colors.violet300, fontWeight: '800' },
  haloAnchor: { position: 'absolute', width: MEDALLION, height: MEDALLION },
  medallion: { position: 'absolute', width: MEDALLION, height: MEDALLION, borderRadius: radii.full, borderWidth: 3, backgroundColor: colors.zinc900 },
  dimmed: { opacity: 0.6 },
  cover: { width: '100%', height: '100%', borderRadius: radii.full },
  badge: { position: 'absolute', top: -6, right: -10, minWidth: 30, alignItems: 'center', borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surface, paddingHorizontal: 6, paddingVertical: 2 },
  badgeLabel: { ...typography.small, fontWeight: '800', color: colors.amber300 },
  badgeActive: { backgroundColor: colors.emerald500, borderColor: colors.emerald500 },
  badgeActiveLabel: { ...typography.tiny, color: colors.white },
  rewardPip: { position: 'absolute', top: -4, left: -4, width: 22, height: 22, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.amber400, borderWidth: 2, borderColor: colors.background },
  comparePip: { position: 'absolute', bottom: -8, left: -12, flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radii.full, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surface, paddingLeft: 1, paddingRight: 6, paddingVertical: 1 },
  compareLabel: { ...typography.small, fontWeight: '800', color: colors.sky400 },
  label: { position: 'absolute', height: MEDALLION, justifyContent: 'center', gap: 2 },
  labelMonth: { ...typography.tiny, color: colors.violet300 },
  labelTitle: { ...typography.h3, color: colors.foreground },
  labelMeta: { ...typography.small, color: colors.zinc500 },
  textRight: { textAlign: 'right' },
  progressTrack: { width: 72, height: 4, borderRadius: radii.full, backgroundColor: colors.zinc800, overflow: 'hidden', marginTop: 2 },
  progressFill: { height: 4, borderRadius: radii.full, backgroundColor: colors.emerald400 },
}));
