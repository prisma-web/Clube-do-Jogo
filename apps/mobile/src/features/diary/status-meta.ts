import type { Ionicons } from '@expo/vector-icons';
import { GAME_STATUS_LABELS, type GameStatus } from '@clube-do-jogo/domain';
import type { ThemeColors } from '@/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Icon and colour of each diary status. Colour is never the only signal: the label always goes with it. */
export function gameStatusMeta(colors: ThemeColors): Record<GameStatus, { label: string; icon: IconName; color: string }> {
  return {
    want: { label: GAME_STATUS_LABELS.want, icon: 'bookmark-outline', color: colors.zinc400 },
    playing: { label: GAME_STATUS_LABELS.playing, icon: 'play-circle-outline', color: colors.sky400 },
    paused: { label: GAME_STATUS_LABELS.paused, icon: 'pause-circle-outline', color: colors.amber400 },
    finished: { label: GAME_STATUS_LABELS.finished, icon: 'checkmark-circle-outline', color: colors.emerald400 },
    completed: { label: GAME_STATUS_LABELS.completed, icon: 'trophy-outline', color: colors.emerald300 },
    abandoned: { label: GAME_STATUS_LABELS.abandoned, icon: 'close-circle-outline', color: colors.red400 },
  };
}
