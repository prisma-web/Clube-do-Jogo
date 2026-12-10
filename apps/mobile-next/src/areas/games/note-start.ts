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

export interface NoteGallery {
  images: readonly string[];
  captions: readonly string[];
  noteIds: readonly string[];
}

const galleries = new Map<string, NoteGallery>();
const focusAfterViewer = new Map<string, string>();

export function showNoteGallery(gameId: string, gallery: NoteGallery) {
  galleries.set(gameId, gallery);
}

export function noteGallery(gameId: string): NoteGallery | null {
  return galleries.get(gameId) ?? null;
}

export function focusNoteLater(gameId: string, noteId: string) {
  focusAfterViewer.set(gameId, noteId);
}

export function takeNoteFocus(gameId: string): string | null {
  const id = focusAfterViewer.get(gameId) ?? null;
  focusAfterViewer.delete(gameId);
  return id;
}
