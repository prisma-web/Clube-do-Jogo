import { untypedClient } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { stableError, type BackendErrorLike } from "@clube-do-jogo/domain/stable-errors";
import { clubErrorMessage } from "./club-errors";
import { OFFLINE_MESSAGE, UserFacingError, isNetworkError } from "./user-errors";

/**
 * Errors of the phase 2 RPCs (docs/phase2-backend-contract.md › Convenções), as text for members.
 * `key` is the stable key when the backend sent one (`meeting_time_past`, `invite_expired`, a limit's
 * constraint name, `forbidden`), so a screen can react to a specific rule.
 */
export class ClubRpcError extends UserFacingError {
  readonly key: string | null;
  constructor(message: string, key: string | null = null) {
    super(message);
    this.name = "ClubRpcError";
    this.key = key;
  }
}

/** 42501 comes with three English messages; each one means something different to the member. */
function forbiddenText(error: BackendErrorLike) {
  const message = error.message || "";
  if (/authentication required/i.test(message)) return "Sua sessão expirou. Entre novamente para continuar.";
  if (/membership required/i.test(message)) return "Você não participa deste clube, ou este item não existe mais.";
  if (/action not permitted/i.test(message)) return "Apenas administradores do clube podem fazer isso.";
  return "Você não tem permissão para fazer isso.";
}

export function clubRpcError(error: unknown, fallback: string): ClubRpcError {
  if (error instanceof ClubRpcError) return error;
  if (error instanceof UserFacingError) return new ClubRpcError(error.message);
  const backend = (error && typeof error === "object" ? error : {}) as BackendErrorLike;
  const stable = stableError(backend);
  if (stable?.kind === "forbidden") return new ClubRpcError(forbiddenText(backend), stable.key);
  if (stable) return new ClubRpcError(stable.text, stable.key);
  if (isNetworkError(error)) return new ClubRpcError(OFFLINE_MESSAGE, "offline");
  return new ClubRpcError(clubErrorMessage(error, fallback));
}

/** Calls an RPC and returns its data, or throws a `ClubRpcError` with Portuguese text. */
export async function callRpc<T>(
  supabase: DataSupabaseClient,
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

export function errorText(error: unknown, fallback: string) {
  return clubRpcError(error, fallback).message;
}
