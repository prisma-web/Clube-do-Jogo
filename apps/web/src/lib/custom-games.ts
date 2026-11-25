import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type { Game } from "./types";
import { UserFacingError } from "./user-errors";

/**
 * Club custom games (supabase/migrations/20261130050000_club_custom_games.sql, docs/custom-games.md):
 * a game a club adds for itself while the catalog does not have it. It is a `games` row with
 * `custom_club_id` set, so it works wherever a game id does; RLS shows it only to that club.
 */

export interface CustomGameInput {
  title: string;
  year: number | null;
  platform: string | null;
  description: string | null;
  /**
   * A data URL (PNG, JPEG or WebP, see `encodeCustomGameCover`). On update: `undefined` keeps the
   * current cover and `null` removes it.
   */
  cover?: string | null;
}

/** create_custom_game refuses covers above 200 000 characters (games_custom_fields); keep a margin. */
export const CUSTOM_GAME_COVER_MAX = 190_000;
/** A cover is shown at most ~300 px wide (game page); 2× for sharp screens. */
export const CUSTOM_GAME_COVER_ENCODINGS: Array<[number, number]> = [
  [720, 0.8],
  [600, 0.75],
  [480, 0.7],
  [360, 0.65],
];
export const CUSTOM_GAME_LIMITS = { title: 120, platform: 60, description: 1000 } as const;

export const isCustomGame = (game: Pick<Game, "custom_club_id"> | null | undefined) =>
  Boolean(game?.custom_club_id);

/** Portuguese text for the named errors of the custom game functions. */
export function customGameErrorMessage(error: unknown, fallback = "Não foi possível salvar o jogo.") {
  const value = (error && typeof error === "object" ? error : {}) as {
    message?: string;
    hint?: string;
    constraint?: string;
    details?: string;
  };
  const text = `${value.message || ""} ${value.details || ""}`;
  if (/games_custom_fields/.test(text)) return "A capa ficou grande demais ou em formato inválido. Escolha outra imagem.";
  if (/custom_game_invalid|custom_game_in_use|custom_game_merged|rate_limited/.test(text) && value.hint) return value.hint;
  if (/club_member_required/.test(text)) return "Você não participa deste clube.";
  if (/custom_game_edit_denied/.test(text)) return "Só quem adicionou o jogo ou um administrador do clube pode alterá-lo.";
  if (/custom_game_not_found/.test(text)) return "Este jogo não existe mais.";
  if (/custom_game_scope/.test(text)) return value.hint || "Este jogo personalizado é de outro clube.";
  if (error instanceof Error && error.message && !/^[a-z_]+$/.test(error.message)) return error.message;
  return fallback;
}

function rpcArgs(input: CustomGameInput) {
  return {
    game_title: input.title,
    game_year: input.year,
    game_platform: input.platform || null,
    game_description: input.description || null,
  };
}

export async function createCustomGame(supabase: DataSupabaseClient, clubId: string, input: CustomGameInput): Promise<Game> {
  const { data, error } = await supabase.rpc("create_custom_game", rpcArgsWithNulls<"create_custom_game">({
    target_club: clubId,
    ...rpcArgs(input),
    cover: input.cover || null,
  }));
  if (error) throw new UserFacingError(customGameErrorMessage(error));
  return data as Game;
}

export async function updateCustomGame(supabase: DataSupabaseClient, gameId: string, input: CustomGameInput): Promise<Game> {
  const { data, error } = await supabase.rpc("update_custom_game", rpcArgsWithNulls<"update_custom_game">({
    target_game: gameId,
    ...rpcArgs(input),
    cover: input.cover === undefined ? null : input.cover === null ? "" : input.cover,
  }));
  if (error) throw new UserFacingError(customGameErrorMessage(error));
  return data as Game;
}

export async function deleteCustomGame(supabase: DataSupabaseClient, gameId: string) {
  const { error } = await supabase.rpc("delete_custom_game", { target_game: gameId });
  if (error) throw new UserFacingError(customGameErrorMessage(error, "Não foi possível excluir o jogo."));
}

/** `%` and `_` are wildcards in ILIKE; a title search must match them literally. */
const likePattern = (query: string) => `%${query.trim().replace(/[\\%_]/g, "\\$&")}%`;

/**
 * Custom games whose title contains `query`, live ones only (a merged one now lives in the catalog).
 * With `clubIds`, only those clubs' games; otherwise every custom game the person may see (RLS:
 * their clubs, plus games already in their own diary).
 */
export async function searchCustomGames(
  supabase: DataSupabaseClient,
  query: string,
  clubIds?: readonly string[] | null,
): Promise<Game[]> {
  if (query.trim().length < 2) return [];
  let request = supabase
    .from("games")
    .select("*")
    .not("custom_club_id", "is", null)
    .is("merged_into", null)
    .ilike("title", likePattern(query))
    .order("title")
    .limit(10);
  if (clubIds) {
    if (!clubIds.length) return [];
    request = request.in("custom_club_id", [...clubIds]);
  }
  const { data, error } = await request;
  if (error) throw error;
  return (data || []) as Game[];
}

/** Custom games first, then catalog results that are not already listed. */
export function withCustomGames<T extends { id: string }>(custom: readonly T[], catalog: readonly T[]): T[] {
  const seen = new Set(custom.map((game) => game.id));
  return [...custom, ...catalog.filter((game) => !seen.has(game.id))];
}
