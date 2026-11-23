/**
 * Turns errors from fetch, PostgREST/Supabase and database triggers into short Portuguese
 * messages for members. Raw English or Postgres text never reaches the screen: an error that is
 * not recognised gets the caller's fallback.
 */

/** An error whose message was written for members and can be shown as is. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

export const DEFAULT_ERROR_MESSAGE = "Não foi possível concluir a ação.";
export const OFFLINE_MESSAGE =
  "Sem conexão com a internet. Verifique sua rede e tente novamente.";

const NETWORK_PATTERN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet connection appears to be offline|err_internet_disconnected|err_network/i;

// Database triggers raise these (supabase/migrations: enforce_club_vote, cycle guards, guard_personal_payload).
// Both the historical English messages and snake_case codes are recognised.
const KNOWN_MESSAGES: Array<[RegExp, string]> = [
  [
    /vote[_ ]limit[_ ]reached/i,
    "Você já usou todos os seus votos “Jogaria” neste ciclo. Remova um para votar em outro jogo.",
  ],
  [
    /invalid or closed cycle|invalid[_ ]cycle|cycle[_ ]not[_ ]active/i,
    "A votação deste ciclo não está aberta.",
  ],
  [/cycle[_ ]closed/i, "Este ciclo já foi encerrado. A votação está fechada."],
  [
    /membership[_ ]required/i,
    "Você precisa ser membro ativo deste clube para fazer isso.",
  ],
  [
    /too many changes|rate[_ ]limit/i,
    "Muitas alterações em pouco tempo. Aguarde um minuto e tente novamente.",
  ],
  [/platform_limit_reached/i, "Você atingiu o limite de 100 consoles."],
  [
    /user_platforms_fields_valid/i,
    "Os dados deste console não são válidos. Escolha outro resultado da busca.",
  ],
  [
    /game_progress_rating_details_shape/i,
    "Não foi possível salvar a nota detalhada. Atualize a página e tente novamente.",
  ],
  [
    /note_image_too_large/i,
    "A imagem ficou grande demais. Escolha outra imagem.",
  ],
  [
    /note_image_quota_exceeded/i,
    "Suas anotações já usam o limite de 50 MB em imagens.",
  ],
  [/note_image_invalid/i, "Use uma imagem PNG, JPEG, WebP ou GIF."],
  [
    /jwt expired|invalid jwt|auth session missing|not authenticated/i,
    "Sua sessão expirou. Entre novamente para continuar.",
  ],
];

const KNOWN_CODES: Record<string, string> = {
  "42501": "Você não tem permissão para fazer isso.",
  "23505": "Isso já estava registrado.",
  "23503": "Este item não existe mais. Atualize a página.",
  "23514": "Algum dado está fora do limite permitido.",
  "22001": "O texto ficou longo demais.",
  PGRST301: "Sua sessão expirou. Entre novamente para continuar.",
  PGRST303: "Sua sessão expirou. Entre novamente para continuar.",
};

function field(error: unknown, name: "message" | "code" | "hint"): string {
  if (!error || typeof error !== "object" || !(name in error)) return "";
  const value = (error as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}

/** True for a request that never reached the server (offline, DNS, aborted connection). */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return true;
  const message = field(error, "message");
  return NETWORK_PATTERN.test(message);
}

export function userErrorMessage(
  error: unknown,
  fallback = DEFAULT_ERROR_MESSAGE,
): string {
  if (error instanceof UserFacingError) return error.message;
  const message = field(error, "message");
  const code = field(error, "code");
  // Database contract: a stable snake_case key in `message`, the Portuguese text in `hint`.
  const hint = field(error, "hint");
  if (hint && /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(message)) return hint;
  for (const [pattern, text] of KNOWN_MESSAGES)
    if (pattern.test(message) || pattern.test(code)) return text;
  if (isNetworkError(error)) return OFFLINE_MESSAGE;
  if (code && KNOWN_CODES[code]) return KNOWN_CODES[code];
  return fallback;
}

export function toUserError(
  error: unknown,
  fallback = DEFAULT_ERROR_MESSAGE,
): UserFacingError {
  return error instanceof UserFacingError
    ? error
    : new UserFacingError(userErrorMessage(error, fallback));
}

/** Awaits a Supabase request and throws a member-friendly error when it failed. */
export async function ensureOk<T extends { error: unknown }>(
  request: PromiseLike<T>,
  fallback = DEFAULT_ERROR_MESSAGE,
): Promise<T> {
  let result: T;
  try {
    result = await request;
  } catch (error) {
    throw toUserError(error, fallback);
  }
  if (result.error) throw toUserError(result.error, fallback);
  return result;
}

/**
 * Reads a JSON API response, turning network failures, non-JSON error pages and `{ error }`
 * payloads into member-friendly errors. API routes in this app already answer in Portuguese.
 */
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
