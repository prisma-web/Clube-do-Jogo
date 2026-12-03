import { useState, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import Animated, { interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { Screen, useScreenScroll } from '@/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { useLoadingHold } from '@/hooks/use-loader-visible';
import { DEFAULT_APP_ROUTE } from '@/lib/nav-intent';
import { useApp } from '@/state/app-provider';
import { useFollow, useProfileStats } from '@/state/diary-queries';
import { useProfile } from '@/state/profile-queries';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { FollowNumbers } from './FollowNumbers';
import { ProfileMenu } from './ProfileMenu';
import { ProfileSections } from './ProfileSections';
import { ProfileVitrine } from './ProfileVitrine';
import { VitrineEditing } from './VitrineEditing';
import { shareProfile } from './share-profile';
import { useBlock, useIsBlocked } from './use-profile-safety';
import { VITRINE_HEIGHT } from './vitrine-geometry';

const BAR_HEIGHT = 52;

export function ProfileScreen({ profileId }: { profileId: string }) {
  const styles = useStyles();
  const window = useWindowDimensions();
  const { userId, isDemo } = useApp();
  const own = profileId === userId;
  const profileQuery = useProfile(profileId);
  const stats = useProfileStats(profileId);
  const blocked = useIsBlocked(profileId);
  const block = useBlock(profileId);
  const offset = useSharedValue(0);
  const [viewport, setViewport] = useState(window.height);
  const [layer, setLayer] = useState<'edit' | 'menu' | null>(null);
  const loading = useLoadingHold(profileQuery.isLoading || blocked.isLoading);
  const profile = profileQuery.data?.profile;
  const name = profile?.name || 'Membro';
  const close = () => setLayer(null);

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
        onRefresh={() => { void profileQuery.refetch(); void stats.refetch(); }}
        refreshing={profileQuery.isRefetching}
      >
        <ScrollOffset to={offset} />
        <ProfileVitrine
          userId={profileId}
          name={name}
          bio={profile.bio}
          avatarUrl={profile.avatar_url}
          avatarCrop={profile.avatar_crop}
          height={viewport}
          action={own ? null : <FollowButton profileId={profileId} />}
        />
        <FollowNumbers userId={profileId} />
        <ProfileSections userId={profileId} />
      </Screen>
    );
  }

  return (
    <View style={styles.page} onLayout={event => setViewport(event.nativeEvent.layout.height)}>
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
            <Pressable onPress={() => setLayer('edit')} accessibilityRole="button" style={pressedStyle(styles.round, styles.edit)}>
              <Text style={styles.editLabel}>Editar vitrine</Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => setLayer('menu')} accessibilityRole="button" accessibilityLabel={`Mais opções de ${name}`} style={pressedStyle(styles.round)}>
            <Ionicons name="ellipsis-horizontal" size={20} color="#fff" />
          </Pressable>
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

function FollowButton({ profileId }: { profileId: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const stats = useProfileStats(profileId);
  const follow = useFollow();
  if (!stats.data?.visible) return <View style={styles.followSpace} />;
  const following = stats.data.is_following;
  return (
    <>
      <Pressable
        onPress={() => follow.mutate({ userId: profileId, follow: !following })}
        disabled={follow.isPending}
        accessibilityRole="button"
        accessibilityState={{ selected: following, disabled: follow.isPending }}
        style={pressedStyle(styles.follow, !following && styles.followPrimary)}
      >
        {following ? <Ionicons name="checkmark" size={16} color={colors.zinc300} /> : null}
        <Text style={[styles.followLabel, !following && styles.followLabelPrimary]}>{following ? 'Seguindo' : 'Seguir'}</Text>
      </Pressable>
      {follow.error ? <Text style={styles.error}>{follow.error.message}</Text> : null}
    </>
  );
}

const useStyles = themedStyles(colors => ({
  page: { flex: 1 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  barFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background },
  barTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.foreground },
  round: { minWidth: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  edit: { paddingHorizontal: spacing.lg },
  editLabel: { fontSize: 14, fontWeight: '600', color: '#fff' },
  follow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 128, height: 44, marginTop: spacing.md, paddingHorizontal: spacing.xl, borderRadius: radii.full, backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.hairline },
  followPrimary: { backgroundColor: colors.violet500, borderColor: colors.violet500 },
  followSpace: { height: 44, marginTop: spacing.md },
  followLabel: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  followLabelPrimary: { color: colors.primaryOn },
  error: { marginTop: spacing.sm, fontSize: 13, textAlign: 'center', color: colors.red300 },
}));
