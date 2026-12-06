export interface NoteStart {
  imageUrl: string;
  scene: number;
}

const key = (gameId: string) => `clube-do-jogo:note-start:${gameId}`;

export function startNoteWith(gameId: string, start: NoteStart) {
  try {
    window.sessionStorage.setItem(key(gameId), JSON.stringify(start));
  } catch {
  }
}

export function peekNoteStart(gameId: string): NoteStart | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(key(gameId)) || "null") as Partial<NoteStart> | null;
    return value && typeof value.imageUrl === "string" && typeof value.scene === "number"
      ? { imageUrl: value.imageUrl, scene: value.scene }
      : null;
  } catch {
    return null;
  }
}

export function clearNoteStart(gameId: string) {
  try {
    window.sessionStorage.removeItem(key(gameId));
  } catch {
  }
}
