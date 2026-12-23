import type { ClubCycle, Game } from '@clube-do-jogo/domain';
import type { DatabasePort } from './port';

export type ClubGameMode = 'current' | 'next';

export interface CycleUndoPreview {
  event_id: string;
  cycle_month: string;
  action: 'created' | 'game_changed';
  comments: number;
  reactions: number;
  votes: number;
  ranking_rows: number;
  progress_snapshots: number;
  note_snapshots: number;
  reward_grants: number;
  blocked?: boolean;
}

export interface ActiveCycleSummary {
  month: string;
  game_id: string | null;
  game: { title: string | null } | null;
}

export interface CycleUndone {
  redoEventId?: string;
  previousUndoEventId?: string;
  redoExpiresAt?: string;
}

export const CYCLE_SELECT =
  'id, month, game_id, status, started_at, ends_at, closed_at, selected_by, game:games (id,title,image_url,release_year,duration_hours,platforms,custom_club_id)';
const CYCLE_ART_SELECT = 'id, game_id, game:games (description,screenshot_urls)';
const ACTIVE_ART_WAIT_MS = 2_000;

export type CycleArt = Pick<Game, 'description' | 'screenshot_urls'>;
type CycleArtRow = { id: string; game_id: string; game: CycleArt | null };

export async function readClubCycles(database: DatabasePort, clubId: string): Promise<ClubCycle[]> {
  const artWait = new AbortController();
  const activeArt = Promise.resolve(
    database.from('club_cycles').select(CYCLE_ART_SELECT).eq('club_id', clubId).eq('status', 'active').abortSignal(artWait.signal),
  ).then(({ data }) => (data || []) as unknown as CycleArtRow[], () => []);
  const list = await database.from('club_cycles').select(CYCLE_SELECT).eq('club_id', clubId).order('month', { ascending: false });
  if (list.error) throw list.error;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const withoutArt = new Promise<CycleArtRow[]>(resolve => {
    timer = setTimeout(() => {
      artWait.abort();
      resolve([]);
    }, ACTIVE_ART_WAIT_MS);
  });
  const art = await Promise.race([activeArt, withoutArt]);
  clearTimeout(timer);
  return ((list.data || []) as unknown as ClubCycle[]).map(cycle => {
    const own = art.find(row => row.id === cycle.id && row.game_id === cycle.game_id)?.game;
    return own && cycle.game ? { ...cycle, game: { ...cycle.game, ...own } } : cycle;
  });
}

export async function readCyclesFrom(database: DatabasePort, clubId: string, month: string): Promise<ClubCycle[]> {
  const { data, error } = await database.from('club_cycles').select(CYCLE_SELECT).eq('club_id', clubId).gte('month', month).order('month', { ascending: true }).limit(2);
  if (error) throw error;
  return (data || []) as unknown as ClubCycle[];
}

export async function readCycleArt(database: DatabasePort, clubId: string, month: string): Promise<CycleArt | null> {
  const { data, error } = await database.from('club_cycles').select(CYCLE_ART_SELECT).eq('club_id', clubId).eq('month', month);
  if (error) throw error;
  return ((data || []) as unknown as CycleArtRow[])[0]?.game ?? null;
}

export async function readActiveCycleSummary(database: DatabasePort): Promise<ActiveCycleSummary | null> {
  const { data, error } = await database.from('club_cycles').select('month, game_id, game:games(title)').eq('status', 'active').maybeSingle();
  if (error) throw error;
  return (data as ActiveCycleSummary | null) || null;
}

export async function setScopedClubGame(database: DatabasePort, input: { clubId: string; gameId: string; mode: ClubGameMode }): Promise<{ undoEventId?: string }> {
  const { data, error } = await database.rpc('set_scoped_club_game', { target_club: input.clubId, selected_game_id: input.gameId, mode: input.mode });
  if (error) throw error;
  return { undoEventId: (data as { undo_event_id?: string } | null)?.undo_event_id };
}

export async function previewCycleUndo(database: DatabasePort, eventId: string): Promise<CycleUndoPreview | null> {
  const { data, error } = await database.rpc('scoped_cycle_undo_preview', { change_event_id: eventId });
  if (error) throw error;
  return data as unknown as CycleUndoPreview | null;
}

export async function undoCycleChange(database: DatabasePort, eventId: string, forceDelete = false): Promise<CycleUndone> {
  const { data, error } = await database.rpc('scoped_cycle_undo', { change_event_id: eventId, force_delete: forceDelete });
  if (error) throw error;
  const row = data as { redo_event_id?: string; previous_undo_event_id?: string; redo_expires_at?: string } | null;
  return { redoEventId: row?.redo_event_id, previousUndoEventId: row?.previous_undo_event_id, redoExpiresAt: row?.redo_expires_at };
}

export async function redoCycleChange(database: DatabasePort, eventId: string): Promise<{ undoEventId?: string }> {
  const { data, error } = await database.rpc('scoped_cycle_redo', { change_event_id: eventId });
  if (error) throw error;
  return { undoEventId: (data as { undo_event_id?: string } | null)?.undo_event_id };
}
