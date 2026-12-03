import { FlatList, Pressable, Text } from 'react-native';
import { parsePushDestination, pushDestinationClubSlug } from '@/platform/push-navigation';
import type { NotificationEntry } from '@clube-do-jogo/data';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { NotificationRow } from '@/features/notifications/NotificationRow';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useOpenRoute } from '@/hooks/use-open-route';
import { useApp } from '@/state/app-provider';
import { useMarkNotificationsRead, useNotifications } from '@/state/diary-queries';
import { spacing, themedStyles } from '@/theme';

export default function NotificationsScreen() {
  const styles = useStyles();
  const { isDemo } = useApp();
  return (
    <Screen scroll={false} edges={[]} contentContainerStyle={styles.noPad}>
      {isDemo ? <EmptyState icon="notifications-outline" title="Sem notificações na demonstração" /> : <Notifications />}
    </Screen>
  );
}

function Notifications() {
  const styles = useStyles();
  const openRoute = useOpenRoute();
  const { clubs, clubId, selectClub } = useApp();
  const query = useNotifications();
  const markRead = useMarkNotificationsRead();
  const items = query.data ?? [];
  const unread = items.some(item => !item.read_at);

  async function open(notification: NotificationEntry) {
    if (!notification.read_at) markRead.mutate([notification.id]);
    const intent = parsePushDestination(notification.href);
    if (!intent) return;
    const slug = pushDestinationClubSlug(notification.href);
    const club = slug ? clubs.find(item => item.slug === slug) : null;
    if (club && club.id !== clubId) await selectClub(club.id).catch(() => undefined);
    openRoute(intent);
  }

  const loading = useLoadingHold(query.isLoading);
  if (loading.hold) return <LoadingState label="Carregando notificações…" visible={loading.visible} />;
  if (query.isError) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />;
  if (!items.length) return <EmptyState icon="notifications-outline" title="Nenhuma notificação" />;
  return (
    <FlatList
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
      renderItem={({ item }) => <NotificationRow notification={item} showClub={clubs.length > 1} onPress={() => void open(item)} />}
    />
  );
}

const useStyles = themedStyles(colors => ({
  noPad: { paddingHorizontal: 0, paddingTop: 0 },
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl * 2, gap: spacing.sm },
  markAll: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  markAllLabel: { fontSize: 13, fontWeight: '700', color: colors.violet300 },
}));
