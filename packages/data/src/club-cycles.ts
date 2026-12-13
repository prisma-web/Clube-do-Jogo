import type { ClubCycle } from '@clube-do-jogo/domain';
import { CYCLE_SELECT } from './client';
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

export async function readScopedCycles(database: DatabasePort): Promise<ClubCycle[]> {
  const { data, error } = await database.from('club_cycles').select(CYCLE_SELECT).order('month', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as ClubCycle[];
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
