import { clubErrorMessage, errorLabels, isNetworkError, OFFLINE_MESSAGE, stableError, UserFacingError, type BackendErrorLike } from '@clube-do-jogo/domain';
import { untypedClient } from './supabase';
import type { DatabasePort } from './port';

export class ClubRpcError extends UserFacingError {
  readonly key: string | null;
  readonly cause: unknown;
  constructor(message: string, key: string | null = null, cause?: unknown) {
    super(message);
    this.name = 'ClubRpcError';
    this.key = key;
    this.cause = cause;
  }
}

function forbiddenText(error: BackendErrorLike) {
  const message = error.message || '';
  if (/authentication required/i.test(message)) return errorLabels.sessionExpired;
  if (/membership required/i.test(message)) return 'Você não participa deste clube, ou este item não existe mais.';
  if (/action not permitted/i.test(message)) return 'Apenas administradores do clube podem fazer isso.';
  return errorLabels.forbidden;
}

export function clubRpcError(error: unknown, fallback: string): ClubRpcError {
  if (error instanceof ClubRpcError) return error;
  if (error instanceof UserFacingError) return new ClubRpcError(error.message, null, error);
  const backend = (error && typeof error === 'object' ? error : {}) as BackendErrorLike;
  const stable = stableError(backend);
  if (stable?.kind === 'forbidden') return new ClubRpcError(forbiddenText(backend), stable.key, error);
  if (stable) return new ClubRpcError(stable.text, stable.key, error);
  if (isNetworkError(error)) return new ClubRpcError(OFFLINE_MESSAGE, 'offline', error);
  return new ClubRpcError(clubErrorMessage(error, fallback), null, error);
}

export async function callRpc<T>(
  supabase: DatabasePort,
  name: string,
  args: Record<string, unknown> | undefined,
  fallback: string,
): Promise<T> {
  let result: { data: unknown; error: unknown };
  try {
    result = await untypedClient(supabase).rpc(name, args);
  } catch (error) {
    throw clubRpcError(error, fallback);
  }
  if (result.error) throw clubRpcError(result.error, fallback);
  return result.data as T;
}

export function errorText(error: unknown, fallback: string): string {
  return clubRpcError(error, fallback).message;
}
