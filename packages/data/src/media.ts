import { isNoteImageKey, mediaImageLabels, NOTE_IMAGE_URLS_MAX_KEYS, noteImageKeyOwnedBy, type Game, type GameMugshot, type LocalNote, type MediaImageType, type NoteImageType } from '@clube-do-jogo/domain';
import { ApiError, readApiJson, type ApiTransport } from './api';
import { apiRoutes, type ApiErrorBody, type MediaPictureResponse, type NoteImageResponse, type NoteImageUrlsRequest, type NoteImageUrlsResponse, type Unvalidated } from './api-contracts';
import type { DataScope } from './client';

export interface GameMediaQuery extends DataScope {
  gameId: string;
}

export type { Game, GameMugshot };

export async function uploadMediaPicture<T extends MediaPictureResponse = MediaPictureResponse>(transport: ApiTransport, path: string, body: Blob | Uint8Array<ArrayBuffer>, type: MediaImageType): Promise<T> {
  const response = await transport.request(path, { method: 'POST', headers: { 'Content-Type': type }, body });
  const payload = (await response.json().catch(() => ({}))) as Unvalidated<MediaPictureResponse & ApiErrorBody> | null;
  if (!response.ok || typeof payload?.url !== 'string') {
    throw new ApiError(response.status, typeof payload?.error === 'string' && payload.error ? payload.error : mediaImageLabels.uploadFailed);
  }
  return payload as T;
}

const NOTE_DATA_URL = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]*={0,2})$/;

export function noteImageBytes(dataUrl: string): { bytes: Uint8Array<ArrayBuffer>; type: NoteImageType } | null {
  const match = NOTE_DATA_URL.exec(dataUrl);
  if (!match || !match[2] || match[2].length % 4 !== 0) return null;
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return { bytes, type: match[1] as NoteImageType };
  } catch {
    return null;
  }
}

export async function uploadNoteImage(transport: ApiTransport, body: Blob | Uint8Array<ArrayBuffer>, type: NoteImageType): Promise<NoteImageResponse> {
  const response = await transport.request(apiRoutes.mediaNote.path, { method: apiRoutes.mediaNote.method, headers: { 'Content-Type': type }, body });
  const payload = (await response.json().catch(() => ({}))) as Unvalidated<NoteImageResponse & ApiErrorBody> | null;
  if (!response.ok || !isNoteImageKey(payload?.key) || typeof payload?.url !== 'string') {
    throw new ApiError(response.status, typeof payload?.error === 'string' && payload.error ? payload.error : mediaImageLabels.uploadFailed);
  }
  return { key: payload.key, url: payload.url };
}

export async function readNoteImageUrls(transport: ApiTransport, keys: readonly string[]): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  for (let start = 0; start < keys.length; start += NOTE_IMAGE_URLS_MAX_KEYS) {
    const batch = keys.slice(start, start + NOTE_IMAGE_URLS_MAX_KEYS);
    const payload = await readApiJson<Unvalidated<NoteImageUrlsResponse>>(transport, apiRoutes.noteImageUrls.path, {
      method: apiRoutes.noteImageUrls.method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keys: batch } satisfies NoteImageUrlsRequest),
    });
    const urls = payload?.urls && typeof payload.urls === 'object' ? (payload.urls as Record<string, unknown>) : {};
    for (const key of batch) if (typeof urls[key] === 'string') resolved.set(key, urls[key] as string);
  }
  return resolved;
}

export async function offloadNoteImage(note: LocalNote, transport: ApiTransport | null): Promise<LocalNote> {
  if (!note.imageDataUrl || !transport) return note;
  const image = noteImageBytes(note.imageDataUrl);
  if (!image) return note;
  try {
    const { key } = await uploadNoteImage(transport, image.bytes, image.type);
    if (!noteImageKeyOwnedBy(key, note.userId)) return note;
    const moved: LocalNote = { ...note, imageKey: key };
    delete moved.imageDataUrl;
    return moved;
  } catch {
    return note;
  }
}
