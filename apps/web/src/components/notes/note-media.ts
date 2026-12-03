import { formatClock, formatDayHeading } from "../../lib/when";

export const NOTE_THUMB_MIN_RATIO = 0.6;
export const NOTE_THUMB_MAX_RATIO = 1.8;
export const NOTE_THUMB_FALLBACK_RATIO = 4 / 3;

export function noteThumbRatio(width: number, height: number) {
  if (!(width > 0) || !(height > 0)) return NOTE_THUMB_FALLBACK_RATIO;
  return Math.min(NOTE_THUMB_MAX_RATIO, Math.max(NOTE_THUMB_MIN_RATIO, width / height));
}

export interface NoteWithImage {
  id: string;
  createdAt: string;
  imageDataUrl?: string;
}

export interface NoteImages {
  images: string[];
  noteIds: string[];
  indexOf: (noteId: string) => number;
}

export function noteImages(notes: readonly NoteWithImage[]): NoteImages {
  const ordered = [...notes]
    .filter((note) => note.imageDataUrl)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const images = ordered.map((note) => note.imageDataUrl!);
  const noteIds = ordered.map((note) => note.id);
  const positions = new Map(noteIds.map((id, index) => [id, index]));
  return { images, noteIds, indexOf: (noteId) => positions.get(noteId) ?? -1 };
}

export function noteImageCaption(createdAt: string, now = new Date()) {
  const day = formatDayHeading(createdAt, now);
  const lead = day === "Hoje" || day === "Ontem" ? day.toLowerCase() : day;
  return `Na anotação de ${lead}, ${formatClock(createdAt)}`;
}
