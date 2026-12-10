import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createRewardsClient } from '@clube-do-jogo/data';
import { getSelectableThemes, isThemeId, REWARD_THEME_IDS, type ThemeId } from '@clube-do-jogo/domain/themes';
import { keys } from './keys';
import { useClientSession } from './session';

export function useRewardGrants() {
  const session = useClientSession();
  const { userId, isDemo, ready } = session;
  return useQuery({
    queryKey: keys.rewards(session),
    enabled: ready && Boolean(userId),
    queryFn: () => createRewardsClient({ supabase: session.supabase(), demo: isDemo }).read({ userId: userId as string, isDemo }),
  });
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
