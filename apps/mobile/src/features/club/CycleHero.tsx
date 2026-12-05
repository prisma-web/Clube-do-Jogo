import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  CLUB_PROGRESS_LABELS,
  cycleGameName,
  cycleTiming,
  groupProgress,
  type ClubCycle,
  type Game,
  type ProgressStatus,
  openGameLabel,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Avatar } from '@/components/Avatar';
import { GameCoverImage } from '@/components/GameCoverImage';
import { useOpenGame } from '@/components/game-link';
import { decorPanel, decorSquare, pressedStyle, radii, spacing, themedStyles, typography, useThemeColors, useThemeFinish } from '@/theme';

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

const FACE = 34;
const MAX_FACES = 7;

function MemberFaces({ rows, onPress }: { rows: readonly ProgressRow[]; onPress?: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const ordered = groupProgress(rows).flatMap(group => group.rows);
  const shown = ordered.slice(0, ordered.length > MAX_FACES ? MAX_FACES - 1 : MAX_FACES);
  const rest = ordered.length - shown.length;
  const label = `Progresso do clube: ${ordered.map(row => `${row.profile?.name || 'Membro'}, ${CLUB_PROGRESS_LABELS[row.status].toLowerCase()}`).join('; ')}`;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'summary'} accessibilityLabel={label} style={pressedStyle(styles.faces)}>
      {shown.map(row => (
        <View key={row.user_id}>
          <Avatar uri={row.profile?.avatar_url} crop={row.profile?.avatar_crop as never} name={row.profile?.name} size={FACE} />
          {row.status === 'not_started' ? null : (
            <View style={[styles.mark, { backgroundColor: row.status === 'finished' ? colors.emerald400 : colors.sky400 }]}>
              <Ionicons name={row.status === 'finished' ? 'checkmark' : 'play'} size={10} color={colors.card} />
            </View>
          )}
        </View>
      ))}
      {rest > 0 ? <View style={styles.moreFaces}><Text style={styles.moreFacesText}>+{rest}</Text></View> : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.zinc400} style={styles.facesArrow} /> : null}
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
  const finish = useThemeFinish();
  const cover = game.image_url?.trim() || null;
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  const open = useOpenGame();
  const openGame = () => open(game.id);

  return (
    <View style={styles.hero} accessibilityLabel={`${name}: ${game.title}`}>
      <View style={[styles.backdrop, styles.panel]} pointerEvents="none">
        {cover ? <Image source={{ uri: gameCoverUrl(cover) }} style={styles.glow} contentFit="cover" blurRadius={40} accessible={false} /> : null}
        <View style={styles.shade} />
        <View style={[StyleSheet.absoluteFill, finish.card]} />
      </View>
      <View style={styles.top}>
        <Pressable onPress={openGame} accessibilityRole="button" accessibilityLabel={openGameLabel(game.title)} style={styles.coverWrap}>
          {cover ? (
            <GameCoverImage game={game} opens={false} style={styles.cover} />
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
      {actions}
      {rows?.length ? <MemberFaces rows={rows} onPress={onPressProgress} /> : actions ? <View style={styles.faces} /> : null}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  hero: { gap: spacing.lg, borderRadius: radii.xxl, borderWidth: 1, borderColor: colors.hairline, padding: spacing.lg, ...decorPanel(decor, 'hero') },
  backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: radii.xxl, ...decorSquare(decor) },
  panel: { backgroundColor: decor?.panel ?? colors.card },
  glow: { ...StyleSheet.absoluteFill, opacity: 0.22 },
  shade: { ...StyleSheet.absoluteFill, experimental_backgroundImage: `linear-gradient(180deg, ${decor?.panel ?? colors.card} 40%, ${decor?.panel ?? colors.card}00)` },
  top: { flexDirection: 'row', gap: spacing.lg },
  coverWrap: { width: 116, alignSelf: 'flex-start', borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.zinc900 },
  cover: { width: '100%', aspectRatio: 3 / 4 },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  coverEmptyText: { color: colors.zinc400, textAlign: 'center', fontWeight: '700' },
  info: { flex: 1, minWidth: 0, gap: spacing.xs },
  name: { fontSize: 14, color: colors.zinc400 },
  title: { ...typography.h1, fontSize: 26, lineHeight: 30, color: colors.foreground },
  timing: { fontSize: 14, fontWeight: '600', color: colors.foreground },
  faces: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  mark: { position: 'absolute', right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  moreFaces: { width: FACE, height: FACE, borderRadius: FACE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.zinc800 },
  moreFacesText: { fontSize: 12, fontWeight: '700', color: colors.zinc300 },
  facesArrow: { marginLeft: 'auto' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: colors.card },
  stackMore: { borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.zinc800, borderWidth: 2, borderColor: colors.card },
  stackMoreText: { fontSize: 11, fontWeight: '800', color: colors.zinc300 },
}));
