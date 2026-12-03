import type { SupabaseClient } from '@supabase/supabase-js';
import {
  FAVORITE_SLOTS,
  sortFavorites,
  type BackdropFraming,
  stableError,
  type DiaryVisibility,
  type FriendActivityPage,
  type GameList,
  type GameLog,
  type GameStatus,
  type ProfileStats,
  type RatingDetails,
  type UserNotification,
} from '@clube-do-jogo/domain';

export const DIARY_GAME_COLUMNS = 'id,title,image_url,release_year,platforms';
export const DIARY_PAGE_SIZE = 40;

export interface DiaryGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
  platforms?: string[] | null;
}

export interface DiaryEntry extends GameLog {
  game: DiaryGame;
}

export interface DiaryPage {
  entries: DiaryEntry[];
  hasMore: boolean;
}

export interface ShelfEntry {
  game: DiaryGame;
  status: GameStatus;
  updated_at: string;
  rating: number | null;
  liked: boolean;
}

export interface FavoriteEntry {
  game: DiaryGame;
  position: number | null;
  created_at: string;
}

export interface ListSummary extends GameList {
  item_count: number;
  covers: DiaryGame[];
}

export interface GameDiary {
  status: GameStatus | null;
  logs: GameLog[];
}

export interface LogInput {
  played_on: string;
  status_after: GameStatus | null;
  rating: number | null;
  rating_details: RatingDetails | null;
  liked: boolean;
  review: string | null;
  spoiler: boolean;
  platform: string | null;
  replay: boolean;
  visibility: DiaryVisibility;
}

export interface GameClubRelation {
  kind: 'current' | 'voting' | 'past';
  club_id: string;
  club_name: string;
  club_slug: string;
  month: string;
  started_at?: string | null;
  ends_at?: string | null;
  would_play: number | null;
}

const DIARY_ERROR_TEXT: Record<string, string> = {
  log_date_future: 'A data do registro não pode estar no futuro.',
  favorites_limit: 'Escolha até cinco jogos diferentes para o destaque.',
  game_not_found: 'Este jogo não está mais no catálogo.',
  list_limit_reached: 'Você chegou ao limite de 100 listas.',
  list_item_limit_reached: 'Uma lista aceita até 500 jogos.',
  list_item_duplicate: 'Este jogo já está na lista.',
  rate_limited: 'Muitas alterações em pouco tempo. Aguarde um minuto e tente de novo.',
  forbidden: 'Você não tem permissão para fazer isso.',
};

export function diaryErrorMessage(error: unknown, fallback = 'Não foi possível concluir. Tente de novo.'): string {
  const row = error as { code?: string; message?: string; details?: string } | null;
  if (row?.code === '23505' && /game_list_items/.test(`${row.message} ${row.details}`)) return DIARY_ERROR_TEXT.list_item_duplicate;
  const stable = stableError(row as Parameters<typeof stableError>[0]);
  if (stable?.key && DIARY_ERROR_TEXT[stable.key]) return DIARY_ERROR_TEXT[stable.key];
  return stable?.text || fallback;
}

function fail(error: unknown): never {
  throw new Error(diaryErrorMessage(error));
}

async function done(request: PromiseLike<{ error: unknown }>) {
  const { error } = await request;
  if (error) fail(error);
}

type GameRow = { game: DiaryGame | null };

export async function fetchDiaryPage(supabase: SupabaseClient, userId: string, offset = 0, limit = DIARY_PAGE_SIZE): Promise<DiaryPage> {
  const { data, error } = await supabase
    .from('game_logs')
    .select(`*, game:games(${DIARY_GAME_COLUMNS})`)
    .eq('user_id', userId)
    .order('played_on', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit);
  if (error) fail(error);
  const rows = ((data || []) as unknown as DiaryEntry[]).filter(row => row.game);
  return { entries: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function fetchShelves(supabase: SupabaseClient, userId: string): Promise<ShelfEntry[]> {
  const [statuses, ratings] = await Promise.all([
    supabase.from('game_statuses').select(`status,updated_at,game:games(${DIARY_GAME_COLUMNS})`).eq('user_id', userId).order('updated_at', { ascending: false }).limit(2000),
    supabase.from('game_logs').select('game_id,rating,liked,played_on,created_at').eq('user_id', userId).order('played_on', { ascending: false }).order('created_at', { ascending: false }).limit(2000),
  ]);
  if (statuses.error) fail(statuses.error);
  if (ratings.error) fail(ratings.error);
  const marks = new Map<string, { rating: number | null; liked: boolean }>();
  for (const row of (ratings.data || []) as Array<{ game_id: string; rating: number | null; liked: boolean }>) {
    const mark = marks.get(row.game_id);
    if (!mark) marks.set(row.game_id, { rating: row.rating, liked: row.liked });
    else {
      mark.rating ??= row.rating;
      mark.liked ||= row.liked;
    }
  }
  return ((statuses.data || []) as unknown as Array<GameRow & { status: GameStatus; updated_at: string }>)
    .filter(row => row.game)
    .map(row => ({
      game: row.game!,
      status: row.status,
      updated_at: row.updated_at,
      rating: marks.get(row.game!.id)?.rating ?? null,
      liked: marks.get(row.game!.id)?.liked ?? false,
    }));
}

export async function fetchFavorites(supabase: SupabaseClient, userId: string): Promise<FavoriteEntry[]> {
  const { data, error } = await supabase.from('favorite_games').select(`position,created_at,game:games(${DIARY_GAME_COLUMNS})`).eq('user_id', userId).limit(500);
  if (error) fail(error);
  return sortFavorites(((data || []) as unknown as Array<GameRow & Omit<FavoriteEntry, 'game'>>).filter(row => row.game) as FavoriteEntry[]);
}

export async function fetchLists(supabase: SupabaseClient, ownerId: string): Promise<ListSummary[]> {
  const { data, error } = await supabase
    .from('game_lists')
    .select(`*, items:game_list_items(position,game:games(${DIARY_GAME_COLUMNS}))`)
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false });
  if (error) fail(error);
  return ((data || []) as unknown as Array<GameList & { items: Array<GameRow & { position: number }> }>).map(({ items, ...list }) => {
    const ordered = (items || []).filter(item => item.game).sort((a, b) => a.position - b.position);
    return { ...list, item_count: ordered.length, covers: ordered.slice(0, 5).map(item => item.game!) };
  });
}

export async function fetchProfileStats(supabase: SupabaseClient, userId: string): Promise<ProfileStats> {
  const { data, error } = await supabase.rpc('profile_stats', { target_user: userId });
  if (error) fail(error);
  return data as ProfileStats;
}

export async function fetchGameDiary(supabase: SupabaseClient, userId: string, gameId: string): Promise<GameDiary> {
  const [status, logs] = await Promise.all([
    supabase.from('game_statuses').select('status').eq('user_id', userId).eq('game_id', gameId).maybeSingle(),
    supabase.from('game_logs').select('*').eq('user_id', userId).eq('game_id', gameId).order('played_on', { ascending: false }).order('created_at', { ascending: false }).limit(100),
  ]);
  if (status.error) fail(status.error);
  if (logs.error) fail(logs.error);
  return { status: (status.data?.status as GameStatus | undefined) ?? null, logs: (logs.data || []) as GameLog[] };
}

export async function fetchGameNotesCount(supabase: SupabaseClient, userId: string, gameId: string): Promise<number> {
  const { count, error } = await supabase.from('game_notes').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('game_id', gameId);
  if (error) fail(error);
  return count || 0;
}

export async function fetchIsFavorite(supabase: SupabaseClient, userId: string, gameId: string): Promise<boolean> {
  const { data, error } = await supabase.from('favorite_games').select('game_id').eq('user_id', userId).eq('game_id', gameId).maybeSingle();
  if (error) fail(error);
  return Boolean(data);
}

export async function fetchGameClubRelations(supabase: SupabaseClient, gameId: string): Promise<GameClubRelation[]> {
  const { data, error } = await supabase.rpc('game_club_relations', { target_game: gameId });
  if (error) fail(error);
  return (data || []) as GameClubRelation[];
}

export async function fetchListMemberships(supabase: SupabaseClient, userId: string, gameId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('game_list_items')
    .select('list_id,list:game_lists!inner(owner_id)')
    .eq('game_id', gameId)
    .eq('list.owner_id', userId);
  if (error) fail(error);
  return ((data || []) as Array<{ list_id: string }>).map(row => row.list_id);
}

export async function fetchFriendActivity(supabase: SupabaseClient, before: string | null = null): Promise<FriendActivityPage> {
  const { data, error } = await supabase.rpc('friend_activity', { before, page_size: 20 });
  if (error) fail(error);
  const page = (data || {}) as Partial<FriendActivityPage>;
  return { items: page.items || [], following_count: page.following_count || 0, next_before: page.next_before || null };
}

export async function fetchDiaryVisibility(supabase: SupabaseClient, userId: string): Promise<DiaryVisibility> {
  const { data, error } = await supabase.from('account_preferences').select('diary_visibility').eq('user_id', userId).maybeSingle();
  if (error) fail(error);
  return (data?.diary_visibility as DiaryVisibility | undefined) || 'followers';
}

export async function fetchNotifications(supabase: SupabaseClient, limit = 60): Promise<UserNotification[]> {
  const { data, error } = await supabase
    .from('user_notifications')
    .select('id,user_id,club_id,kind,actor_id,payload,href,read_at,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return (data || []) as UserNotification[];
}

export async function markNotificationsRead(supabase: SupabaseClient, ids?: string[]) {
  await done(supabase.rpc('mark_notifications_read', ids ? { ids } : undefined));
}

function logFields(log: LogInput): LogInput {
  const { played_on, status_after, rating, rating_details, liked, review, spoiler, platform, replay, visibility } = log;
  return { played_on, status_after, rating, rating_details: rating_details ?? null, liked, review, spoiler, platform, replay, visibility };
}

export function insertLog(supabase: SupabaseClient, log: Omit<GameLog, 'updated_at'> & LogInput) {
  const { id, user_id, game_id, created_at } = log;
  return done(supabase.from('game_logs').insert({ id, user_id, game_id, created_at, ...logFields(log) }));
}

export function updateLog(supabase: SupabaseClient, logId: string, input: LogInput) {
  return done(supabase.from('game_logs').update(logFields(input)).eq('id', logId));
}

export function deleteLog(supabase: SupabaseClient, logId: string) {
  return done(supabase.from('game_logs').delete().eq('id', logId));
}

export function saveStatus(supabase: SupabaseClient, userId: string, gameId: string, status: GameStatus | null) {
  return done(
    status
      ? supabase.from('game_statuses').upsert({ user_id: userId, game_id: gameId, status }, { onConflict: 'user_id,game_id' })
      : supabase.from('game_statuses').delete().eq('user_id', userId).eq('game_id', gameId),
  );
}

export function saveFavorite(supabase: SupabaseClient, userId: string, gameId: string, favorite: boolean) {
  return done(
    favorite
      ? supabase.from('favorite_games').upsert({ user_id: userId, game_id: gameId }, { onConflict: 'user_id,game_id' })
      : supabase.from('favorite_games').delete().eq('user_id', userId).eq('game_id', gameId),
  );
}

export function insertListItem(supabase: SupabaseClient, listId: string, gameId: string) {
  return done(supabase.from('game_list_items').insert({ list_id: listId, game_id: gameId }));
}

export function deleteListItem(supabase: SupabaseClient, listId: string, gameId: string) {
  return done(supabase.from('game_list_items').delete().eq('list_id', listId).eq('game_id', gameId));
}

export async function createList(supabase: SupabaseClient, title: string, visibility: DiaryVisibility): Promise<GameList> {
  const { data, error } = await supabase.from('game_lists').insert({ title, description: null, ranked: false, visibility }).select('*').single();
  if (error) fail(error);
  return data as GameList;
}

export interface ProfileShowcase {
  gameIds: string[] | null;
  tone: string | null;
  framing: Record<string, BackdropFraming> | null;
  intensity: number | null;
}

export const EMPTY_SHOWCASE: ProfileShowcase = { gameIds: null, tone: null, framing: null, intensity: null };

export async function fetchProfileShowcase(supabase: SupabaseClient, userId: string): Promise<ProfileShowcase> {
  const read = (columns: string) => supabase.from('profiles').select(columns).eq('id', userId).maybeSingle();
  let { data, error } = await read('backdrop_game_ids,backdrop_tone,backdrop_framing,backdrop_intensity');
  if (error) ({ data, error } = await read('backdrop_game_ids,backdrop_tone,backdrop_intensity'));
  if (error) ({ data, error } = await read('backdrop_game_ids,backdrop_tone'));
  if (error) return EMPTY_SHOWCASE;
  const row = (data || {}) as {
    backdrop_game_ids?: string[] | null;
    backdrop_tone?: string | null;
    backdrop_framing?: Record<string, BackdropFraming> | null;
    backdrop_intensity?: number | null;
  };
  return {
    gameIds: row.backdrop_game_ids?.length ? row.backdrop_game_ids : null,
    tone: row.backdrop_tone ?? null,
    framing: row.backdrop_framing && typeof row.backdrop_framing === 'object' ? row.backdrop_framing : null,
    intensity: typeof row.backdrop_intensity === 'number' ? row.backdrop_intensity : null,
  };
}

export function saveProfileShowcase(supabase: SupabaseClient, userId: string, showcase: ProfileShowcase) {
  return done(
    supabase
      .from('profiles')
      .update({
        backdrop_game_ids: showcase.gameIds?.length ? showcase.gameIds.slice(0, FAVORITE_SLOTS) : null,
        backdrop_tone: showcase.tone,
        backdrop_framing: showcase.framing,
        backdrop_intensity: showcase.intensity,
      })
      .eq('id', userId),
  );
}

export function saveFollow(supabase: SupabaseClient, userId: string, follow: boolean) {
  return done(supabase.rpc(follow ? 'follow_user' : 'unfollow_user', { target_user: userId }));
}

export interface ListDetail {
  list: GameList;
  owner: { id: string; name: string; avatar_url: string | null } | null;
  items: Array<{ game: DiaryGame; position: number; note: string | null }>;
}

export async function fetchListDetail(supabase: SupabaseClient, listId: string): Promise<ListDetail | null> {
  const { data, error } = await supabase
    .from('game_lists')
    .select(`*, items:game_list_items(position,note,game:games(${DIARY_GAME_COLUMNS}))`)
    .eq('id', listId)
    .maybeSingle();
  if (error?.code === '22P02') return null;
  if (error) fail(error);
  if (!data) return null;
  const { items, ...list } = data as unknown as GameList & { items: Array<GameRow & { position: number; note: string | null }> };
  const owner = await supabase.from('profiles').select('id,name,avatar_url').eq('id', list.owner_id).maybeSingle();
  return {
    list,
    owner: owner.data ? { ...owner.data, name: owner.data.name || 'Membro' } : null,
    items: (items || [])
      .filter(item => item.game)
      .sort((a, b) => a.position - b.position)
      .map(item => ({ game: item.game!, position: item.position, note: item.note })),
  };
}
