import type { HomeShelfEntry } from "@clube-do-jogo/domain";
import type { GameEntry } from "./game-card";

export function shelfEntry({ game, meta }: HomeShelfEntry): GameEntry {
  return meta ? { game, hideYear: true, meta: <span className="truncate">{meta}</span> } : { game };
}
