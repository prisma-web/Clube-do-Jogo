import { checkMediaImage, mediaImageLabels, MEDIA_IMAGE_EXTENSION, type MediaImageRule, type MediaImageType } from './media-image';
import { NOTE_IMAGE_ENCODINGS, NOTE_IMAGE_MAX_GIF_BYTES, noteImageLabels } from './image-encoding';

export type NoteImageType = MediaImageType | 'image/gif';

export const NOTE_IMAGE: MediaImageRule = {
  maxBytes: 1_125_000,
  maxSide: 1600,
  encodings: NOTE_IMAGE_ENCODINGS.map(([side, quality]): [number, number] => [side, quality]),
};

export const NOTE_IMAGE_EXTENSION: Record<NoteImageType, string> = { ...MEDIA_IMAGE_EXTENSION, 'image/gif': 'gif' };

export const NOTE_IMAGE_KEY_PATTERN = /^notes\/[0-9a-f-]{36}\/[0-9a-f]{64}\.(webp|jpg|png|gif)$/;

export const NOTE_IMAGE_URLS_MAX_KEYS = 100;

export function noteImageKey(userId: string, sha256: string, type: NoteImageType): string {
  return `notes/${userId}/${sha256}.${NOTE_IMAGE_EXTENSION[type]}`;
}

export function isNoteImageKey(value: unknown): value is string {
  return typeof value === 'string' && NOTE_IMAGE_KEY_PATTERN.test(value);
}

export function noteImageKeyOwnedBy(key: string, userId: string): boolean {
  return isNoteImageKey(key) && key.startsWith(`notes/${userId}/`);
}

const isGif = (bytes: Uint8Array) =>
  bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
  && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61;

export function checkNoteImage(bytes: Uint8Array): { problem: string } | { type: NoteImageType } {
  if (!bytes.byteLength) return { problem: mediaImageLabels.empty };
  if (isGif(bytes)) {
    if (bytes.byteLength > NOTE_IMAGE_MAX_GIF_BYTES) return { problem: noteImageLabels.gifTooLarge };
    return (bytes[6] | (bytes[7] << 8)) > 0 && (bytes[8] | (bytes[9] << 8)) > 0 ? { type: 'image/gif' } : { problem: noteImageLabels.wrongType };
  }
  const checked = checkMediaImage(bytes, NOTE_IMAGE);
  if ('problem' in checked) return { problem: checked.problem === mediaImageLabels.wrongType ? noteImageLabels.wrongType : checked.problem };
  return { type: checked.image.type };
}

export interface NoteImageFields {
  imageDataUrl?: string;
  imageKey?: string;
}

export function noteImageSource(note: NoteImageFields, urls?: ReadonlyMap<string, string>): string | undefined {
  return note.imageDataUrl || (note.imageKey ? urls?.get(note.imageKey) : undefined);
}

export function hasNoteImage(note: NoteImageFields): boolean {
  return Boolean(note.imageDataUrl || note.imageKey);
}

export function noteImageKeys(notes: readonly NoteImageFields[]): string[] {
  return [...new Set(notes.flatMap(note => (note.imageKey && !note.imageDataUrl ? [note.imageKey] : [])))].sort();
}
