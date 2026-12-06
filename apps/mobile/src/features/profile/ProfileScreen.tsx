import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { followActionLabel, followLabels, isFollowActive, lockedProfileLabels } from '@clube-do-jogo/domain';
import { Stack, useRouter } from 'expo-router';
import Animated, { interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { Screen, useScreenScroll } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { DEFAULT_APP_ROUTE } from '@/lib/nav-intent';
import { useApp } from '@/state/app-provider';
import { useProfileShowcase, useProfileStats } from '@/state/diary-queries';
import { useProfileFollow } from '@/state/follow-queries';
import { useProfile } from '@/state/profile-queries';
import { pressedStyle, radii, spacing, themedStyles } from '@/theme';
import { ProfileMenu } from './ProfileMenu';
import { ProfileSections } from './ProfileSections';
import { ClosedVitrine, ProfileVitrine } from './ProfileVitrine';
import { VitrineEditing } from './VitrineEditing';
import { shareProfile } from './share-profile';
import { useBlock, useIsBlocked } from './use-profile-safety';
import { VITRINE_HEIGHT } from './vitrine-geometry';

const BAR_HEIGHT = 52;

export function ProfileScreen({ profileId }: { profileId: string }) {
  const styles = useStyles();
  const { userId, isDemo } = useApp();
  const own = profileId === userId;
  const profileQuery = useProfile(profileId);
  const stats = useProfileStats(profileId);
  const showcase = useProfileShowcase(profileId);
  const blocked = useIsBlocked(profileId);
  const block = useBlock(profileId);
  const offset = useSharedValue(0);
  const [layer, setLayer] = useState<'edit' | 'menu' | null>(null);
  const loading = useLoadingHold(profileQuery.isLoading || blocked.isLoading || showcase.isLoading);
  const profile = profileQuery.data?.profile;
  const name = profile?.name || 'Membro';
  const close = () => setLayer(null);
  const closed = !own && showcase.data?.canView === false;
  const Vitrine = closed ? ClosedVitrine : ProfileVitrine;

  let content: ReactNode;
  if (loading.hold) content = <Message><LoadingState label="Carregando perfil…" visible={loading.visible} /></Message>;
  else if (blocked.data) {
    content = (
      <Message>
        <EmptyState icon="ban-outline" title="Você bloqueou esta pessoa" />
        <Button label="Desbloquear" variant="secondary" loading={block.isPending} onPress={() => block.mutate(false)} />
      </Message>
    );
  } else if (profileQuery.isError && !profile) {
    content = <Message><ErrorState message={profileQuery.error.message} onRetry={() => void profileQuery.refetch()} /></Message>;
  } else if (!profile) {
    content = <Message><EmptyState icon="lock-closed-outline" title="Perfil indisponível" description="Esta conta pode não existir mais ou não estar visível para você." /></Message>;
  } else {
    content = (
      <Screen
        edges={[]}
        contentContainerStyle={{ paddingTop: 0 }}
        onRefresh={() => { void profileQuery.refetch(); void stats.refetch(); void showcase.refetch(); }}
        refreshing={profileQuery.isRefetching}
      >
        <ScrollOffset to={offset} />
        <Vitrine
          userId={profileId}
          name={name}
          bio={profile.bio}
          avatarUrl={profile.avatar_url}
          avatarCrop={profile.avatar_crop}
        >
          {closed ? <ClosedProfile profileId={profileId} name={name} locked={showcase.data?.locked === true} /> : <ProfileSections userId={profileId} />}
        </Vitrine>
      </Screen>
    );
  }

  return (
    <View style={styles.page}>
      <Stack.Screen options={{ headerShown: false, title: name }} />
      {content}
      <Bar title={profile && !blocked.data ? name : ''} offset={offset}>
        {profile && !blocked.data ? own ? (
          <>
            {isDemo ? null : (
              <Pressable onPress={() => void shareProfile(profileId)} accessibilityRole="button" accessibilityLabel="Compartilhar perfil" style={pressedStyle(styles.round)}>
                <Ionicons name="share-social-outline" size={20} color="#fff" />
              </Pressable>
            )}
            <Pressable onPress={() => setLayer('edit')} accessibilityRole="button" style={pressedStyle(styles.round, styles.pill)}>
              <Text style={styles.pillLabel}>Editar vitrine</Text>
            </Pressable>
          </>
        ) : (
          <>
            {closed ? null : <FollowPill profileId={profileId} name={name} />}
            <Pressable onPress={() => setLayer('menu')} accessibilityRole="button" accessibilityLabel={`Mais opções de ${name}`} style={pressedStyle(styles.round)}>
              <Ionicons name="ellipsis-horizontal" size={20} color="#fff" />
            </Pressable>
          </>
        ) : null}
      </Bar>
      {layer === 'edit' && profile ? <VitrineEditing profile={profile} onClose={close} /> : null}
      {layer === 'menu' ? <ProfileMenu profileId={profileId} name={name} onClose={close} /> : null}
    </View>
  );
}

function Message({ children }: { children: ReactNode }) {
  return <Screen scroll={false} contentContainerStyle={{ paddingTop: BAR_HEIGHT }}>{children}</Screen>;
}

function ScrollOffset({ to }: { to: SharedValue<number> }) {
  const scroll = useScreenScroll();
  useAnimatedReaction(() => scroll?.offset.get() ?? 0, value => to.set(value));
  return null;
}

function Bar({ title, offset, children }: { title: string; offset: SharedValue<number>; children: ReactNode }) {
  const styles = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const shown = useAnimatedStyle(() => ({
    opacity: interpolate(offset.get(), [VITRINE_HEIGHT, VITRINE_HEIGHT + 48], [0, 1], 'clamp'),
  }));
  return (
    <View pointerEvents="box-none" style={[styles.bar, { height: insets.top + BAR_HEIGHT, paddingTop: insets.top }]}>
      <Animated.View pointerEvents="none" style={[styles.barFill, shown]} />
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace(DEFAULT_APP_ROUTE))} accessibilityRole="button" accessibilityLabel="Voltar" style={pressedStyle(styles.round)}>
        <Ionicons name="chevron-back" size={22} color="#fff" />
      </Pressable>
      <Animated.Text pointerEvents="none" style={[styles.barTitle, shown]} numberOfLines={1}>{title}</Animated.Text>
      {children}
    </View>
  );
}

function followFailed(error: Error) {
  Alert.alert('Não foi possível salvar', error.message);
}

function FollowPill({ profileId, name }: { profileId: string; name: string }) {
  const styles = useStyles();
  const { state, loading, toggle } = useProfileFollow(profileId);
  if (loading) return <View style={styles.followWidth} />;
  if (!state) return null;
  return (
    <Pressable
      onPress={() => toggle(followFailed)}
      accessibilityRole="button"
      accessibilityLabel={followActionLabel(state, name)}
      accessibilityState={{ selected: isFollowActive(state) }}
      style={pressedStyle(styles.round, styles.pill, styles.followWidth)}
    >
      <Text style={styles.pillLabel} numberOfLines={1} adjustsFontSizeToFit>{followLabels[state]}</Text>
    </Pressable>
  );
}

function ClosedProfile({ profileId, name, locked }: { profileId: string; name: string; locked: boolean }) {
  const styles = useStyles();
  const { state, toggle } = useProfileFollow(profileId);
  if (!locked) return <EmptyState icon="person-outline" title={lockedProfileLabels.unavailableTitle} description={lockedProfileLabels.unavailable} />;
  return (
    <View style={styles.closed}>
      <EmptyState icon="lock-closed-outline" title={lockedProfileLabels.title} description={lockedProfileLabels.message} />
      {state ? (
        <Button
          label={followLabels[state]}
          variant={isFollowActive(state) ? 'secondary' : 'primary'}
          accessibilityLabel={followActionLabel(state, name)}
          onPress={() => toggle(followFailed)}
        />
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  page: { flex: 1 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  barFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background },
  barTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.foreground },
  round: { minWidth: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  pill: { paddingHorizontal: spacing.lg },
  pillLabel: { fontSize: 14, fontWeight: '600', color: '#fff' },
  followWidth: { width: 100 },
  closed: { marginTop: spacing.lg, gap: spacing.md },
}));
