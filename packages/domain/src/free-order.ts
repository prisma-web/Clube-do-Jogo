export interface ShelfPlacement {
  game_id: string;
  position: number;
  placed_at: string;
}

export type ShelfPlacements = ReadonlyMap<string, ShelfPlacement>;

export interface FreeOrderItem {
  game: { id: string };
  updated_at: string;
}

export interface PlacementWrite {
  game_id: string;
  position: number;
}

export const NO_PLACEMENTS: ShelfPlacements = new Map();

const MIN_GAP = 1e-9;
const LIMIT = 1e12;

export function isPlaced(placement: ShelfPlacement | undefined, updatedAt: string): placement is ShelfPlacement {
  return !!placement && !(Date.parse(updatedAt) > Date.parse(placement.placed_at));
}

const byGame = (a: FreeOrderItem, b: FreeOrderItem) => (a.game.id < b.game.id ? -1 : a.game.id > b.game.id ? 1 : 0);

export function freeOrderCompare(placements: ShelfPlacements) {
  return (a: FreeOrderItem, b: FreeOrderItem): number => {
    const pa = placements.get(a.game.id);
    const pb = placements.get(b.game.id);
    const aPlaced = isPlaced(pa, a.updated_at);
    const bPlaced = isPlaced(pb, b.updated_at);
    if (aPlaced !== bPlaced) return aPlaced ? 1 : -1;
    if (aPlaced && bPlaced) return pa.position - pb.position || byGame(a, b);
    return b.updated_at.localeCompare(a.updated_at) || byGame(a, b);
  };
}

export function placementMap(rows: readonly ShelfPlacement[]): ShelfPlacements {
  return new Map(rows.map((row) => [row.game_id, row]));
}

function renumber(order: readonly FreeOrderItem[]): PlacementWrite[] {
  return order.map((item, index) => ({ game_id: item.game.id, position: index + 1 }));
}

export function placementsAfterMove(order: readonly FreeOrderItem[], movedId: string, placements: ShelfPlacements): PlacementWrite[] {
  const at = order.findIndex((item) => item.game.id === movedId);
  if (at < 0) return [];
  const rest = order.filter((item) => item.game.id !== movedId);
  const placed = rest.map((item) => isPlaced(placements.get(item.game.id), item.updated_at));
  const loose = placed.indexOf(true) < 0 ? rest.length : placed.indexOf(true);
  if (placed.slice(loose).includes(false)) return renumber(order);
  const keys = rest.map((item, index) => (index < loose ? NaN : placements.get(item.game.id)!.position));
  if (keys.slice(loose).some((key, index, all) => index > 0 && key <= all[index - 1])) return renumber(order);
  const floor = loose < rest.length ? keys[loose] : loose + 1;
  for (let index = 0; index < loose; index++) keys[index] = floor - (loose - index);
  const prev = at > 0 ? keys[at - 1] : null;
  const next = at < rest.length ? keys[at] : null;
  const position = prev !== null && next !== null ? (prev + next) / 2 : prev !== null ? prev + 1 : next !== null ? next - 1 : 1;
  if ((prev !== null && next !== null && next - prev < MIN_GAP) || Math.abs(position) > LIMIT || keys.some((key) => Math.abs(key) > LIMIT)) return renumber(order);
  return [...rest.slice(0, loose).map((item, index) => ({ game_id: item.game.id, position: keys[index] })), { game_id: movedId, position }];
}

export function withPlacements(placements: ShelfPlacements, writes: readonly PlacementWrite[], placedAt: string): ShelfPlacements {
  const next = new Map(placements);
  for (const write of writes) next.set(write.game_id, { ...write, placed_at: placedAt });
  return next;
}
