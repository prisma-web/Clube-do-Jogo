import { useFollowActions, useFollowGraph, useFollowState } from '@clube-do-jogo/client';
import { followActionLabel, followLabels, isFollowActive, type FollowState } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import type { IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';

const followIcons: Record<FollowState, IconName> = { open: 'plus', locked: 'lock', requested: 'clock', following: 'check' };

export function FollowButton({ userId, name, locked, size = 'md' }: { userId: string; name?: string | null; locked?: boolean; size?: 'sm' | 'md' }) {
  const { userId: me } = useApp();
  const { setFollow } = useFollowActions();
  const graph = useFollowGraph();
  const state = useFollowState(userId, locked);
  const person = name || 'esta pessoa';
  const asks = locked || state === 'requested';
  const width = size === 'sm' ? (asks ? 'w-[8.5rem]' : 'w-[6.5rem]') : asks ? 'w-48' : 'w-[8.25rem]';
  if (!me) {
    const shown = locked ? 'locked' : 'open';
    return <Button icon={followIcons[shown]} title={followLabels[shown]} size={size} label={`Entrar para seguir ${person}`} className={`${width} px-0`} onPress={() => go('/entrar')} />;
  }
  if (userId === me) return null;
  if (!state) return <Skeleton className={`${size === 'sm' ? 'h-8' : 'h-11'} shrink-0 rounded-button ${width}`} />;
  const active = isFollowActive(state);
  return (
    <Button
      variant={active ? 'gray' : 'filled'}
      size={size}
      icon={followIcons[state]}
      title={followLabels[state]}
      label={!active && graph.data?.followers.includes(userId) ? `${followActionLabel(state, person)}. ${person} segue você` : followActionLabel(state, person)}
      className={`${width} px-0`}
      onPress={() => void setFollow({ id: userId, name, locked }, !active)}
    />
  );
}
