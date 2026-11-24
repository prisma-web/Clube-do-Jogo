import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  CLUB_PROGRESS_LABELS,
  cycleGameName,
  cycleTiming,
  groupProgress,
  progressGroupLabel,
  type ClubCycle,
  type Game,
  type ProgressStatus,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Avatar } from '@/components/Avatar';
import { Fade } from '@/components/Fade';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';

export interface ProgressRow {
  user_id: string;
  status: ProgressStatus;
  rating: number | null;
  profile?: { id?: string; name?: string | null; avatar_url?: string | null; avatar_crop?: unknown } | null;
}

/** A few overlapping faces. */
export function AvatarStack({ people, max = 4, size = 30 }: {
  people: ReadonlyArray<{ id: string; name?: string | null; avatar_url?: string | null; avatar_crop?: unknown }>;
  max?: number;
  size?: number;
}) {
  const styles = useStyles();
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <View style={styles.stack}>
      {shown.map((person, index) => (
        <View key={person.id} style={[styles.stackItem, { marginLeft: index ? -size * 0.3 : 0, borderRadius: size }]}>
          <Avatar uri={person.avatar_url} crop={person.avatar_crop as never} name={person.name} size={size} />
        </View>
      ))}
      {rest > 0 ? (
        <View style={[styles.stackMore, { width: size, height: size, marginLeft: -size * 0.3 }]}>
          <Text style={styles.stackMoreText}>+{rest}</Text>
        </View>
      ) : null}
    </View>
  );
}

function statusColor(status: ProgressStatus, colors: ReturnType<typeof useThemeColors>) {
  return status === 'finished' ? colors.emerald400 : status === 'started' ? colors.sky400 : colors.zinc500;
}

/** The club on the game, grouped by state: faces over a dot in the state's colour and a count. */
function MemberStrip({ rows, onPress }: { rows: readonly ProgressRow[]; onPress?: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const label = `Progresso do clube: ${rows.map(row => `${row.profile?.name || 'Membro'}, ${CLUB_PROGRESS_LABELS[row.status].toLowerCase()}`).join('; ')}`;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'summary'} accessibilityLabel={label} style={styles.strip}>
      {groupProgress(rows).map(group => (
        <View key={group.status} style={styles.group} importantForAccessibility="no-hide-descendants">
          <AvatarStack people={group.rows.map(row => ({ ...(row.profile || {}), id: row.user_id }))} />
          <View style={styles.groupLabelRow}>
            <View style={[styles.dot, { backgroundColor: statusColor(group.status, colors) }]} />
            <Text style={styles.groupLabel}>{progressGroupLabel(group.status, group.rows.length)}</Text>
          </View>
        </View>
      ))}
    </Pressable>
  );
}

/**
 * The game of a cycle as the club's centrepiece (docs/phase3-redesign.md › 4.1): the cover, blurred and
 * tinted in the theme's tone, behind the card; a crowned chip with the cycle's name; a large cover and
 * title; the time left; the club on the game; and, on an open cycle, the member's own actions.
 */
export function CycleHero({ game, cycle, past = false, rows, onPressProgress, actions }: {
  game: Game;
  cycle: Pick<ClubCycle, 'month' | 'started_at' | 'ends_at' | 'closed_at'>;
  past?: boolean;
  rows?: readonly ProgressRow[];
  onPressProgress?: () => void;
  actions?: ReactNode;
}) {
  const theme = useNativeTheme();
  const colors = theme.colors;
  const styles = useStyles();
  const router = useRouter();
  const cover = game.image_url?.trim() || null;
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  const openGame = () => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } });

  return (
    <View style={styles.hero} accessibilityLabel={`${name}: ${game.title}`}>
      {cover ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={{ uri: gameCoverUrl(cover) }} style={styles.backdropImage} contentFit="cover" blurRadius={theme.isLight ? 8 : 14} />
          {theme.isLight ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.violet400, opacity: 0.14 }]} />}
          {/* The veil: lighter at the top, almost the card colour where the text sits. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.card, opacity: theme.isLight ? 0.55 : 0.45 }]} />
          <Fade color={colors.card} height={360} from={0} to={0.92} />
        </View>
      ) : null}
      <View style={styles.inner}>
        <View style={[styles.chip, theme.isLight && styles.chipLight]}>
          <MaterialCommunityIcons name="crown" size={15} color={theme.isLight ? colors.amber400 : colors.amber300} />
          <Text style={[styles.chipText, theme.isLight && styles.chipTextLight]}>{name}</Text>
        </View>
        <Pressable onPress={openGame} accessibilityRole="button" accessibilityLabel={`Ficha de ${game.title}`} style={styles.coverWrap}>
          {cover ? (
            <Image source={{ uri: gameCoverUrl(cover) }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={[styles.cover, styles.coverEmpty]}><Text style={styles.coverEmptyText}>{game.title}</Text></View>
          )}
        </Pressable>
        <Text style={styles.title} accessibilityRole="header" onPress={openGame}>{game.title}</Text>
        {timing ? (
          <View style={styles.timing}>
            <Ionicons name="time-outline" size={14} color={colors.zinc300} />
            <Text style={styles.timingText}>{timing}</Text>
          </View>
        ) : null}
        {/* The strip keeps its height while the club loads, so nothing below moves when it arrives. */}
        <View style={styles.stripSlot}>{rows && rows.length ? <MemberStrip rows={rows} onPress={onPressProgress} /> : null}</View>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  hero: { borderRadius: radii.xxl, overflow: 'hidden', borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.card },
  backdropImage: { position: 'absolute', top: '-30%', left: '-30%', width: '160%', height: '160%' },
  inner: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, height: 30, borderRadius: radii.full,
    borderWidth: 1, borderColor: 'rgba(252,211,77,0.4)', backgroundColor: 'rgba(0,0,0,0.35)',
  },
  chipText: { fontSize: 12, fontWeight: '800', color: colors.amber200, letterSpacing: 0.3 },
  // Light themes: the chip sits on the paper veil, so it takes the card and the ink.
  chipLight: { backgroundColor: colors.surface, borderColor: colors.hairline },
  chipTextLight: { color: colors.foreground },
  coverWrap: { marginTop: spacing.lg, width: 152, borderRadius: radii.lg, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: colors.zinc900 },
  cover: { width: '100%', aspectRatio: 3 / 4 },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  coverEmptyText: { color: colors.zinc400, textAlign: 'center', fontWeight: '700' },
  title: { ...typography.h1, fontSize: 28, color: colors.foreground, textAlign: 'center', marginTop: spacing.lg },
  timing: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md, paddingHorizontal: spacing.md, height: 28, borderRadius: radii.full, backgroundColor: colors.surfaceDeep },
  timingText: { fontSize: 13, fontWeight: '700', color: colors.zinc300 },
  stripSlot: { minHeight: 56, alignSelf: 'stretch', marginTop: spacing.lg },
  strip: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.xl, rowGap: spacing.md },
  group: { alignItems: 'center', gap: 6 },
  groupLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  groupLabel: { fontSize: 13, color: colors.zinc300, fontWeight: '600' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: colors.card },
  stackMore: { borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.zinc800, borderWidth: 2, borderColor: colors.card },
  stackMoreText: { fontSize: 11, fontWeight: '800', color: colors.zinc300 },
  actions: { alignSelf: 'stretch', marginTop: spacing.lg },
}));
