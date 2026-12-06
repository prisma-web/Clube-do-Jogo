import { Linking, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { formatDate } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { useOpenRoute } from '@/hooks/use-open-route';
import { imageArrival } from '@/lib/image-arrival';
import { mediaUrl } from '@/lib/media';
import { getMobileSiteUrl } from '@/platform/config';
import { parsePushDestination } from '@/platform/push-navigation';
import { useStaffPost } from '@/state/explore-queries';
import { radii, spacing, themedStyles, typography } from '@/theme';

export default function StaffPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const post = useStaffPost(String(id));
  const loading = useLoadingHold(post.isLoading);
  return (
    <Screen edges={[]} onRefresh={() => void post.refetch()} refreshing={post.isRefetching}>
      <Stack.Screen options={{ title: 'Novidade' }} />
      {loading.hold ? <LoadingState label="Carregando texto…" visible={loading.visible} />
        : post.isError ? <ErrorState message={post.error.message} onRetry={() => void post.refetch()} />
          : post.data ? <Post post={post.data} />
            : <EmptyState icon="newspaper-outline" title="Texto indisponível" />}
    </Screen>
  );
}

function Post({ post }: { post: NonNullable<ReturnType<typeof useStaffPost>['data']> }) {
  const styles = useStyles();
  const openRoute = useOpenRoute();
  const cover = mediaUrl(post.cover_url);

  function openLink(link: string) {
    const destination = parsePushDestination(link);
    if (destination) openRoute(destination);
    else void Linking.openURL(link.startsWith('/') ? `${getMobileSiteUrl() ?? ''}${link}` : link).catch(() => undefined);
  }

  return (
    <View style={styles.post}>
      {cover ? <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" {...imageArrival(cover)} /> : null}
      <Text style={styles.title} accessibilityRole="header">{post.title}</Text>
      {post.published_at ? <Text style={styles.date}>{formatDate(post.published_at)}</Text> : null}
      {post.summary ? <Text style={styles.summary}>{post.summary}</Text> : null}
      {post.body ? <Text style={styles.body} selectable>{post.body}</Text> : null}
      {post.link ? <Button label="Abrir link" onPress={() => openLink(post.link!)} /> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  post: { gap: spacing.md },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: radii.lg, backgroundColor: colors.zinc900 },
  title: { ...typography.h2, fontSize: 24, lineHeight: 30, color: colors.foreground },
  date: { fontSize: 13, color: colors.zinc400 },
  summary: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.zinc300 },
  body: { fontSize: 16, lineHeight: 25, color: colors.foreground },
}));
