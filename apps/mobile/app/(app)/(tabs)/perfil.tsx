import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { ProfileEditSheet } from '@/features/profile/ProfileEditSheet';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { ProfileTabs } from '@/features/profile/ProfileTabs';
import { ProfileVitrine } from '@/features/profile/ProfileVitrine';
import { FavoritesSheet } from '@/features/profile/FavoritesSheet';
import { shareProfile } from '@/features/profile/share-profile';
import { VitrineEditor } from '@/features/profile/VitrineEditor';
import { RETROSPECTIVE_SEASON_HINT, retrospectiveViewParams } from '@/features/retrospective';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useFavorites } from '@/state/diary-queries';
import { useProfile, useUpdateProfile } from '@/state/profile-queries';
import { radii, spacing, themedStyles, useThemeColors, pressedStyle } from '@/theme';

export default function ProfileScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { isDemo } = useApp();
  const profileQuery = useProfile();
  const badgesQuery = useClubBadges();
  const retrospective = getRetrospectiveAvailability();
  const updateProfile = useUpdateProfile();
  const [editOpen, setEditOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const favorites = useFavorites();
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [vitrineOpen, setVitrineOpen] = useState(false);

  const loading = useLoadingHold(profileQuery.isLoading);
  if (loading.hold) return <Screen><LoadingState label="Carregando perfil…" visible={loading.visible} /></Screen>;
  if (profileQuery.isError) {
    return <Screen><ErrorState message={profileQuery.error.message} onRetry={() => profileQuery.refetch()} /></Screen>;
  }
  const data = profileQuery.data;
  if (!data?.profile) {
    return <Screen><EmptyState icon="person-outline" title="Perfil não encontrado" description="Tente novamente em instantes." /></Screen>;
  }
  const person = data.profile;

  function saveProfile(input: { name: string; bio: string; avatarUrl: string | null }) {
    updateProfile.mutate(
      {
        name: input.name.trim() || null,
        bio: input.bio.trim() || null,
        avatar_url: input.avatarUrl,
        avatar_crop: input.avatarUrl === person.avatar_url ? person.avatar_crop ?? null : null,
      },
      { onSuccess: () => setEditOpen(false) },
    );
  }

  return (
    <Screen edges={[]} onRefresh={() => Promise.all([profileQuery.refetch(), badgesQuery.refetch()])} refreshing={profileQuery.isRefetching || badgesQuery.isRefetching}>
      <ProfileVitrine
        userId={person.id}
        name={person.name}
        bio={person.bio}
        avatarUrl={person.avatar_url}
        avatarCrop={person.avatar_crop}
        onEditFavorites={() => setFavoritesOpen(true)}
        actions={
          <>
            <Pressable hitSlop={3} onPress={() => setEditOpen(true)} accessibilityRole="button" style={pressedStyle(styles.pill)}>
              <Ionicons name="pencil" size={15} color={colors.zinc300} />
              <Text style={styles.pillLabel}>Editar perfil</Text>
            </Pressable>
            {!isDemo ? (
              <Pressable onPress={() => setVitrineOpen(true)} accessibilityRole="button" accessibilityLabel="Editar capa do perfil" hitSlop={3} style={pressedStyle(styles.pill)}>
                <Ionicons name="images-outline" size={15} color={colors.zinc300} />
                <Text style={styles.pillLabel}>Capa</Text>
              </Pressable>
            ) : null}
            {!isDemo ? (
              <Pressable hitSlop={3} onPress={() => void shareProfile(person.id)} accessibilityRole="button" accessibilityLabel="Compartilhar perfil" style={pressedStyle(styles.roundPill)}>
                <Ionicons name="share-social-outline" size={18} color={colors.zinc300} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={3} onPress={() => router.push('/(app)/configuracoes')} accessibilityRole="button" accessibilityLabel="Ajustes" style={pressedStyle(styles.roundPill)}>
              <Ionicons name="settings-outline" size={18} color={colors.zinc300} />
            </Pressable>
          </>
        }
      />

      {retrospective.active ? (
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/retrospectiva/[year]', params: { year: String(retrospective.year), modo: retrospectiveViewParams.personal } })}
          accessibilityRole="button"
          accessibilityLabel={`Abrir sua retrospectiva ${retrospective.year}. ${RETROSPECTIVE_SEASON_HINT}`}
          style={pressedStyle(styles.row)}
        >
          <Ionicons name="map-outline" size={20} color={colors.zinc300} />
          <Text style={styles.rowLabel}>Sua retrospectiva {retrospective.year}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
        </Pressable>
      ) : null}

      <ProfileTabs userId={person.id} own library={data} onEditPlatforms={() => setPlatformsOpen(true)} />

      {editOpen ? (
        <ProfileEditSheet
          visible
          profile={person}
          saving={updateProfile.isPending}
          error={updateProfile.error?.message}
          onClose={() => setEditOpen(false)}
          onSave={saveProfile}
        />
      ) : null}
      <PlatformPicker visible={platformsOpen} onClose={() => setPlatformsOpen(false)} />
      {favoritesOpen && favorites.data ? <FavoritesSheet entries={favorites.data} onClose={() => setFavoritesOpen(false)} /> : null}
      {vitrineOpen ? <VitrineEditor userId={person.id} onClose={() => setVitrineOpen(false)} /> : null}
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: spacing.md, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  pillLabel: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  roundPill: { width: 38, height: 38, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50, marginTop: spacing.lg, paddingHorizontal: spacing.md, borderRadius: radii.xl, backgroundColor: colors.surfaceSoft },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
}));
