import type { HomeShelfEntry } from "@clube-do-jogo/domain";
import type { Tile } from "./cover-tile";

export const shelfTile = ({ key, game, meta }: HomeShelfEntry): Tile => ({ key, game, meta: meta ?? game.release_year ?? null });
