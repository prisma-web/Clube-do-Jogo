import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  GAME_STATUS_LABELS,
  GOTY_2026_SOURCE,
  dayKey,
  formatAgo,
  formatDayMonth,
  formatTime,
  type CommunityLog,
  type StaffPostCard,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Stars } from '@/features/diary/Stars';
import { TgaEmblem, gotyColors } from '@/features/goty';
import { formatCeremonyDate } from '@/features/goty/goty-logic';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl, mediaUrl } from '@/lib/media';
import { GOTY_ROUTE } from '@/lib/nav-intent';
import { useApp } from '@/state/app-provider';
import { nextMeeting, useClubCycles, useClubMeetings } from '@/state/club-queries';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export function ClubStrip() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { navigate } = useRouter();
  const { club, clubId, isDemo } = useApp();
  const game = useClubCycles().data?.cycles.find(cycle => cycle.status === 'active')?.game;
  const meeting = nextMeeting(useClubMeetings().data);
  if (!clubId && !isDemo) return null;
  const when = meeting?.starts_at
    ? `Encontro ${formatDayMonth(dayKey(meeting.starts_at))}, ${formatTime(meeting.starts_at)}`
    : meeting ? 'Encontro com data em votação' : game?.title;
  return (
    <Pressable onPress={() => navigate('/(app)/(tabs)/clube')} accessibilityRole="link" style={pressedStyle(styles.strip)}>
      {game
        ? <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.stripCover} contentFit="cover" accessibilityLabel={game.title} />
        : <View style={styles.stripCover} />}
      <View style={styles.text}>
        <Text style={styles.strong} numberOfLines={1}>{club?.name ?? 'Meu clube'}</Text>
        <Text style={styles.detail} numberOfLines={1}>{when ?? ' '}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.zinc400} />
    </Pressable>
  );
}

export function GotyCard() {
  const { push } = useRouter();
  return (
    <Pressable onPress={() => push(GOTY_ROUTE)} accessibilityRole="link" style={pressedStyle(gotyStyles.card)}>
      <TgaEmblem size={44} />
      <View style={gotyStyles.text}>
        <Text style={gotyStyles.title}>GOTY 2026</Text>
        <Text style={gotyStyles.detail}>Bolão e Seu GOTY</Text>
        <Text style={gotyStyles.detail}>{formatCeremonyDate(GOTY_2026_SOURCE.ceremonyAt)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={gotyColors.goldStrong} />
    </Pressable>
  );
}

export function PostCard({ post }: { post: StaffPostCard }) {
  const styles = useStyles();
  const { push } = useRouter();
  const cover = mediaUrl(post.cover_url);
  return (
    <Pressable
      onPress={() => push({ pathname: '/(app)/novidades/[id]', params: { id: post.id } })}
      accessibilityRole="link"
      style={pressedStyle(styles.post)}
    >
      {cover ? <Image source={{ uri: cover }} style={styles.postCover} contentFit="cover" {...imageArrival(cover)} /> : null}
      <View style={styles.postText}>
        <Text style={styles.postTitle} numberOfLines={2}>{post.title}</Text>
        {post.summary ? <Text style={styles.review} numberOfLines={2}>{post.summary}</Text> : null}
      </View>
    </Pressable>
  );
}

export function LogCard({ item }: { item: CommunityLog }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { push } = useRouter();
  const { user, game, log } = item;
  return (
    <View style={styles.log}>
      <Pressable
        onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: user.id } })}
        accessibilityRole="link"
        accessibilityLabel={`Perfil de ${user.name}`}
        hitSlop={4}
        style={pressedStyle()}
      >
        <Avatar uri={user.avatar_url} crop={user.avatar_crop} name={user.name} size={36} />
      </Pressable>
      <Pressable onPress={() => push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })} accessibilityRole="link" style={pressedStyle(styles.logBody)}>
        <View style={styles.text}>
          <Text style={styles.detail} numberOfLines={1}>
            <Text style={styles.name}>{user.name}</Text>
            {log.status_after ? `  ${GAME_STATUS_LABELS[log.status_after]}` : null}
          </Text>
          <Text style={styles.strong} numberOfLines={1}>{game.title}</Text>
          {log.rating || log.liked ? (
            <View style={styles.marks}>
              <Stars rating={log.rating} size={12} />
              {log.liked ? <Ionicons name="heart" size={12} color={colors.pink400} accessibilityLabel="Curtiu" /> : null}
            </View>
          ) : null}
          {log.review ? (
            log.spoiler
              ? <Text style={styles.detail}>Resenha com spoilers</Text>
              : <Text style={styles.review} numberOfLines={3}>{log.review}</Text>
          ) : null}
          <Text style={styles.detail}>{formatAgo(item.created_at)}</Text>
        </View>
        <Image source={{ uri: gameCoverUrl(game.image_url) }} recyclingKey={game.id} style={styles.logCover} contentFit="cover" />
      </Pressable>
    </View>
  );
}

const gotyStyles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: gotyColors.goldBorder,
    backgroundColor: gotyColors.stageRaised,
  },
  text: { flex: 1, gap: 2 },
  title: { ...typography.h2, color: gotyColors.textStrong },
  detail: { fontSize: 13, color: gotyColors.textMuted },
});

const useStyles = themedStyles((colors, { decor }) => ({
  strip: { height: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, marginBottom: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, ...decorSquare(decor) },
  stripCover: { width: 36, height: 48, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  strong: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  name: { fontWeight: '700', color: colors.zinc300 },
  detail: { fontSize: 13, color: colors.zinc400 },
  post: { marginBottom: spacing.md, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.card, ...decorSquare(decor) },
  postCover: { width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.zinc900 },
  postText: { padding: spacing.lg, gap: spacing.xs },
  postTitle: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: colors.foreground },
  log: { flexDirection: 'row', gap: spacing.md, padding: spacing.md, marginBottom: spacing.sm, borderRadius: radii.lg, backgroundColor: colors.card, ...decorSquare(decor) },
  logBody: { flex: 1, flexDirection: 'row', gap: spacing.md },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  review: { fontSize: 14, lineHeight: 20, color: colors.zinc300 },
  logCover: { width: 48, height: 64, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
}));
