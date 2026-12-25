import type { ShelfPlacement, PlacementWrite } from '@clube-do-jogo/domain';
import type { DatabasePort } from './port';

export interface LibraryOrder {
  shelves: Record<string, string>;
  lists: Record<string, string>;
  placements: Record<string, ShelfPlacement[]>;
}

const ABSENT_FROM_SERVER = new Set(['42P01', 'PGRST205', 'PGRST202', '42883']);

export function isOrderAbsent(error: unknown): boolean {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && ABSENT_FROM_SERVER.has(code);
}

export const EMPTY_LIBRARY_ORDER: LibraryOrder = { shelves: {}, lists: {}, placements: {} };

export async function fetchLibraryOrder(supabase: DatabasePort, userId: string): Promise<LibraryOrder> {
  const [shelves, lists, placements] = await Promise.all([
    supabase.from('shelf_sorts').select('shelf,sort').eq('user_id', userId).limit(50),
    supabase.from('list_sorts').select('list_id,sort').eq('user_id', userId).limit(500),
    supabase.from('shelf_positions').select('shelf,game_id,position,placed_at').eq('user_id', userId).order('position').limit(12000),
  ]);
  for (const result of [shelves, lists, placements]) {
    if (result.error && isOrderAbsent(result.error)) return EMPTY_LIBRARY_ORDER;
    if (result.error) throw result.error;
  }
  const grouped: Record<string, ShelfPlacement[]> = {};
  for (const { shelf, game_id, position, placed_at } of placements.data ?? []) (grouped[shelf] ??= []).push({ game_id, position, placed_at });
  return {
    shelves: Object.fromEntries((shelves.data ?? []).map(({ shelf, sort }) => [shelf, sort])),
    lists: Object.fromEntries((lists.data ?? []).map(({ list_id, sort }) => [list_id, sort])),
    placements: grouped,
  };
}

export async function saveShelfSort(supabase: DatabasePort, shelf: string, sort: string): Promise<void> {
  const { error } = await supabase.rpc('set_shelf_sort', { target_shelf: shelf, chosen: sort });
  if (error) throw error;
}

export async function saveListSort(supabase: DatabasePort, listId: string, sort: string): Promise<void> {
  const { error } = await supabase.rpc('set_list_sort', { target_list: listId, chosen: sort });
  if (error) throw error;
}

export async function placeShelfGames(supabase: DatabasePort, shelf: string, writes: readonly PlacementWrite[]): Promise<ShelfPlacement[]> {
  const { data, error } = await supabase.rpc('place_shelf_games', {
    target_shelf: shelf,
    game_ids: writes.map((write) => write.game_id),
    positions: writes.map((write) => write.position),
  });
  if (error) throw error;
  return (data ?? []) as unknown as ShelfPlacement[];
}
