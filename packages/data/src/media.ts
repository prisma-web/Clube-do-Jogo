import { mediaImageLabels, type Game, type GameMugshot, type MediaImageType } from '@clube-do-jogo/domain';
import { ApiError, type ApiTransport } from './api';
import type { ApiErrorBody, MediaPictureResponse, Unvalidated } from './api-contracts';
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
