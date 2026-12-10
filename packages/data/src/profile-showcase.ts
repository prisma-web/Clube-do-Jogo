import { FAVORITE_SLOTS, favoriteGenres, resolveTheme, type BackdropFraming, type ProfileGenre, type ThemeId } from '@clube-do-jogo/domain';
import { rpcArgsWithNulls, type DataSupabaseClient, type Json } from './supabase';

export interface ShowcaseGame {
  id: string;
  title: string;
  image_url: string | null;
}

export interface ProfileCover {
  gameIds: string[] | null;
  games: ShowcaseGame[];
  tone: string | null;
  framing: Record<string, BackdropFraming> | null;
  intensity: number | null;
  cuts: number[] | null;
}

export interface ProfileShowcase extends ProfileCover {
  genres: ProfileGenre[];
  theme: ThemeId | null;
  themesEnabled: boolean;
  canView: boolean;
  locked: boolean;
  requested: boolean;
}

export const NO_COVER: ProfileCover = { gameIds: null, games: [], tone: null, framing: null, intensity: null, cuts: null };
export const DEFAULT_SHOWCASE: ProfileShowcase = { ...NO_COVER, genres: [], theme: null, themesEnabled: false, canView: true, locked: false, requested: false };

const UNKNOWN_FIELD = 'PGRST204';
const UNIQUE_VIOLATION = '23505';

export async function fetchProfileShowcase(supabase: DataSupabaseClient, userId: string): Promise<ProfileShowcase> {
  const profile = await supabase.rpc('public_profile', { target_user: userId });
  if (profile.error) throw profile.error;
  const showcase = showcaseOf(profile.data);
  if (!showcase.gameIds?.length) return showcase;
  const { data, error } = await supabase.from('games').select('id,title,image_url').in('id', showcase.gameIds);
  if (error) throw error;
  return { ...showcase, games: data ?? [] };
}

function showcaseOf(data: unknown): ProfileShowcase {
  if (!data || typeof data !== 'object') return DEFAULT_SHOWCASE;
  const row = data as {
    backdrop_game_ids?: string[] | null;
    backdrop_tone?: string | null;
    backdrop_framing?: Record<string, BackdropFraming> | null;
    backdrop_intensity?: number | null;
    backdrop_cuts?: number[] | null;
    favorite_genres?: string[] | null;
    profile_theme?: string | null;
    profile_themes?: boolean;
    can_view?: boolean;
    profile_locked?: boolean;
    follow_requested?: boolean;
  };
  return {
    gameIds: row.backdrop_game_ids ?? null,
    games: [],
    tone: row.backdrop_tone ?? null,
    framing: row.backdrop_framing && typeof row.backdrop_framing === 'object' ? row.backdrop_framing : null,
    intensity: typeof row.backdrop_intensity === 'number' ? row.backdrop_intensity : null,
    cuts: row.backdrop_cuts?.length ? row.backdrop_cuts : null,
    genres: favoriteGenres(row.favorite_genres),
    theme: resolveTheme(row.profile_theme),
    themesEnabled: row.profile_themes === true,
    canView: row.can_view !== false,
    locked: row.profile_locked === true,
    requested: row.follow_requested === true,
  };
}

export async function saveProfileShowcase(supabase: DataSupabaseClient, userId: string, showcase: ProfileCover): Promise<void> {
  const cover = {
    backdrop_game_ids: showcase.gameIds?.slice(0, FAVORITE_SLOTS) ?? null,
    backdrop_tone: showcase.tone,
    backdrop_framing: showcase.framing as Json,
    backdrop_intensity: showcase.intensity,
  };
  const update = (values: typeof cover & { backdrop_cuts?: number[] | null }) => supabase.from('profiles').update(values).eq('id', userId);
  let { error } = await update({ ...cover, backdrop_cuts: showcase.cuts });
  if (error?.code === UNKNOWN_FIELD) ({ error } = await update(cover));
  if (error) throw error;
}

export async function saveFavoriteGenres(supabase: DataSupabaseClient, userId: string, genres: readonly ProfileGenre[]): Promise<void> {
  const { error } = await supabase.from('profiles').update({ favorite_genres: genres.length ? [...genres] : null }).eq('id', userId);
  if (error) throw error;
}

export interface FavoriteArrangement {
  added: string[];
  shown: string[];
  hidden: string[];
}

export async function saveFavoriteArrangement(supabase: DataSupabaseClient, userId: string, { added, shown, hidden }: FavoriteArrangement): Promise<void> {
  if (added.length) {
    const { error } = await supabase
      .from('favorite_games')
      .upsert(added.map(game_id => ({ user_id: userId, game_id })), { onConflict: 'user_id,game_id', ignoreDuplicates: true });
    if (error) throw error;
  }
  const { error } = await supabase.rpc('arrange_favorite_games', { shown_ids: shown, hidden_ids: hidden });
  if (error) throw error;
}

export interface FavoritePlace {
  position: number | null;
  hidden?: boolean;
  created_at: string;
}

export async function addFavorite(supabase: DataSupabaseClient, userId: string, gameId: string, restored?: FavoritePlace | null): Promise<void> {
  const { error } = await supabase.from('favorite_games').upsert(
    {
      user_id: userId,
      game_id: gameId,
      ...(restored && { created_at: restored.created_at }),
      ...(restored?.position && { position: restored.position }),
      ...(restored?.hidden && { hidden: true }),
    },
    { onConflict: 'user_id,game_id' },
  );
  if (error?.code === UNIQUE_VIOLATION && restored?.position) return addFavorite(supabase, userId, gameId, { ...restored, position: null });
  if (error) throw error;
}

export async function fetchIsFavorite(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<boolean> {
  const { data, error } = await supabase.from('favorite_games').select('game_id').eq('user_id', userId).eq('game_id', gameId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function removeFavorite(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<FavoritePlace | null> {
  const { data, error } = await supabase.from('favorite_games').delete().eq('user_id', userId).eq('game_id', gameId).select('*').maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveProfileTheme(supabase: DataSupabaseClient, theme: ThemeId | null): Promise<void> {
  const { error } = await supabase.rpc('set_profile_theme', rpcArgsWithNulls<'set_profile_theme'>({ new_theme: theme }));
  if (error) throw error;
}
