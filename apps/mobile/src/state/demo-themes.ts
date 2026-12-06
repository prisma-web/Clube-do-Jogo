import type { RewardGrant, ThemeId } from '@clube-do-jogo/domain';
import { REWARD_THEME_IDS, unlockedThemeIds } from '@clube-do-jogo/domain';

export function resolveUnlockedThemeIds(grants: readonly RewardGrant[], isDemo: boolean): ThemeId[] {
  const ids = unlockedThemeIds(grants);
  if (isDemo) for (const id of REWARD_THEME_IDS) if (!ids.includes(id)) ids.push(id);
  return ids;
}
