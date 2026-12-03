import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { ProfileEditSheet } from '@/features/profile/ProfileEditSheet';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { ProfileVitrine } from '@/features/profile/ProfileVitrine';
import { VitrineEditor } from '@/features/profile/VitrineEditor';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { RETROSPECTIVE_SEASON_HINT, retrospectiveViewParams } from '@/features/retrospective';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useProfile, useUpdateProfile } from '@/state/profile-queries';
import { radii, spacing, themedStyles, useThemeColors, pressedStyle } from '@/theme';

export default function ProfileScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { signOut, isDemo } = useApp();
  const profileQuery = useProfile();
  const badgesQuery = useClubBadges();
  const retrospective = getRetrospectiveAvailability();
  const updateProfile = useUpdateProfile();
  const [editOpen, setEditOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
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
        actions={
          <>
            <Pressable onPress={() => setEditOpen(true)} accessibilityRole="button" style={pressedStyle(styles.pill)}>
              <Ionicons name="pencil" size={15} color={colors.zinc300} />
              <Text style={styles.pillLabel}>Editar perfil</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/(app)/configuracoes')} accessibilityRole="button" accessibilityLabel="Ajustes" style={pressedStyle(styles.roundPill)}>
              <Ionicons name="settings-outline" size={18} color={colors.zinc300} />
            </Pressable>
          </>
        }
      />

      <BadgeShelf userId={person.id} own />

      <View style={styles.menu}>
        <MenuRow icon="book-outline" label="Seu diário" onPress={() => router.navigate('/(app)/(tabs)/diario')} />
        {!isDemo ? <MenuRow icon="images-outline" label="Editar vitrine" onPress={() => setVitrineOpen(true)} separated /> : null}
        {retrospective.active ? (
          <MenuRow
            icon="map-outline"
            label={`Sua retrospectiva ${retrospective.year}`}
            accessibilityLabel={`Abrir sua retrospectiva ${retrospective.year}. ${RETROSPECTIVE_SEASON_HINT}`}
            onPress={() => router.push({ pathname: '/(app)/retrospectiva/[year]', params: { year: String(retrospective.year), modo: retrospectiveViewParams.personal } })}
            separated
          />
        ) : null}
        <MenuRow icon="game-controller-outline" label="Consoles" value={data.platforms.length ? String(data.platforms.length) : undefined} onPress={() => setPlatformsOpen(true)} separated />
        <MenuRow icon="settings-outline" label="Ajustes" onPress={() => router.push('/(app)/configuracoes')} separated />
      </View>

      <Pressable
        onPress={() => void signOut().catch(error => Alert.alert('Não foi possível sair', error instanceof Error ? error.message : 'Tente novamente.'))}
        accessibilityRole="button"
        style={pressedStyle(styles.menu, styles.signOut)}
      >
        <Ionicons name="log-out-outline" size={18} color={colors.red300} />
        <Text style={styles.signOutLabel}>{isDemo ? 'Sair da demonstração' : 'Sair da conta'}</Text>
      </Pressable>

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
      {vitrineOpen ? <VitrineEditor userId={person.id} onClose={() => setVitrineOpen(false)} /> : null}
    </Screen>
  );
}

function MenuRow({ icon, label, accessibilityLabel, value, onPress, separated }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  accessibilityLabel?: string;
  value?: string;
  onPress: () => void;
  separated?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={pressedStyle(styles.row, separated && styles.separated)}>
      <Ionicons name={icon} size={20} color={colors.zinc300} />
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: spacing.md, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  pillLabel: { fontSize: 14, fontWeight: '700', color: colors.foreground },
  roundPill: { width: 38, height: 38, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  menu: { marginTop: spacing.xl, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50 },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.foreground },
  rowValue: { fontSize: 14, color: colors.zinc500 },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 50, marginTop: spacing.md },
  signOutLabel: { fontSize: 15, fontWeight: '700', color: colors.red300 },
}));
