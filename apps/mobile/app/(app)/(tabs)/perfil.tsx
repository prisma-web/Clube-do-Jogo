import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppHeader } from '@/components/AppHeader';
import { Avatar } from '@/components/Avatar';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { ProfileEditSheet } from '@/features/profile/ProfileEditSheet';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { ProfileTabs } from '@/features/profile/ProfileTabs';
import { BadgeShelf } from '@/features/badges/ClubBadges';
import { useApp } from '@/state/app-provider';
import { useClubBadges } from '@/state/badge-queries';
import { useProfile, useUpdateProfile } from '@/state/profile-queries';
import { RETROSPECTIVE_SEASON_HINT, retrospectiveViewParams } from '@/features/retrospective';
import { formatShortDate } from '@/lib/format';
import { themedStyles, useThemeColors, radii, spacing, typography } from '@/theme';
import { getRetrospectiveAvailability, type Game } from '@clube-do-jogo/domain';

export default function ProfileScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { signOut } = useApp();
  const profileQuery = useProfile();
  const badgesQuery = useClubBadges();
  const updateProfile = useUpdateProfile();
  const [editOpen, setEditOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const retrospective = getRetrospectiveAvailability();

  if (profileQuery.isLoading) {
    return (
      <Screen>
        <LoadingState label="Carregando perfil…" />
      </Screen>
    );
  }

  if (profileQuery.isError) {
    return (
      <Screen>
        <ErrorState message={profileQuery.error.message} onRetry={() => profileQuery.refetch()} />
      </Screen>
    );
  }

  const data = profileQuery.data;
  if (!data?.profile) {
    return (
      <Screen>
        <EmptyState icon="person-outline" title="Perfil não encontrado" description="Tente novamente em instantes." />
      </Screen>
    );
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

  function openGame(game: Game) {
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: game.id } });
  }

  return (
    <Screen onRefresh={() => Promise.all([profileQuery.refetch(), badgesQuery.refetch()])} refreshing={profileQuery.isRefetching || badgesQuery.isRefetching}>
      <AppHeader
        title="Perfil"
        right={
          <Pressable
            onPress={() => router.push('/(app)/configuracoes')}
            accessibilityRole="button"
            accessibilityLabel="Abrir configurações"
            hitSlop={8}
          >
            <Ionicons name="settings-outline" size={20} color={colors.zinc300} />
          </Pressable>
        }
      />

      <View style={styles.hero}>
        <Pressable
          onPress={() => setEditOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Editar perfil"
          style={styles.editButton}
        >
          <Ionicons name="pencil" size={16} color={colors.violet300} />
        </Pressable>
        <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={88} />
        <Text style={styles.name}>{person.name || 'Membro do clube'}</Text>
        {person.bio ? <Text style={styles.bio}>{person.bio}</Text> : null}
        {person.created_at ? <Text style={styles.since}>Desde {formatShortDate(person.created_at)}</Text> : null}
      </View>

      <BadgeShelf userId={person.id} own />

      <ProfileTabs
        favorites={data.favorites}
        backlog={data.backlog}
        completed={data.completed}
        platforms={data.platforms}
        onOpenGame={openGame}
        platformsHeader={
          <Pressable
            onPress={() => setPlatformsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Adicionar ou remover plataformas"
            style={styles.managePlatforms}
          >
            <Ionicons name="add-circle-outline" size={16} color={colors.violet300} />
            <Text style={styles.managePlatformsLabel}>Adicionar ou remover plataformas</Text>
          </Pressable>
        }
      />

      {retrospective.active ? (
        <Pressable
          onPress={() => router.push({
            pathname: '/(app)/retrospectiva/[year]',
            params: { year: String(retrospective.year), modo: retrospectiveViewParams.personal },
          })}
          accessibilityRole="button"
          accessibilityLabel={`Abrir sua retrospectiva ${retrospective.year}. ${RETROSPECTIVE_SEASON_HINT}`}
          style={styles.retrospectiveCard}
        >
          <View style={styles.retrospectiveIcon}>
            <Ionicons name="map-outline" size={20} color={colors.violet300} />
          </View>
          <View style={styles.retrospectiveText}>
            <Text style={styles.retrospectiveTitle}>Sua retrospectiva {retrospective.year}</Text>
            <Text style={styles.retrospectiveDescription}>O mapa do ano: jogos, notas, votos e afinidades.</Text>
            <Text style={styles.retrospectiveHint}>{RETROSPECTIVE_SEASON_HINT}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => router.push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } })}
        accessibilityRole="button"
        accessibilityLabel="Ver perfil público"
        style={styles.menuRow}
      >
        <Ionicons name="eye-outline" size={18} color={colors.zinc300} />
        <Text style={styles.menuLabel}>Ver perfil público</Text>
        <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
      </Pressable>

      <Pressable
        onPress={() => void signOut().catch(error => {
          Alert.alert('Não foi possível sair', error instanceof Error ? error.message : 'Tente novamente.');
        })}
        accessibilityRole="button"
        accessibilityLabel="Sair da conta"
        style={[styles.menuRow, styles.menuRowDanger]}
      >
        <Ionicons name="log-out-outline" size={18} color={colors.red300} />
        <Text style={[styles.menuLabel, styles.menuLabelDanger]}>Sair da conta</Text>
      </Pressable>

      {editOpen && <ProfileEditSheet
        visible={editOpen}
        profile={person}
        saving={updateProfile.isPending}
        error={updateProfile.error?.message}
        onClose={() => setEditOpen(false)}
        onSave={saveProfile}
      />}
      <PlatformPicker visible={platformsOpen} onClose={() => setPlatformsOpen(false)} />
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  hero: {
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  editButton: {
    position: 'absolute',
    right: spacing.md,
    top: spacing.md,
    width: 36,
    height: 36,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(139,92,246,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.2)',
  },
  name: { ...typography.h2, color: colors.foreground, marginTop: spacing.sm, textAlign: 'center' },
  bio: { ...typography.small, color: colors.zinc400, textAlign: 'center', maxWidth: 280 },
  since: { ...typography.tiny, color: colors.zinc600, marginTop: spacing.xs },
  managePlatforms: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md },
  managePlatformsLabel: { ...typography.small, color: colors.violet300, fontWeight: '800' },
  retrospectiveCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.3)',
    backgroundColor: 'rgba(139,92,246,0.08)',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  retrospectiveIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(139,92,246,0.14)',
  },
  retrospectiveText: { flex: 1, gap: 2 },
  retrospectiveTitle: { ...typography.h3, color: colors.foreground },
  retrospectiveDescription: { ...typography.small, color: colors.zinc400 },
  retrospectiveHint: { ...typography.tiny, color: colors.amber300 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  menuLabel: { flex: 1, ...typography.small, color: colors.zinc300 },
  menuRowDanger: { borderColor: 'rgba(239,68,68,0.25)', backgroundColor: 'rgba(239,68,68,0.06)' },
  menuLabelDanger: { color: colors.red300 },
}));
