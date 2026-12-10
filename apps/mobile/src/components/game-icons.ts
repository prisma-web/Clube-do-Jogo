import type { GameActionId, GameStatus } from '@clube-do-jogo/domain';
import type { IconName } from '@/ui/base';

export const statusIcons: Record<GameStatus, IconName> = {
  want: 'bookmark',
  playing: 'gamepad-2',
  paused: 'circle-pause',
  finished: 'circle-check-big',
  completed: 'trophy',
  abandoned: 'circle-slash',
};

export const actionIcons: Record<GameActionId, IconName> = {
  add: 'calendar-check',
  start: 'gamepad-2',
  replay: 'rotate-ccw',
  restart: 'rotate-ccw',
  pause: 'circle-pause',
  resume: 'play',
  finish: 'circle-check-big',
  complete: 'trophy',
  drop: 'circle-slash',
  rate: 'star',
};
