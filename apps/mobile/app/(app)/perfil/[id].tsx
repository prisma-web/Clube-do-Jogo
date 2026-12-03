import { Pressable, Share, Text } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ProfileTabs } from '@/features/profile/ProfileTabs';
import { ProfileVitrine } from '@/features/profile/ProfileVitrine';
import { getCanonicalProfileUrl } from '@/features/media/canonical-url';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useFollow, useProfileStats } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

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

      <ProfileTabs key={profileId} userId={profileId} own={isSelf} library={profileQuery.data!} />
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: spacing.lg, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  pillPrimary: { backgroundColor: colors.violet500, borderColor: colors.violet500 },
  pillLabel: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  pillLabelPrimary: { color: colors.primaryOn },
  error: { color: colors.red300, fontSize: 13, marginTop: spacing.sm },
}));
