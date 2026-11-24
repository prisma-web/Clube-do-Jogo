// The database's stable error contract, read from a PostgREST / supabase-js error:
//   ERRCODE P0001  -> `message` is a stable snake_case key, `hint` the Portuguese text
//   ERRCODE 23514  -> a named CHECK constraint (text limits), named in `message`/`details`
//   ERRCODE 42501  -> not signed in, not a member, or not allowed
// See docs/phase2-backend-contract.md for the keys of each feature.

export interface BackendErrorLike {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
  details?: string | null;
}

export interface StableError {
  /** The stable key (e.g. `meeting_time_past`), a constraint name, or `forbidden`. */
  key: string;
  /** Portuguese text ready to show. */
  text: string;
  kind: 'rule' | 'limit' | 'forbidden';
}

/** Text for the named limits of phase 2 (CHECK constraints). */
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
  favorite_games_position_range: 'Os favoritos de destaque são até cinco.',
};

const STABLE_KEY = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;

/**
 * Reads the stable error out of a backend error. Null when the error does not follow the
 * contract (network failure, unexpected database error): show a generic message then.
 */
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

/** The stable key only (`null` when the error does not follow the contract). */
export function stableErrorKey(error: BackendErrorLike | null | undefined): string | null {
  return stableError(error)?.key ?? null;
}

/** Text for an invite RPC that returned null (unknown link or code). */
export const INVITE_NOT_FOUND_TEXT = 'Convite não encontrado. Confira o link ou o código.';
