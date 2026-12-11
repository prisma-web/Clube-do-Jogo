export class DataError extends Error {
  readonly operation: string;
  readonly cause: unknown;
  readonly code?: string;

  constructor(operation: string, message: string, cause?: unknown, code?: string) {
    super(message);
    this.name = 'DataError';
    this.operation = operation;
    this.cause = cause;
    this.code = code;
  }
}

type ServerErrorShape = { code?: string; message?: string; details?: string; hint?: string };

function serverError(value: unknown): ServerErrorShape | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const text = (key: string) => typeof record[key] === 'string' ? record[key] as string : undefined;
  return { code: text('code'), message: text('message'), details: text('details'), hint: text('hint') };
}

function hasOwn(record: object, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function errorCode(value: unknown) {
  return serverError(value)?.code;
}

export const SERVER_RULE_MESSAGES = {
  vote_limit_reached: 'Você já usou todos os seus votos "Jogaria" neste ciclo. Remova um para votar neste jogo.',
  cycle_closed: 'Este ciclo já foi encerrado. Atualize para ver o ciclo atual.',
  votes_revealed: 'Os votos foram revelados e estão trancados. Um administrador pode escondê-los de novo para liberar mudanças.',
  secret_voting_off: 'Ative o voto secreto nas configurações do clube primeiro.',
  platform_limit_reached: 'Limite de 100 consoles por conta.',
  note_image_invalid: 'Use uma imagem PNG, JPEG, WebP ou GIF.',
  note_image_too_large: 'A imagem é grande demais. Use uma imagem de até 1 MB.',
  note_image_quota_exceeded: 'Suas anotações já usam o limite de 50 MB em imagens. Apague imagens antigas para anexar novas.',
  rate_limited: 'Muitas alterações em pouco tempo. Tente novamente em um minuto.',
} as const;

export const CONSTRAINT_MESSAGES: Record<string, string> = {
  profiles_name_length: 'O nome deve ter no máximo 100 caracteres.',
  profiles_bio_length: 'A descrição deve ter no máximo 1000 caracteres.',
  profiles_avatar_url_valid: 'Use um endereço de imagem https com até 2048 caracteres para o avatar.',
  user_platforms_fields_valid: 'Os dados do console são inválidos.',
  game_progress_rating_details_shape: 'Os critérios da avaliação são inválidos.',
};

export type ServerRuleKey = keyof typeof SERVER_RULE_MESSAGES;

function parsedCap(details: string | undefined): number | null {
  const cap = Number.parseInt(details ?? '', 10);
  return Number.isInteger(cap) && cap > 0 ? cap : null;
}

function voteLimitMessage(details: string | undefined) {
  const cap = parsedCap(details);
  if (cap === null) return SERVER_RULE_MESSAGES.vote_limit_reached;
  return cap === 1
    ? 'Você já usou seu voto "Jogaria" neste ciclo. Remova-o para votar neste jogo.'
    : `Você já usou seus ${cap} votos "Jogaria" neste ciclo. Remova um para votar neste jogo.`;
}

export function describeServerError(value: unknown): { code: string; message: string } | null {
  const error = serverError(value);
  if (!error) return null;
  const raised = error.message?.trim() || '';
  if (error.code === 'P0001') {
    if (raised === 'vote_limit_reached') return { code: raised, message: voteLimitMessage(error.details) };
    if (hasOwn(SERVER_RULE_MESSAGES, raised)) {
      return { code: raised, message: SERVER_RULE_MESSAGES[raised as ServerRuleKey] };
    }
    if (/^Too many changes/i.test(raised)) return { code: 'rate_limited', message: SERVER_RULE_MESSAGES.rate_limited };
    if (/^[a-z][a-z0-9_]*$/.test(raised) && error.hint?.trim()) return { code: raised, message: error.hint.trim() };
    return null;
  }
  if (error.code === '23514') {
    const constraint = /check constraint "([^"]+)"/.exec(raised)?.[1];
    if (constraint && hasOwn(CONSTRAINT_MESSAGES, constraint)) {
      return { code: constraint, message: CONSTRAINT_MESSAGES[constraint] };
    }
  }
  return null;
}

const ABSENT_FUNCTION_CODES = new Set(['PGRST202', '42883']);

export function isAbsentFunction(error: { code?: string } | null | undefined): boolean {
  return Boolean(error?.code && ABSENT_FUNCTION_CODES.has(error.code));
}

export function dataErrorCode(value: unknown): string | undefined {
  if (value instanceof DataError) return value.code ?? describeServerError(value.cause)?.code;
  return describeServerError(value)?.code;
}

export function voteLimitCap(value: unknown): number | null {
  const error = serverError(value instanceof DataError ? value.cause : value);
  if (error?.code !== 'P0001' || error.message?.trim() !== 'vote_limit_reached') return null;
  return parsedCap(error.details);
}

export function isNoteImageRejection(value: unknown): boolean {
  const code = dataErrorCode(value);
  return code === 'note_image_invalid' || code === 'note_image_too_large' || code === 'note_image_quota_exceeded';
}

export function toDataError(operation: string, message: string, cause: unknown): DataError {
  if (cause instanceof DataError) return cause;

  const code = errorCode(cause);
  if (code === '401' || code === 'PGRST301' || code === 'invalid_grant') {
    return new DataError(operation, 'Sua sessão expirou. Entre novamente para continuar.', cause);
  }
  if (code === 'refused-after-refresh') {
    return new DataError(operation, 'O servidor recusou o acesso mesmo com a sessão renovada. Avise quem cuida do clube.', cause);
  }
  if (code === '23505') {
    return new DataError(operation, 'Este registro já existe.', cause);
  }
  const described = describeServerError(cause);
  if (described) return new DataError(operation, described.message, cause, described.code);

  return new DataError(operation, message, cause);
}

export async function withDataErrors<T>(operation: string, message: string, task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (cause) {
    throw toDataError(operation, message, cause);
  }
}

export function requireValue<T>(value: T | null | undefined, operation: string, message: string): T {
  if (value == null) throw new DataError(operation, message);
  return value;
}
