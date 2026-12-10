import { stableError } from './stable-errors';

export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingError';
  }
}

export const DEFAULT_ERROR_MESSAGE = 'Não foi possível concluir a ação.';
export const OFFLINE_MESSAGE =
  'Sem conexão com a internet. Verifique sua rede e tente novamente.';

const NETWORK_PATTERN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet connection appears to be offline|err_internet_disconnected|err_network/i;

const KNOWN_MESSAGES: Array<[RegExp, string]> = [
  [
    /vote[_ ]limit[_ ]reached/i,
    'Você já usou todos os seus votos “Jogaria” neste ciclo. Remova um para votar em outro jogo.',
  ],
  [
    /invalid or closed cycle|invalid[_ ]cycle|cycle[_ ]not[_ ]active/i,
    'A votação deste ciclo não está aberta.',
  ],
  [/cycle[_ ]closed/i, 'Este ciclo já foi encerrado. A votação está fechada.'],
  [
    /membership[_ ]required/i,
    'Você precisa ser membro ativo deste clube para fazer isso.',
  ],
  [
    /too many changes|rate[_ ]limit/i,
    'Muitas alterações em pouco tempo. Aguarde um minuto e tente novamente.',
  ],
  [/platform_limit_reached/i, 'Você atingiu o limite de 100 consoles.'],
  [
    /user_platforms_fields_valid/i,
    'Os dados deste console não são válidos. Escolha outro resultado da busca.',
  ],
  [
    /game_progress_rating_details_shape/i,
    'Não foi possível salvar a nota detalhada. Atualize a página e tente novamente.',
  ],
  [
    /note_image_too_large/i,
    'A imagem ficou grande demais. Escolha outra imagem.',
  ],
  [
    /note_image_quota_exceeded/i,
    'Suas anotações já usam o limite de 50 MB em imagens.',
  ],
  [/note_image_invalid/i, 'Use uma imagem PNG, JPEG, WebP ou GIF.'],
  [
    /jwt expired|invalid jwt|auth session missing|not authenticated/i,
    'Sua sessão expirou. Entre novamente para continuar.',
  ],
];

const KNOWN_CODES: Record<string, string> = {
  '42501': 'Você não tem permissão para fazer isso.',
  '23505': 'Isso já estava registrado.',
  '23503': 'Este item não existe mais. Atualize a página.',
  '23514': 'Algum dado está fora do limite permitido.',
  '22001': 'O texto ficou longo demais.',
  PGRST301: 'Sua sessão expirou. Entre novamente para continuar.',
  PGRST303: 'Sua sessão expirou. Entre novamente para continuar.',
};

function field(error: unknown, name: 'message' | 'code' | 'hint'): string {
  if (!error || typeof error !== 'object' || !(name in error)) return '';
  const value = (error as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    return true;
  const message = field(error, 'message');
  return NETWORK_PATTERN.test(message);
}

export function userErrorMessage(
  error: unknown,
  fallback = DEFAULT_ERROR_MESSAGE,
): string {
  if (error instanceof UserFacingError) return error.message;
  const message = field(error, 'message');
  const code = field(error, 'code');
  const hint = field(error, 'hint');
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

export const DIARY_ERROR_TEXT: Record<string, string> = {
  log_date_future: 'A data do registro não pode estar no futuro.',
  game_not_found: 'Este jogo não está mais no catálogo.',
  list_limit_reached: 'Você chegou ao limite de 100 listas.',
  list_item_limit_reached: 'Uma lista aceita até 500 jogos.',
  list_reorder_mismatch: 'A lista mudou em outro lugar. Confira a ordem e tente de novo.',
  list_item_duplicate: 'Este jogo já está na lista.',
  follow_invalid: 'Não é possível seguir a própria conta.',
  follow_not_allowed: 'Este perfil não está disponível para seguir.',
  follow_limit_reached: 'Você chegou ao limite de 1.000 pessoas seguidas.',
  rate_limited: 'Muitas alterações em pouco tempo. Aguarde um minuto e tente de novo.',
  forbidden: 'Você não tem permissão para fazer isso.',
};

export function diaryErrorKey(error: unknown): string | null {
  const row = error as { code?: string; message?: string; details?: string } | null;
  if (row?.code === '23505' && /game_list_items/.test(`${row.message} ${row.details}`)) return 'list_item_duplicate';
  return stableError(row)?.key ?? null;
}

export function diaryErrorMessage(error: unknown, fallback = 'Não foi possível concluir. Tente de novo.'): string {
  const key = diaryErrorKey(error);
  if (key && DIARY_ERROR_TEXT[key]) return DIARY_ERROR_TEXT[key];
  const stable = stableError(error as Parameters<typeof stableError>[0]);
  return stable?.text || userErrorMessage(error, fallback);
}
