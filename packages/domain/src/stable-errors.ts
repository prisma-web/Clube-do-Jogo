export interface BackendErrorLike {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
  details?: string | null;
}

export interface StableError {
  key: string;
  text: string;
  kind: 'rule' | 'limit' | 'forbidden';
}

export const LIMIT_MESSAGES: Record<string, string> = {
  club_meetings_title_limit: 'O título do encontro aceita até 120 caracteres.',
  club_meetings_notes_limit: 'As observações aceitam até 2.000 caracteres.',
  club_meetings_location_name_limit: 'O nome do lugar aceita até 160 caracteres.',
  club_meetings_location_url_valid: 'Use um link que comece com https:// (até 500 caracteres).',
  club_meetings_cancel_reason_limit: 'O motivo aceita até 280 caracteres.',
  club_meeting_options_location_name_limit: 'O nome do lugar aceita até 160 caracteres.',
  club_meeting_options_location_url_valid: 'Use um link que comece com https:// (até 500 caracteres).',
  club_meeting_rsvps_reason_limit: 'A justificativa aceita até 280 caracteres.',
  club_messages_body_limit: 'A mensagem precisa ter entre 1 e 4.000 caracteres.',
  club_message_reactions_emoji_limit: 'Reação inválida.',
  game_logs_rating_range: 'A nota vai de meia a cinco estrelas.',
  game_logs_review_limit: 'A resenha aceita até 5.000 caracteres.',
  game_logs_platform_limit: 'A plataforma aceita até 80 caracteres.',
  game_lists_title_limit: 'O título da lista precisa ter entre 1 e 120 caracteres.',
  game_lists_description_limit: 'A descrição da lista aceita até 2.000 caracteres.',
  game_list_items_note_limit: 'A nota do item aceita até 500 caracteres.',
  favorite_games_position_range: 'O perfil mostra até 500 favoritos.',
};

const STABLE_KEY = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;

export function stableError(error: BackendErrorLike | null | undefined): StableError | null {
  if (!error) return null;
  const message = error.message || '';
  if (error.code === 'P0001' && STABLE_KEY.test(message)) {
    return { key: message, text: error.hint || 'Não foi possível concluir. Tente de novo.', kind: 'rule' };
  }
  if (error.code === '23514') {
    const constraint = Object.keys(LIMIT_MESSAGES).find(name => message.includes(`"${name}"`) || (error.details || '').includes(name));
    if (constraint) return { key: constraint, text: LIMIT_MESSAGES[constraint], kind: 'limit' };
  }
  if (error.code === '42501') {
    return { key: 'forbidden', text: 'Você não tem permissão para fazer isso.', kind: 'forbidden' };
  }
  return null;
}

export function stableErrorKey(error: BackendErrorLike | null | undefined): string | null {
  return stableError(error)?.key ?? null;
}

export const INVITE_NOT_FOUND_TEXT = 'Convite não encontrado. Confira o link ou o código.';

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
  const row = error as BackendErrorLike | null;
  if (row?.code === '23505' && /game_list_items/.test(`${row.message} ${row.details}`)) return 'list_item_duplicate';
  return stableError(row)?.key ?? null;
}

export function diaryErrorText(error: unknown): string | null {
  const key = diaryErrorKey(error);
  if (key && DIARY_ERROR_TEXT[key]) return DIARY_ERROR_TEXT[key];
  return stableError(error as BackendErrorLike | null)?.text || null;
}
