export interface NoteStart {
  imageUrl: string;
  scene: number;
}

const starts = new Map<string, NoteStart>();

export function startNoteWith(gameId: string, start: NoteStart) {
  starts.set(gameId, start);
}

export function peekNoteStart(gameId: string): NoteStart | null {
  return starts.get(gameId) ?? null;
}

export function clearNoteStart(gameId: string) {
  starts.delete(gameId);
}
