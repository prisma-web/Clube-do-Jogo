import { useMemo } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { parseDay } from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { Stars } from '@/features/diary/Stars';
import { ProfileVitrine } from '@/features/profile/ProfileVitrine';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { getCanonicalProfileUrl } from '@/features/media/canonical-url';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useDiaryLogs, useFollow, useProfileStats } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

const dayFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

export default function MemberProfileScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profileId = String(id);
  const { userId } = useApp();
  const isSelf = profileId === userId;
  const profileQuery = useProfile(profileId);
  const stats = useProfileStats(profileId);
  const follow = useFollow();
  const badgesQuery = useClubBadges();
  const logs = useDiaryLogs(profileId);
  const recent = useMemo(() => logs.data?.pages[0]?.entries.slice(0, 8) ?? [], [logs.data]);

  if (profileQuery.isLoading) return <Screen edges={[]}><LoadingState label="Carregando perfil…" /></Screen>;
  if (profileQuery.isError) {
    return <Screen edges={[]}><ErrorState message={profileQuery.error.message} onRetry={() => profileQuery.refetch()} /></Screen>;
  }
  const profile = profileQuery.data?.profile;
  if (!profile) {
    return (
      <Screen edges={[]}>
        <EmptyState icon="lock-closed-outline" title="Perfil indisponível" description="Esta conta pode não existir mais ou não estar visível para você." />
      </Screen>
    );
  }

  const visible = stats.data?.visible ? stats.data : null;
  const following = visible?.is_following ?? false;

  async function shareProfile() {
    const url = getCanonicalProfileUrl(profileId);
    if (!url) return;
    try {
      await Share.share({ message: url, url });
    } catch {
    }
  }

  return (
    <Screen edges={[]} onRefresh={() => { void profileQuery.refetch(); void stats.refetch(); void badgesQuery.refetch(); }} refreshing={profileQuery.isRefetching}>
      <Stack.Screen
        options={{
          title: profile.name || 'Perfil',
          headerRight: () => (
            <Pressable onPress={() => void shareProfile()} accessibilityRole="button" accessibilityLabel="Compartilhar perfil" hitSlop={8}>
              <Ionicons name="share-outline" size={20} color={colors.zinc300} />
            </Pressable>
          ),
        }}
      />
      <ProfileVitrine
        userId={profileId}
        name={profile.name}
        bio={profile.bio}
        avatarUrl={profile.avatar_url}
        avatarCrop={profile.avatar_crop}
        actions={isSelf ? (
          <Pressable onPress={() => router.navigate('/(app)/(tabs)/perfil')} accessibilityRole="button" style={styles.pill}>
            <Text style={styles.pillLabel}>Esse é você</Text>
          </Pressable>
        ) : visible ? (
          <Pressable
            onPress={() => follow.mutate({ userId: profileId, follow: !following })}
            disabled={follow.isPending}
            accessibilityRole="button"
            accessibilityState={{ selected: following }}
            style={[styles.pill, !following && styles.pillPrimary]}
          >
            <Ionicons name={following ? 'checkmark' : 'person-add-outline'} size={15} color={following ? colors.zinc300 : colors.primaryOn} />
            <Text style={[styles.pillLabel, !following && styles.pillLabelPrimary]}>{following ? 'Seguindo' : 'Seguir'}</Text>
          </Pressable>
        ) : null}
      />
      {follow.error ? <Text style={styles.error}>{follow.error.message}</Text> : null}

      <View style={styles.badges}>
        <BadgeShelf userId={profileId} own={isSelf} />
      </View>

      {recent.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Diário recente</Text>
          <View style={styles.card}>
            {recent.map((entry, index) => (
              <Pressable
                key={entry.id}
                onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: entry.game.id } })}
                accessibilityRole="button"
                style={[styles.row, index > 0 && styles.separated]}
              >
                <Image source={{ uri: gameCoverUrl(entry.game.image_url) }} style={styles.thumb} contentFit="cover" />
                <View style={styles.text}>
                  <Text style={styles.title} numberOfLines={1}>{entry.game.title}</Text>
                  <View style={styles.marks}>
                    <Stars rating={entry.rating} size={11} />
                    {entry.liked ? <Ionicons name="heart" size={11} color={colors.pink400} /> : null}
                  </View>
                </View>
                <Text style={styles.when}>{dayFormat.format(parseDay(entry.played_on)).replace('.', '')}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: spacing.lg, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  pillPrimary: { backgroundColor: colors.violet500, borderColor: colors.violet500 },
  pillLabel: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  pillLabelPrimary: { color: colors.primaryOn },
  error: { color: colors.red300, fontSize: 13, marginTop: spacing.sm },
  badges: { marginTop: spacing.xl },
  section: { gap: spacing.sm, marginTop: spacing.xl },
  sectionTitle: { ...typography.h3, fontSize: 18, color: colors.foreground },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  thumb: { width: 36, aspectRatio: 3 / 4, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 12 },
  when: { fontSize: 12, color: colors.zinc500 },
}));
