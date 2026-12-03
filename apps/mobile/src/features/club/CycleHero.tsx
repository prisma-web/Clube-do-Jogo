import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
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
import { decorPanel, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export interface ProgressRow {
  user_id: string;
  status: ProgressStatus;
  rating: number | null;
  profile?: { id?: string; name?: string | null; avatar_url?: string | null; avatar_crop?: unknown } | null;
}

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

export function CycleHero({ game, cycle, past = false, rows, onPressProgress, actions }: {
  game: Game;
  cycle: Pick<ClubCycle, 'month' | 'started_at' | 'ends_at' | 'closed_at'>;
  past?: boolean;
  rows?: readonly ProgressRow[];
  onPressProgress?: () => void;
  actions?: ReactNode;
}) {
  const styles = useStyles();
  const router = useRouter();
  const cover = game.image_url?.trim() || null;
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  const openGame = () => router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } });

  return (
    <View style={styles.hero} accessibilityLabel={`${name}: ${game.title}`}>
      <View style={styles.top}>
        <Pressable onPress={openGame} accessibilityRole="button" accessibilityLabel={`Ficha de ${game.title}`} style={styles.coverWrap}>
          {cover ? (
            <Image source={{ uri: gameCoverUrl(cover) }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={[styles.cover, styles.coverEmpty]}><Text style={styles.coverEmptyText}>{game.title}</Text></View>
          )}
        </Pressable>
        <View style={styles.info}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.title} accessibilityRole="header" onPress={openGame}>{game.title}</Text>
          {timing ? <Text style={styles.timing}>{timing}</Text> : null}
        </View>
      </View>
      <View style={styles.stripSlot}>{rows && rows.length ? <MemberStrip rows={rows} onPress={onPressProgress} /> : null}</View>
      {actions}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  hero: { gap: spacing.lg, borderRadius: radii.xxl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.card, padding: spacing.lg, ...decorPanel(decor, 'hero') },
  top: { flexDirection: 'row', gap: spacing.lg },
  coverWrap: { width: 116, alignSelf: 'flex-start', borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.zinc900 },
  cover: { width: '100%', aspectRatio: 3 / 4 },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  coverEmptyText: { color: colors.zinc400, textAlign: 'center', fontWeight: '700' },
  info: { flex: 1, minWidth: 0, gap: spacing.xs },
  name: { fontSize: 14, color: colors.zinc400 },
  title: { ...typography.h1, fontSize: 26, lineHeight: 30, color: colors.foreground },
  timing: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  stripSlot: { minHeight: 56 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.md },
  group: { alignItems: 'flex-start', gap: 6 },
  groupLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  groupLabel: { fontSize: 13, color: colors.zinc300, fontWeight: '600' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: colors.card },
  stackMore: { borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.zinc800, borderWidth: 2, borderColor: colors.card },
  stackMoreText: { fontSize: 11, fontWeight: '800', color: colors.zinc300 },
}));
