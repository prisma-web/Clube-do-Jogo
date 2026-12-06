import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  GAME_STATUS_LABELS,
  GOTY_2026_SOURCE,
  activityGroupLabel,
  countGames,
  dayKey,
  formatAgo,
  formatDayMonth,
  formatTime,
  type CommunityLog,
  type StaffPostCard,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { GameCoverImage } from '@/components/GameCoverImage';
import { GameListRow } from '@/components/GameListRow';
import { useOpenGame } from '@/components/game-link';
import { Sheet, SheetFlatList } from '@/components/Sheet';
import { Stars } from '@/features/diary/Rating';
import { TgaEmblem, gotyColors } from '@/features/goty';
import { formatCeremonyDate } from '@/features/goty/goty-logic';
import { imageArrival } from '@/lib/image-arrival';
import { mediaUrl } from '@/lib/media';
import { GOTY_ROUTE } from '@/lib/nav-intent';
import { useApp } from '@/state/app-provider';
import { nextMeeting, useClubCycles, useClubMeetings } from '@/state/club-queries';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

const GROUP_COVERS = 4;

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
    <View style={styles.strip}>
      {game ? <GameCoverImage game={game} style={styles.stripCover} /> : <View style={styles.stripCover} />}
      <Pressable onPress={() => navigate('/(app)/(tabs)/clube')} accessibilityRole="link" style={pressedStyle(styles.stripLink)}>
        <View style={styles.text}>
          <Text style={styles.strong} numberOfLines={1}>{club?.name ?? 'Meu clube'}</Text>
          <Text style={styles.detail} numberOfLines={1}>{when ?? ' '}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.zinc400} />
      </Pressable>
    </View>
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

function UserAvatar({ user }: { user: CommunityLog['user'] }) {
  const { push } = useRouter();
  return (
    <Pressable
      onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: user.id } })}
      accessibilityRole="link"
      accessibilityLabel={`Perfil de ${user.name}`}
      hitSlop={4}
      style={pressedStyle()}
    >
      <Avatar uri={user.avatar_url} crop={user.avatar_crop} name={user.name} size={36} />
    </Pressable>
  );
}

function GroupCard({ item, group }: { item: CommunityLog; group: NonNullable<CommunityLog['group']> }) {
  const styles = useStyles();
  const [open, setOpen] = useState<boolean | null>(null);
  const { user } = item;
  const label = activityGroupLabel(group);
  const covers = group.items.slice(0, GROUP_COVERS);
  const hidden = group.count - covers.length;
  const unlisted = group.count - group.items.length;
  const openList = () => setOpen(true);
  return (
    <View style={styles.log}>
      <UserAvatar user={user} />
      <View style={styles.group}>
        <Pressable onPress={openList} accessibilityRole="button" accessibilityLabel={`${user.name} ${label}. Ver a lista`} style={pressedStyle()}>
          <Text style={styles.detail} numberOfLines={2}>
            <Text style={styles.name}>{user.name}</Text>
            {` ${label}`}
          </Text>
        </Pressable>
        <View style={styles.covers}>
          {covers.map(({ id, game }) => <GameCoverImage key={id} game={game} recycle style={styles.logCover} />)}
          {hidden > 0 ? (
            <Pressable onPress={openList} accessibilityRole="button" accessibilityLabel={`Ver os outros ${countGames(hidden)}`} hitSlop={8} style={pressedStyle()}>
              <Text style={styles.strong}>{`+${hidden}`}</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={openList} accessible={false} style={pressedStyle()}>
          <Text style={styles.detail}>{formatAgo(item.created_at)}</Text>
        </Pressable>
      </View>
      {open === null ? null : <Sheet visible={open} title={user.name} description={label} onClose={() => setOpen(false)} fullHeight>
        <GroupList items={group.items} unlisted={unlisted} />
      </Sheet>}
    </View>
  );
}

function GroupList({ items, unlisted }: { items: NonNullable<CommunityLog['group']>['items']; unlisted: number }) {
  const styles = useStyles();
  const openGame = useOpenGame();
  return (
    <SheetFlatList
      data={items}
      keyExtractor={entry => entry.id}
      contentContainerStyle={styles.groupList}
      renderItem={({ item: { game, log } }) => (
        <GameListRow game={game} status={log.status_after} rating={log.rating} onPress={() => openGame(game.id)} />
      )}
      ListFooterComponent={unlisted > 0 ? <Text style={styles.groupRest}>{`e mais ${countGames(unlisted)}`}</Text> : undefined}
    />
  );
}

export function LogCard({ item }: { item: CommunityLog }) {
  return item.group ? <GroupCard item={item} group={item.group} /> : <SingleLogCard item={item} />;
}

function SingleLogCard({ item }: { item: CommunityLog }) {
  const styles = useStyles();
  const { push } = useRouter();
  const { user, game, log } = item;
  return (
    <View style={styles.log}>
      <UserAvatar user={user} />
      <Pressable onPress={() => push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } })} accessibilityRole="link" style={pressedStyle(styles.logBody)}>
        <View style={styles.text}>
          <Text style={styles.detail} numberOfLines={1}>
            <Text style={styles.name}>{user.name}</Text>
            {log.status_after ? `  ${GAME_STATUS_LABELS[log.status_after]}` : null}
          </Text>
          <Text style={styles.strong} numberOfLines={1}>{game.title}</Text>
          <Stars rating={log.rating} size={12} />
          {log.review ? (
            log.spoiler
              ? <Text style={styles.detail}>Resenha com spoilers</Text>
              : <Text style={styles.review} numberOfLines={3}>{log.review}</Text>
          ) : null}
          <Text style={styles.detail}>{formatAgo(item.created_at)}</Text>
        </View>
        <GameCoverImage game={game} opens={false} recycle style={styles.logCover} />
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
  stripLink: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
  group: { flex: 1, minWidth: 0, gap: spacing.sm },
  covers: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  groupList: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  groupRest: { paddingVertical: spacing.lg, fontSize: 14, textAlign: 'center', color: colors.zinc400 },
  review: { fontSize: 14, lineHeight: 20, color: colors.zinc300 },
  logCover: { width: 48, height: 64, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
}));
