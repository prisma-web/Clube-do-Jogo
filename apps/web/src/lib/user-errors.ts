import { OFFLINE_MESSAGE, UserFacingError } from "@clube-do-jogo/domain";

export {
  DEFAULT_ERROR_MESSAGE,
  ensureOk,
  isNetworkError,
  OFFLINE_MESSAGE,
  toUserError,
  UserFacingError,
  userErrorMessage,
} from "@clube-do-jogo/domain";

export async function readJsonResponse<T>(
  request: Promise<Response>,
  fallback: string,
): Promise<T> {
  let response: Response;
  try {
    response = await request;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new UserFacingError(OFFLINE_MESSAGE);
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (response.status === 401)
    throw new UserFacingError(
      "Sua sessão expirou. Entre novamente para continuar.",
    );
  if (response.status === 429)
    throw new UserFacingError(
      "Muitas solicitações em pouco tempo. Aguarde um instante e tente novamente.",
    );
  if (!response.ok) {
    const reason =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : null;
    throw new UserFacingError(
      typeof reason === "string" && reason ? reason : fallback,
    );
  }
  if (payload === null) throw new UserFacingError(fallback);
  return payload as T;
}
