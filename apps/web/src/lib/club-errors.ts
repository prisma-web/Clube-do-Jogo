import {
  DEFAULT_ERROR_MESSAGE,
  UserFacingError,
  userErrorMessage,
} from "./user-errors";

/**
 * Member-facing text for errors raised by club flows (votes, comments, reactions, cycle
 * decisions, membership). Database functions follow a contract where `message` is a stable
 * snake_case key and `hint` carries the Portuguese text (supabase/migrations
 * 20261126070000_vote_rules_realtime.sql); older deployments still raise English messages, so
 * both are recognised. Unknown errors get a generic sentence, never the raw text.
 */
const CLUB_MESSAGES: Array<[RegExp, string]> = [
  [
    /vote[_ ]limit[_ ]reached/i,
    "Você já usou todos os seus votos “Jogaria” neste ciclo. Remova um voto para escolher outro jogo.",
  ],
  [
    /invalid or closed cycle|cycle is not active|cycle[_ ]closed|invalid[_ ]cycle/i,
    "Este ciclo não está mais aberto. Atualize a página para ver o ciclo atual.",
  ],
  [
    /club_comments_body_check|invalid comment/i,
    "O comentário precisa ter entre 1 e 4.000 caracteres.",
  ],
  [/invalid reply/i, "Não é possível responder a este comentário."],
  [
    /invalid input syntax for type uuid/i,
    "Aguarde o comentário terminar de ser enviado e tente de novo.",
  ],
  [/invalid reaction scope/i, "Não foi possível reagir a este comentário."],
  [
    /too many comments/i,
    "Você comentou muitas vezes em pouco tempo. Aguarde um pouco e tente novamente.",
  ],
  [
    /only latest change can be undone/i,
    "Só a decisão mais recente do clube pode ser desfeita.",
  ],
  [
    /cycle has contributions/i,
    "Este ciclo já tem participações. Modere-as antes de desfazer a decisão.",
  ],
  [
    /cycle changed/i,
    "O ciclo mudou desde esta decisão, então ela não pode mais ser desfeita.",
  ],
  [
    /redo expired or superseded/i,
    "O prazo para refazer terminou ou outra decisão foi tomada depois.",
  ],
  [
    /admin required|owner required/i,
    "Apenas administradores do clube podem fazer isso.",
  ],
  [/action not permitted/i, "Você não tem permissão para fazer isso."],
  [/profiles_name_length/i, "O nome pode ter no máximo 100 caracteres."],
  [/profiles_bio_length/i, "A bio pode ter no máximo 1.000 caracteres."],
  [
    /profiles_avatar_url_valid/i,
    "Use um endereço de imagem que comece com https://.",
  ],
  [
    /daily club limit/i,
    "Você atingiu o limite de clubes criados hoje. Tente novamente amanhã.",
  ],
];

function field(error: unknown, name: string): string {
  if (!error || typeof error !== "object" || !(name in error)) return "";
  const value = (error as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}

export function clubErrorMessage(
  error: unknown,
  fallback = `${DEFAULT_ERROR_MESSAGE} Tente novamente.`,
): string {
  if (error instanceof UserFacingError) return error.message;
  const message = field(error, "message");
  const hint = field(error, "hint");
  // New contract: stable key in `message`, Portuguese text in `hint`.
  if (hint && /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(message)) return hint;
  for (const [pattern, text] of CLUB_MESSAGES)
    if (pattern.test(message)) return text;
  return userErrorMessage(error, fallback);
}

/** True when the error is the per-cycle vote cap (any deployment version). */
export function isVoteLimitError(error: unknown) {
  return /vote[_ ]limit[_ ]reached/i.test(field(error, "message"));
}
