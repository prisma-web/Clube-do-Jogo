import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createRewardsClient } from '@clube-do-jogo/data';
import { markRewardGrantSeen, type RewardGrant } from '@clube-do-jogo/domain';
import { getSelectableThemes, isThemeId, REWARD_THEME_IDS, type ThemeId } from '@clube-do-jogo/domain/themes';
import { keys } from './keys';
import { portOf, useClientSession, type ClientSession } from './session';

const demoRewards = createRewardsClient({ demo: true });

const rewardsClient = (session: ClientSession) => {
  if (session.isDemo) return demoRewards;
  const port = portOf(session);
  return createRewardsClient(port ? { port } : { supabase: session.supabase?.() ?? null });
};

export function useRewardGrants() {
  const session = useClientSession();
  const { userId, isDemo, ready } = session;
  return useQuery({
    queryKey: keys.rewards(session),
    enabled: ready && Boolean(userId),
    queryFn: () => rewardsClient(session).read({ userId: userId as string, isDemo }),
  });
}

export function useRewardGrantsRealtime() {
  const session = useClientSession();
  const cache = useQueryClient();
  const { userId, isDemo, ready, sessionEpoch, supabase, clubSupabase, dataPort } = session;
  useEffect(() => {
    if (!ready || !userId || isDemo) return;
    const port = portOf({ dataPort, supabase, clubSupabase });
    if (!port) return;
    return createRewardsClient({ port }).subscribe({
      userId,
      isDemo,
      onEvent: () => void cache.invalidateQueries({ queryKey: keys.rewards({ userId, isDemo, sessionEpoch }) }),
    });
  }, [cache, clubSupabase, dataPort, isDemo, ready, sessionEpoch, supabase, userId]);
}

const acknowledgements = new Map<string, Promise<void>>();

export function useAcknowledgeRewardGrant() {
  const session = useClientSession();
  const cache = useQueryClient();
  return useCallback(
    (grantId: string): Promise<void> => {
      const { userId, isDemo } = session;
      if (!userId) return Promise.resolve();
      const key = `${session.sessionEpoch}:${userId}:${grantId}`;
      let running = acknowledgements.get(key);
      if (!running) {
        running = rewardsClient(session)
          .acknowledge({ userId, isDemo, grantId })
          .then(
            () => {
              cache.setQueryData<RewardGrant[]>(keys.rewards(session), (grants) => grants && markRewardGrantSeen(grants, grantId, new Date().toISOString()));
            },
            (error: unknown) => {
              acknowledgements.delete(key);
              throw error;
            },
          );
        acknowledgements.set(key, running);
      }
      return running;
    },
    [cache, session],
  );
}

export function useSelectableThemes(unlockAll = false) {
  const { isDemo } = useClientSession();
  const grants = useRewardGrants().data;
  return useMemo(() => {
    const ids: ThemeId[] = (grants ?? []).flatMap((grant) => (grant.reward.kind === 'theme' && isThemeId(grant.reward.theme_id) ? [grant.reward.theme_id] : []));
    if (isDemo || unlockAll) ids.push(...REWARD_THEME_IDS);
    return getSelectableThemes(ids);
  }, [grants, isDemo, unlockAll]);
}
