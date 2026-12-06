import type { Ionicons } from '@expo/vector-icons';
import { voteChoiceLabels, voteChoices } from '@clube-do-jogo/domain';
import type { VoteChoice } from '@clube-do-jogo/domain';
import type { ThemeColors } from '@/theme';

export type VoteChoiceIcon = keyof typeof Ionicons.glyphMap;

type VoteChoiceLook = {
  accessibilityName: string;
  icon: VoteChoiceIcon;
  selectedIcon: VoteChoiceIcon;
  accent: (colors: ThemeColors) => string;
  selected: (colors: ThemeColors) => string;
};

const looks: Record<VoteChoice, VoteChoiceLook> = {
  would_not_play: { accessibilityName: 'Não jogaria', icon: 'close-circle-outline', selectedIcon: 'close-circle', accent: colors => colors.red400, selected: colors => colors.red300 },
  neutral: { accessibilityName: 'Neutro', icon: 'remove-circle-outline', selectedIcon: 'remove-circle', accent: colors => colors.zinc300, selected: colors => colors.foreground },
  would_play: { accessibilityName: 'Jogaria', icon: 'checkmark-circle-outline', selectedIcon: 'checkmark-circle', accent: colors => colors.emerald400, selected: colors => colors.emerald300 },
};

export const voteChoiceOptions = voteChoices.map(value => ({ value, label: voteChoiceLabels[value], ...looks[value] }));

export function voteChoiceIcon(choice: VoteChoice, selected = false): VoteChoiceIcon {
  return selected ? looks[choice].selectedIcon : looks[choice].icon;
}
