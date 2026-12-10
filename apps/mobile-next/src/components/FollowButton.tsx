import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useFollowActions, useFollowGraph, useFollowState } from '@clube-do-jogo/client';
import { followActionLabel, followLabels, isFollowActive, type FollowState } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { REM } from '@/theme';
import { Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';

const icons: Record<FollowState, IconName> = { open: 'plus', locked: 'lock', requested: 'clock', following: 'check' };
const PILL_WIDTH = 5.75 * REM;

function useSignIn() {
  const path = usePathname();
  return () => go(`/entrar?next=${encodeURIComponent(path)}`);
}

export function overMediaPill(active = false) {
  return { className: 'h-9 items-center justify-center rounded-full bg-black/45', text: active ? 'text-white/75' : 'text-white', width: PILL_WIDTH };
}

export function FollowPill({ userId, name, locked }: { userId: string; name: string; locked?: boolean }) {
  const { userId: me, isDemo } = useApp();
  const signIn = useSignIn();
  const { setFollow } = useFollowActions();
  const state = useFollowState(userId, locked);
  const signedIn = !!me || isDemo;
  if (!signedIn) {
    const look = overMediaPill();
    return (
      <Press label={`Entrar para seguir ${name}`} onPress={signIn} className={look.className} style={{ width: look.width }}>
        <Text className={`text-subhead font-semibold ${look.text}`}>{followLabels.open}</Text>
      </Press>
    );
  }
  const look = overMediaPill(state ? isFollowActive(state) : false);
  if (!state) return <Press disabled className={look.className} style={{ width: look.width }} />;
  const active = isFollowActive(state);
  return (
    <Press
      label={followActionLabel(state, name)}
      accessibilityState={{ selected: active }}
      onPress={() => void setFollow({ id: userId, name, locked }, !active)}
      className={look.className}
      style={{ width: look.width }}
    >
      <Text numberOfLines={1} className={`text-subhead font-semibold ${look.text}`}>
        {followLabels[state]}
      </Text>
    </Press>
  );
}

export function FollowButton({ userId, name, locked, size = 'md' }: { userId: string; name?: string | null; locked?: boolean; size?: 'sm' | 'md' }) {
  const { userId: me, isDemo } = useApp();
  const signIn = useSignIn();
  const { setFollow } = useFollowActions();
  const graph = useFollowGraph();
  const state = useFollowState(userId, locked);
  const small = size === 'sm';
  const asks = locked || state === 'requested';
  const width = (small ? (asks ? 8.5 : 6.5) : asks ? 12 : 8.25) * REM;
  const person = name || 'esta pessoa';
  const signedIn = !!me || isDemo;
  if (!signedIn) {
    const shown: FollowState = locked ? 'locked' : 'open';
    return (
      <View style={{ width }}>
        <Button size={size} block label={`Entrar para seguir ${person}`} icon={small && asks ? undefined : icons[shown]} title={followLabels[shown]} onPress={signIn} className="px-0" />
      </View>
    );
  }
  if (userId === me) return null;
  if (!state)
    return (
      <View style={{ width }}>
        <Skeleton className={`rounded-button ${small ? 'h-8' : 'h-11'}`} />
      </View>
    );
  const active = isFollowActive(state);
  const followsMe = !active && graph.data?.followers.includes(userId);
  return (
    <View style={{ width }}>
      <Button
        size={size}
        block
        variant={active ? 'gray' : 'filled'}
        label={followsMe ? `${followActionLabel(state, person)}. ${person} segue você` : followActionLabel(state, person)}
        icon={small && asks ? undefined : icons[state]}
        title={followLabels[state]}
        onPress={() => void setFollow({ id: userId, name, locked }, !active)}
        className="px-0"
      />
    </View>
  );
}
