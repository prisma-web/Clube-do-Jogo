import { UserFacingError } from '@clube-do-jogo/domain';
import type { ApiErrorBody, Unvalidated } from './api-contracts';

export interface ApiTransport {
  request(path: string, init?: RequestInit): Promise<Response>;
}

export class ApiError extends UserFacingError {
  readonly code: string;

  constructor(status: number, message: string, code = String(status)) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export async function readApiJson<T>(transport: ApiTransport, path: string, init?: RequestInit): Promise<T> {
  const response = await transport.request(path, init);
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload
      ? String((payload as Unvalidated<ApiErrorBody>).error)
      : 'A API não conseguiu concluir a solicitação.';
    throw new ApiError(response.status, message);
  }
  return payload as T;
}
