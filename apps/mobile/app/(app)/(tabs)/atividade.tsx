import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import {
  GAME_STATUS_LABELS,
  countGames,
  formatAgo,
  isNotificationKind,
  notificationText,
  type FriendActivityItem,
  type UserNotification,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/Avatar';
import { SwipeTabs, type SwipeTabOption } from '@/components/SwipeTabs';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { Stars } from '@/features/diary/Stars';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { useTabScrollToTop } from '@/hooks/use-tab-scroll-to-top';
import { parsePushDestination, pushDestinationClubSlug } from '@/platform/push-navigation';
import { useApp } from '@/state/app-provider';
import { useFriendActivity, useMarkNotificationsRead, useNotifications } from '@/state/diary-queries';
import { decorSquare, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

type Tab = 'notificacoes' | 'amigos';

export default function ActivityScreen() {
  const styles = useStyles();
  const { isDemo } = useApp();
  const [tab, setTab, tabStatus] = usePersistentState<Tab>('clube-do-jogo:mobile:activity-tab', 'notificacoes');
  const notifications = useNotifications();
  const unread = notifications.data?.filter(item => !item.read_at).length ?? 0;
  const options: ReadonlyArray<SwipeTabOption<Tab>> = [
    { value: 'notificacoes', label: unread ? `Notificações · ${unread}` : 'Notificações' },
    { value: 'amigos', label: 'Amigos' },
  ];
  return (
    <Screen scroll={false} contentContainerStyle={styles.noPad}>
      <Text style={styles.pageTitle}>Atividade</Text>
      {tabStatus.hydrated ? (
        <SwipeTabs options={options} value={tab} onChange={setTab} fill barStyle={styles.segmented} accessibilityLabel="Seções da atividade">
          {item => isDemo ? (
            <EmptyState icon="notifications-outline" title="Sem atividade na demonstração" />
          ) : item === 'notificacoes' ? (
            <Notifications query={notifications} />
          ) : (
            <Friends />
          )}
        </SwipeTabs>
      ) : null}
    </Screen>
  );
}

function Notifications({ query }: { query: ReturnType<typeof useNotifications> }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { clubs, clubId, selectClub } = useApp();
  const markRead = useMarkNotificationsRead();
  const listRef = useTabScrollToTop<FlatList<UserNotification>>();
  const items = query.data ?? [];
  const unread = items.some(item => !item.read_at);

  async function open(notification: UserNotification) {
    if (!notification.read_at) markRead.mutate([notification.id]);
    const intent = parsePushDestination(notification.href);
    if (!intent) return;
    const slug = pushDestinationClubSlug(notification.href);
    const club = slug ? clubs.find(item => item.slug === slug) : null;
    if (club && club.id !== clubId) await selectClub(club.id).catch(() => undefined);
    router.push(intent as Href);
  }

  const loading = useLoadingHold(query.isLoading);
  if (loading.hold) return <LoadingState label="Carregando notificações…" visible={loading.visible} />;
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!items.length) return <EmptyState icon="notifications-outline" title="Nenhuma notificação" />;
  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={item => item.id}
      contentContainerStyle={styles.list}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      ListHeaderComponent={unread ? (
        <Pressable onPress={() => markRead.mutate(undefined)} accessibilityRole="button" style={styles.markAll} hitSlop={8}>
          <Text style={styles.markAllLabel}>Marcar todas como lidas</Text>
        </Pressable>
      ) : null}
      renderItem={({ item }) => {
        const detail = notificationDetail(item);
        return (
          <Pressable onPress={() => void open(item)} accessibilityRole="button" style={({ pressed }) => [styles.row, !item.read_at && styles.rowUnread, pressed && styles.pressed]}>
            <View style={[styles.dot, !item.read_at && { backgroundColor: colors.violet400 }]} accessibilityLabel={item.read_at ? undefined : 'Não lida'} />
            <View style={styles.text}>
              <Text style={[styles.title, !item.read_at && styles.titleUnread]}>
                {isNotificationKind(item.kind) ? notificationText(item) : 'Novidade no clube'}
              </Text>
              {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
              <Text style={styles.when}>{formatAgo(item.created_at)}</Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function notificationDetail(notification: UserNotification) {
  const { payload, kind } = notification;
  const parts: string[] = [];
  if (kind.startsWith('message_') && payload.preview) parts.push(`“${payload.preview}”`);
  if (kind.startsWith('meeting_') && payload.location_name) parts.push(String(payload.location_name));
  if (payload.club_name) parts.push(payload.club_name);
  return parts.join(' · ');
}

function Friends() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const feed = useFriendActivity();
  const listRef = useTabScrollToTop<FlatList<FriendActivityItem>>();
  const items = useMemo(() => feed.data?.pages.flatMap(page => page.items) ?? [], [feed.data]);
  const following = feed.data?.pages[0]?.following_count ?? 0;

  const loading = useLoadingHold(feed.isLoading);
  if (loading.hold) return <LoadingState label="Carregando atividade…" visible={loading.visible} />;
  if (feed.isError) return <ErrorState message={feed.error.message} onRetry={() => void feed.refetch()} />;
  if (!items.length) {
    return (
      <EmptyState
        icon="people-outline"
        title={following ? 'Nada novo de quem você segue' : 'Você ainda não segue ninguém'}
        description={following ? undefined : 'Abra o perfil de alguém do seu clube e toque em Seguir.'}
      />
    );
  }
  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={(item: FriendActivityItem) => `${item.kind}:${item.id}`}
      contentContainerStyle={styles.list}
      refreshing={feed.isRefetching}
      onRefresh={() => void feed.refetch()}
      onEndReached={() => { if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage(); }}
      onEndReachedThreshold={0.5}
      ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={colors.violet400} style={styles.footer} /> : null}
      renderItem={({ item }) => (
        <View style={styles.feedItem}>
          <Pressable onPress={() => router.push({ pathname: '/(app)/perfil/[id]', params: { id: item.user.id } })} accessibilityRole="button" accessibilityLabel={`Perfil de ${item.user.name}`}>
            <Avatar uri={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} size={36} />
          </Pressable>
          {item.kind === 'log' ? (
            <Pressable
              onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
              accessibilityRole="button"
              style={styles.feedBody}
            >
              <View style={styles.text}>
                <Text style={styles.detail} numberOfLines={1}>
                  <Text style={styles.name}>{item.user.name}</Text>
                  {item.log.status_after ? ` · ${GAME_STATUS_LABELS[item.log.status_after]}` : ' registrou'}
                </Text>
                <Text style={styles.title} numberOfLines={1}>{item.game.title}</Text>
                <View style={styles.marks}>
                  <Stars rating={item.log.rating} size={12} />
                  {item.log.liked ? <Ionicons name="heart" size={12} color={colors.pink400} /> : null}
                </View>
                {item.log.review && !item.log.spoiler ? <Text style={styles.review} numberOfLines={3}>{item.log.review}</Text> : null}
                {item.log.review && item.log.spoiler ? <Text style={styles.detail}>Resenha com spoilers</Text> : null}
                <Text style={styles.when}>{formatAgo(item.created_at)}</Text>
              </View>
              <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.cover} contentFit="cover" />
            </Pressable>
          ) : (
            <View style={styles.text}>
              <Text style={styles.detail} numberOfLines={1}><Text style={styles.name}>{item.user.name}</Text> criou uma lista</Text>
              <Text style={styles.title} numberOfLines={1}>{item.list.title}</Text>
              <Text style={styles.detail}>{countGames(item.list.item_count)}</Text>
              <Text style={styles.when}>{formatAgo(item.created_at)}</Text>
            </View>
          )}
        </View>
      )}
    />
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  pageTitle: { ...typography.h1, color: colors.foreground, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  segmented: { marginHorizontal: spacing.lg, marginVertical: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.sm },
  markAll: { alignSelf: 'flex-end', paddingVertical: spacing.xs },
  markAllLabel: { fontSize: 13, fontWeight: '700', color: colors.violet300 },
  row: { flexDirection: 'row', gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, padding: spacing.md, ...decorSquare(decor) },
  rowUnread: { backgroundColor: colors.zinc900 },
  pressed: { backgroundColor: colors.surface },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, color: colors.zinc300 },
  titleUnread: { color: colors.foreground, fontWeight: '700' },
  name: { fontWeight: '800', color: colors.foreground },
  detail: { fontSize: 13, color: colors.zinc400 },
  when: { fontSize: 12, color: colors.zinc500, marginTop: 2 },
  footer: { paddingVertical: spacing.lg },
  feedItem: { flexDirection: 'row', gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, padding: spacing.md, ...decorSquare(decor) },
  feedBody: { flex: 1, flexDirection: 'row', gap: spacing.md },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 14 },
  review: { fontSize: 14, color: colors.zinc300, lineHeight: 20 },
  cover: { width: 48, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
}));
