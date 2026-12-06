import { Bookmark, CalendarCheck, CircleCheckBig, CirclePause, CircleSlash, Gamepad2, Play, RotateCcw, Star, Trophy } from "lucide-react";
import type { GameActionId, GameStatus } from "@clube-do-jogo/domain";

export const statusIcons: Record<GameStatus, typeof Bookmark> = {
  want: Bookmark,
  playing: Gamepad2,
  paused: CirclePause,
  finished: CircleCheckBig,
  completed: Trophy,
  abandoned: CircleSlash,
};

export const actionIcons: Record<GameActionId, typeof Bookmark> = {
  add: CalendarCheck,
  start: Gamepad2,
  replay: RotateCcw,
  restart: RotateCcw,
  pause: CirclePause,
  resume: Play,
  finish: CircleCheckBig,
  complete: Trophy,
  drop: CircleSlash,
  rate: Star,
};
