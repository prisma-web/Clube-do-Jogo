import { customGameErrorMessage, customGameLabels, UserFacingError, type CustomGameInput, type Game } from '@clube-do-jogo/domain';
import { rpcArgsWithNulls, type DataSupabaseClient } from './supabase';

function rpcArgs(input: CustomGameInput) {
  return {
    game_title: input.title,
    game_year: input.year,
    game_platform: input.platform || null,
    game_description: input.description || null,
  };
}

export async function createCustomGame(supabase: DataSupabaseClient, clubId: string, input: CustomGameInput): Promise<Game> {
  const { data, error } = await supabase.rpc(
    'create_custom_game',
    rpcArgsWithNulls<'create_custom_game'>({
      target_club: clubId,
      ...rpcArgs(input),
      cover: input.cover || null,
    }),
  );
  if (error) throw new UserFacingError(customGameErrorMessage(error));
  return data as Game;
}

export async function updateCustomGame(supabase: DataSupabaseClient, gameId: string, input: CustomGameInput): Promise<Game> {
  const { data, error } = await supabase.rpc(
    'update_custom_game',
    rpcArgsWithNulls<'update_custom_game'>({
      target_game: gameId,
      ...rpcArgs(input),
      cover: input.cover === undefined ? null : input.cover === null ? '' : input.cover,
    }),
  );
  if (error) throw new UserFacingError(customGameErrorMessage(error));
  return data as Game;
}

export async function deleteCustomGame(supabase: DataSupabaseClient, gameId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_custom_game', { target_game: gameId });
  if (error) throw new UserFacingError(customGameErrorMessage(error, customGameLabels.deleteFailed));
}

export async function readCustomGameIds(supabase: DataSupabaseClient, clubId: string): Promise<string[]> {
  const { data, error } = await supabase.from('games').select('id').eq('custom_club_id', clubId);
  if (error) throw error;
  return (data || []).map((row) => row.id);
}

const likePattern = (query: string) => `%${query.trim().replace(/[\\%_]/g, '\\$&')}%`;

export async function searchCustomGames(supabase: DataSupabaseClient, query: string, clubIds?: readonly string[] | null): Promise<Game[]> {
  if (query.trim().length < 2) return [];
  let request = supabase.from('games').select('*').not('custom_club_id', 'is', null).is('merged_into', null).ilike('title', likePattern(query)).order('title').limit(10);
  if (clubIds) {
    if (!clubIds.length) return [];
    request = request.in('custom_club_id', [...clubIds]);
  }
  const { data, error } = await request;
  if (error) throw error;
  return (data || []) as Game[];
}
