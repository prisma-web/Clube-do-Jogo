import type { Ionicons } from '@expo/vector-icons';
import { voteChoiceLabels, voteChoices } from '@clube-do-jogo/domain';
import type { VoteChoice } from '@clube-do-jogo/domain';
import type { ThemeColors } from '@/theme';

type VoteChoiceLook = {
  accessibilityName: string;
  icon: keyof typeof Ionicons.glyphMap;
  rotation: '0deg' | '90deg';
  accent: (colors: ThemeColors) => string;
  selected: (colors: ThemeColors) => string;
};

const looks: Record<VoteChoice, VoteChoiceLook> = {
  would_not_play: { accessibilityName: 'Não jogaria', icon: 'thumbs-down', rotation: '0deg', accent: colors => colors.red400, selected: colors => colors.red300 },
  neutral: { accessibilityName: 'Neutro', icon: 'thumbs-up', rotation: '90deg', accent: colors => colors.zinc300, selected: colors => colors.foreground },
  would_play: { accessibilityName: 'Jogaria', icon: 'thumbs-up', rotation: '0deg', accent: colors => colors.emerald400, selected: colors => colors.emerald300 },
};

export const voteChoiceOptions = voteChoices.map(value => ({ value, label: voteChoiceLabels[value], ...looks[value] }));
