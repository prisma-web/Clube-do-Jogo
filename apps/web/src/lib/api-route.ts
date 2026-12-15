import { NextResponse } from 'next/server';
import type { ApiErrorStatus, ApiResult, ApiRouteKey } from '@clube-do-jogo/data';
import { WorkerKeysUnavailableError } from './request-identity';

type ContractResponseInit<K extends ApiRouteKey> = Omit<ResponseInit, 'status'> & { status?: ApiErrorStatus<K> };

export function contractJson<K extends ApiRouteKey>() {
  return (body: ApiResult<K>, init?: ContractResponseInit<K>) => NextResponse.json(body, init);
}

export function keysUnavailableResponse(error: unknown): NextResponse {
  if (!(error instanceof WorkerKeysUnavailableError)) throw error;
  return NextResponse.json(
    { error: 'Não foi possível confirmar sua sessão agora. Tente novamente em instantes.' },
    { status: 503 },
  );
}

export function identityRoute<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return (...args: Args): Promise<Response> => handler(...args).catch(keysUnavailableResponse);
}
