import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { SheetScrollView } from '@/components/Sheet';
import {
  formatRating,
  formatMonth,
  gameCoverUrl,
  RETROSPECTIVE_AFFINITY_EXPLANATION,
  retrospectiveAffinityRoleLabels,
  type Profile,
  type RatingScale,
  type RetrospectiveAffinity,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { GameInfoButton } from '@/components/GameCoverImage';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import {
  affinityContextNote,
  firstName,
  formatScore,
  formatSignedScore,
  type RetrospectiveAffinityContext,
  type RetrospectiveKpi,
} from './retrospective-format';
import { AnimatedFill, AnimatedPressable, useStaggeredEntrance } from './retrospective-motion';

export type RetrospectiveDetail =
  | { kind: 'affinity'; role: RetrospectiveAffinityContext; owner: Profile; affinity: RetrospectiveAffinity }
  | { kind: 'kpi'; kpi: RetrospectiveKpi };

export function detailSheetTitle(detail: RetrospectiveDetail): string {
  if (detail.kind === 'kpi') return detail.kpi.label;
  return detail.role === 'compare' ? 'Jogos em comum' : retrospectiveAffinityRoleLabels[detail.role];
}

export function RetrospectiveDetailView({ detail, scale, onOpenMonth, onCompare }: {
  detail: RetrospectiveDetail;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
  onCompare: (memberId: string) => void;
}) {
  const styles = useStyles();
  return (
    <SheetScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      bounces
    >
      {detail.kind === 'kpi' ? (
        <KpiDetail kpi={detail.kpi} onOpenMonth={onOpenMonth} />
      ) : (
        <AffinityDetail detail={detail} scale={scale} onOpenMonth={onOpenMonth} onCompare={onCompare} />
      )}
    </SheetScrollView>
  );
}

function KpiDetail({ kpi, onOpenMonth }: { kpi: RetrospectiveKpi; onOpenMonth: (month: string) => void }) {
  const styles = useStyles();
  return (
    <>
      <View style={styles.summary}>
        <Text style={styles.summaryValue}>{kpi.value}</Text>
        <Text style={styles.body}>{kpi.description}</Text>
      </View>
      {kpi.entries.length ? (
        kpi.entries.map((entry, index) => (
          <GameRow
            key={`${entry.month}-${entry.gameTitle}`}
            index={index}
            month={entry.month}
            gameId={entry.gameId}
            title={entry.gameTitle}
            coverUrl={entry.coverUrl}
            onPress={() => onOpenMonth(entry.month)}
            trailing={<Text style={styles.metric}>{entry.value}</Text>}
          />
        ))
      ) : (
        <Text style={styles.muted}>Nenhum ciclo conta para este número ainda.</Text>
      )}
    </>
  );
}

function AffinityDetail({ detail, scale, onOpenMonth, onCompare }: {
  detail: Extract<RetrospectiveDetail, { kind: 'affinity' }>;
  scale: RatingScale;
  onOpenMonth: (month: string) => void;
  onCompare: (memberId: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { affinity, owner, role } = detail;
  const note = affinityContextNote(role, affinity);
  const leftName = firstName(owner);
  const rightName = firstName(affinity.profile);
  return (
    <>
      <View style={styles.pair}>
        <Avatar uri={owner.avatar_url} crop={owner.avatar_crop} name={owner.name} size={36} />
        <Ionicons name="swap-horizontal" size={18} color={colors.zinc500} />
        <Avatar uri={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} size={36} />
        <View style={styles.pairText}>
          <Text style={styles.pairTitle} numberOfLines={1}>{leftName} e {rightName}</Text>
          <Text style={styles.muted}>{affinity.commonGames} jogos avaliados pelos dois</Text>
        </View>
      </View>
      <View style={styles.summary}>
        <View style={styles.percentRow}>
          <Text style={styles.summaryValue}>{affinity.affinityPercent}%</Text>
          <Text style={styles.muted}>de afinidade</Text>
        </View>
        <View style={styles.track}>
          <AnimatedFill percent={affinity.affinityPercent} style={[styles.fill, { backgroundColor: colors.violet400 }]} />
        </View>
        <Text style={styles.body}>
          Diferença média de {formatScore(affinity.meanDelta, scale)} {affinity.meanDelta === 1 ? 'ponto' : 'pontos'} por jogo (escala de {scale}).
        </Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
        <Text style={styles.muted}>{RETROSPECTIVE_AFFINITY_EXPLANATION}</Text>
      </View>
      {role !== 'compare' ? (
        <Pressable
          onPress={() => onCompare(affinity.profile.id)}
          accessibilityRole="button"
          accessibilityLabel={`Comparar jornada completa com ${affinity.profile.name ?? rightName}`}
          style={({ pressed }) => [styles.compareButton, pressed && styles.pressed]}
        >
          <Ionicons name="git-compare-outline" size={16} color={colors.primaryOn} />
          <Text style={styles.compareLabel}>Comparar jornada completa</Text>
        </Pressable>
      ) : null}
      <Text style={styles.sectionLabel}>Jogo a jogo</Text>
      {affinity.sharedGames.map((game, index) => (
        <GameRow
          key={`${game.month}-${game.gameId}`}
          index={index}
          month={game.month}
          gameId={game.gameId}
          title={game.gameTitle}
          coverUrl={game.coverUrl}
          onPress={() => onOpenMonth(game.month)}
          subtitle={`${leftName} ${formatRating(game.leftRating, scale)} · ${rightName} ${formatRating(game.rightRating, scale)}`}
          trailing={<Text style={[styles.metric, game.absDelta === 0 && styles.metricEven]}>{game.delta === 0 ? 'Igual' : formatSignedScore(game.delta, scale)}</Text>}
        />
      ))}
    </>
  );
}

function GameRow({ index, month, gameId, title, coverUrl, subtitle, trailing, onPress }: {
  index: number;
  gameId?: string;
  month: string;
  title: string;
  coverUrl: string | null;
  subtitle?: string;
  trailing: ReactNode;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const entering = useStaggeredEntrance(index);
  const monthLabel = formatMonth(month, { includeYear: false });
  return (
    <Animated.View entering={entering} style={styles.row}>
      <AnimatedPressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${monthLabel}${subtitle ? `. ${subtitle}` : ''}. Abrir o ciclo`}
        style={styles.rowPress}
      >
        <Image source={{ uri: gameCoverUrl(coverUrl) }} style={styles.thumb} contentFit="cover" accessible={false} />
        <View style={styles.rowText}>
          <Text style={styles.rowKicker}>{monthLabel}</Text>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={styles.muted} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {trailing}
        <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
      </AnimatedPressable>
      {gameId ? <GameInfoButton game={{ id: gameId, title }} /> : null}
    </Animated.View>
  );
}

const useStyles = themedStyles(colors => ({
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { padding: spacing.lg, gap: spacing.md },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pairText: { flex: 1, gap: 2, marginLeft: spacing.xs },
  pairTitle: { ...typography.h3, color: colors.foreground },
  summary: { gap: spacing.sm, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, padding: spacing.md },
  summaryValue: { ...typography.h1, color: colors.violet300 },
  percentRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  track: { height: 8, borderRadius: radii.full, backgroundColor: colors.zinc800, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radii.full },
  body: { ...typography.small, color: colors.zinc300 },
  note: { ...typography.small, color: colors.amber300 },
  muted: { ...typography.small, color: colors.zinc500 },
  sectionLabel: { ...typography.tiny, color: colors.zinc500 },
  compareButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44, borderRadius: radii.full, backgroundColor: colors.violet600, paddingHorizontal: spacing.md },
  compareLabel: { ...typography.small, fontWeight: '800', color: colors.primaryOn },
  pressed: { opacity: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.sm },
  rowPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: 2 },
  rowKicker: { ...typography.tiny, color: colors.violet300 },
  rowTitle: { ...typography.h3, color: colors.foreground },
  thumb: { width: 36, height: 48, borderRadius: radii.sm, backgroundColor: colors.zinc800 },
  metric: { ...typography.small, fontWeight: '800', color: colors.amber300, maxWidth: 120, textAlign: 'right' },
  metricEven: { color: colors.emerald300 },
}));
