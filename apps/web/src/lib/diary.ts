import { rpcArgsWithNulls, type TablesInsert } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  GAME_STATUSES,
  sortFavorites,
  stableError,
  type DiaryVisibility,
  type FollowSuggestion,
  type FriendActivityPage,
  type GameList,
  type GameLog,
  type GameStatus,
  type PersonCard,
  type ProfileStats,
  type RatingDetails,
} from "@clube-do-jogo/domain";
import { userErrorMessage } from "./user-errors";

export const DIARY_GAME_COLUMNS = "id,title,image_url,release_year,platforms,custom_club_id";
const LIBRARY_GAME_COLUMNS = `${DIARY_GAME_COLUMNS},genres,platform_ids`;

export interface DiaryGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
  platforms?: string[] | null;
  custom_club_id?: string | null;
  genres?: string[] | null;
  platform_ids?: number[] | null;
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
  hidden?: boolean;
  created_at: string;
}

export interface NotedGame {
  game: DiaryGame;
  count: number;
  latest: string;
}

export interface ListSummary extends GameList {
  item_count: number;
  covers: DiaryGame[];
}

export interface ListEntry {
  game: DiaryGame;
  position: number;
  note: string | null;
}

export interface ListDetail {
  list: GameList;
  owner: PersonCard | null;
  items: ListEntry[];
}

export interface GameDiary {
  status: GameStatus | null;
  logs: GameLog[];
}

export interface FollowGraph {
  following: string[];
  followers: string[];
}

export interface ProfileAudience {
  follower: boolean;
}

export interface PreviewAccess {
  profile: boolean;
  library: boolean;
}

export type FollowDirection = "followers" | "following";

export interface FollowPerson extends PersonCard {
  bio: string | null;
  is_self: boolean;
  i_follow: boolean;
}

export interface FollowPeople {
  people: FollowPerson[];
  total: number;
  hidden: number;
}

export interface PlayingEntry {
  game: DiaryGame;
  since: string;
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
  kind: "current" | "voting" | "past";
  club_id: string;
  club_name: string;
  club_slug: string;
  month: string;
  started_at?: string | null;
  ends_at?: string | null;
  would_play: number | null;
}

export interface ListMembership {
  list_id: string;
  position: number;
  note: string | null;
}

export interface ListInput {
  title: string;
  description: string | null;
  ranked: boolean;
  visibility: DiaryVisibility;
}

export const DIARY_PAGE_SIZE = 50;
export const FRIEND_PAGE_SIZE = 20;

export const diaryKeys = {
  logs: (userId: string) => `diary:logs:${userId}`,
  shelves: (userId: string) => `diary:shelves:${userId}`,
  favorites: (userId: string) => `diary:favorites:${userId}`,
  lists: (userId: string) => `diary:lists:${userId}`,
  list: (listId: string) => `diary:list:${listId}`,
  stats: (userId: string) => `diary:stats:${userId}`,
  playing: (userId: string) => `diary:playing:${userId}`,
  library: (userId: string) => `diary:library-access:${userId}`,
  people: (userId: string, direction: FollowDirection) => `diary:people:${direction}:${userId}`,
  preview: (audience: ProfileAudience, rawKey: string) => `preview:${audienceCode(audience)}:${rawKey}`,
  game: (gameId: string) => `diary:game:${gameId}`,
  notedGames: (userId: string) => `diary:noted-games:${userId}`,
  gameNotes: (gameId: string) => `diary:game-notes:${gameId}`,
  gameClubs: (gameId: string) => `diary:game-clubs:${gameId}`,
  gameLists: (gameId: string) => `diary:game-lists:${gameId}`,
  favorite: (gameId: string) => `diary:favorite:${gameId}`,
  follows: "diary:follows",
  friends: "diary:friends",
  suggestions: "diary:suggestions",
  visibility: "diary:visibility",
  platforms: "diary:platforms",
} as const;

export const DIARY_ERROR_TEXT: Record<string, string> = {
  log_date_future: "A data do registro não pode estar no futuro.",
  game_not_found: "Este jogo não está mais no catálogo.",
  list_limit_reached: "Você chegou ao limite de 100 listas.",
  list_item_limit_reached: "Uma lista aceita até 500 jogos.",
  list_reorder_mismatch: "A lista mudou em outro lugar. Confira a ordem e tente de novo.",
  list_item_duplicate: "Este jogo já está na lista.",
  follow_invalid: "Não é possível seguir a própria conta.",
  follow_not_allowed: "Este perfil não está disponível para seguir.",
  follow_limit_reached: "Você chegou ao limite de 1.000 pessoas seguidas.",
  rate_limited: "Muitas alterações em pouco tempo. Aguarde um minuto e tente de novo.",
  forbidden: "Você não tem permissão para fazer isso.",
};

export function diaryErrorKey(error: unknown): string | null {
  const row = error as { code?: string; message?: string; details?: string } | null;
  if (row?.code === "23505" && /game_list_items/.test(`${row.message} ${row.details}`)) return "list_item_duplicate";
  return stableError(row)?.key ?? null;
}

export function diaryErrorMessage(error: unknown, fallback = "Não foi possível concluir. Tente de novo."): string {
  const key = diaryErrorKey(error);
  if (key && DIARY_ERROR_TEXT[key]) return DIARY_ERROR_TEXT[key];
  const stable = stableError(error as Parameters<typeof stableError>[0]);
  return stable?.text || userErrorMessage(error, fallback);
}

export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function parseDay(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const fullDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });
const shortDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });

export function formatDay(value: string): string {
  return fullDayFormat.format(parseDay(value));
}

export function formatShortDay(value: string): string {
  return shortDayFormat.format(parseDay(value));
}

export function dayParts(value: string): { day: string; weekday: string } {
  const date = parseDay(value);
  return { day: String(date.getDate()), weekday: weekdayFormat.format(date).replace(".", "") };
}

export function formatAgo(value: string, now = new Date()): string {
  const date = new Date(value);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0) return `há ${Math.floor(minutes / 60)} h`;
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  return shortDayFormat.format(date);
}

export interface DiaryMonth {
  key: string;
  label: string;
  entries: DiaryEntry[];
}

export function groupByMonth(entries: readonly DiaryEntry[]): DiaryMonth[] {
  const months: DiaryMonth[] = [];
  for (const entry of entries) {
    const key = entry.played_on.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else months.push({ key, label: monthFormat.format(parseDay(`${key}-01`)), entries: [entry] });
  }
  return months;
}

export function compareEntries(a: Pick<GameLog, "played_on" | "created_at">, b: Pick<GameLog, "played_on" | "created_at">): number {
  return b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at);
}

export function upsertEntry<T extends GameLog>(entries: readonly T[], entry: T): T[] {
  return [...entries.filter((item) => item.id !== entry.id), entry].sort(compareEntries);
}

export function logSetsStatus(log: Pick<GameLog, "id" | "played_on" | "created_at" | "status_after">, others: readonly GameLog[]): boolean {
  if (!log.status_after) return false;
  return !others.some((other) => other.id !== log.id && other.status_after && compareEntries(other, log) < 0);
}

export function shelvesByStatus(entries: readonly ShelfEntry[]): Record<GameStatus, ShelfEntry[]> {
  const shelves = Object.fromEntries(GAME_STATUSES.map((status) => [status, [] as ShelfEntry[]])) as Record<GameStatus, ShelfEntry[]>;
  for (const entry of entries) shelves[entry.status]?.push(entry);
  return shelves;
}

export function audienceCode(audience: ProfileAudience): string {
  return audience.follower ? "seguidor" : "publico";
}

export function playingNow(statuses: readonly PlayingEntry[] | null, entries: readonly DiaryEntry[]): PlayingEntry[] {
  if (statuses) return [...statuses];
  const latest = new Map<string, DiaryEntry>();
  for (const entry of entries) if (entry.status_after && !latest.has(entry.game.id)) latest.set(entry.game.id, entry);
  return [...latest.values()]
    .filter((entry) => entry.status_after === "playing")
    .map((entry) => ({ game: entry.game, since: entry.played_on }));
}

export function listPath(listId: string): string {
  return `/listas/${listId}`;
}

export function countGames(count: number): string {
  return `${count} ${count === 1 ? "jogo" : "jogos"}`;
}

function fail(error: unknown): never {
  throw error;
}

type GameRow = { game: DiaryGame | null };

export async function fetchDiaryPage(
  supabase: DataSupabaseClient,
  userId: string,
  { offset = 0, limit = DIARY_PAGE_SIZE }: { offset?: number; limit?: number } = {},
  audience?: ProfileAudience | null,
): Promise<DiaryPage> {
  const columns = `*, game:games(${DIARY_GAME_COLUMNS})`;
  const { data, error } = await (audience
    ? supabase.rpc("profile_preview_logs", { as_follower: audience.follower }).select(columns)
    : supabase.from("game_logs").select(columns).eq("user_id", userId)
  )
    .order("played_on", { ascending: false })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit);
  if (error) fail(error);
  const rows = ((data || []) as unknown as DiaryEntry[]).filter((row) => row.game);
  return { entries: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function fetchShelves(supabase: DataSupabaseClient, userId: string): Promise<ShelfEntry[]> {
  const [statuses, ratings] = await Promise.all([
    supabase
      .from("game_statuses")
      .select(`status,updated_at,game:games(${LIBRARY_GAME_COLUMNS})`)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(2000),
    supabase
      .from("game_logs")
      .select("game_id,rating,liked,played_on,created_at")
      .eq("user_id", userId)
      .order("played_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(2000),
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
    .filter((row) => row.game)
    .map((row) => ({
      game: row.game!,
      status: row.status,
      updated_at: row.updated_at,
      rating: marks.get(row.game!.id)?.rating ?? null,
      liked: marks.get(row.game!.id)?.liked ?? false,
    }));
}

export async function fetchFavorites(supabase: DataSupabaseClient, userId: string, audience?: ProfileAudience | null): Promise<FavoriteEntry[]> {
  const columns = `*, game:games(${LIBRARY_GAME_COLUMNS})`;
  const { data, error } = await (audience
    ? supabase.rpc("profile_preview_favorites", { as_follower: audience.follower }).select(columns)
    : supabase.from("favorite_games").select(columns).eq("user_id", userId)
  )
    .order("position", { nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) fail(error);
  return sortFavorites(((data || []) as unknown as Array<GameRow & Omit<FavoriteEntry, "game">>).filter((row) => row.game) as FavoriteEntry[]);
}

export async function fetchLists(supabase: DataSupabaseClient, ownerId: string, audience?: ProfileAudience | null): Promise<ListSummary[]> {
  const columns = `*, items:game_list_items(position,game:games(${DIARY_GAME_COLUMNS}))`;
  const { data, error } = await (audience
    ? supabase.rpc("profile_preview_lists", { as_follower: audience.follower }).select(columns)
    : supabase.from("game_lists").select(columns).eq("owner_id", ownerId)
  ).order("updated_at", { ascending: false });
  if (error) fail(error);
  return ((data || []) as unknown as Array<GameList & { items: Array<GameRow & { position: number }> }>).map(({ items, ...list }) => {
    const ordered = (items || []).filter((item) => item.game).sort((a, b) => a.position - b.position);
    return { ...list, item_count: ordered.length, covers: ordered.slice(0, 5).map((item) => item.game!) };
  });
}

export async function fetchListDetail(supabase: DataSupabaseClient, listId: string): Promise<ListDetail | null> {
  const { data, error } = await supabase
    .from("game_lists")
    .select(`*, items:game_list_items(position,note,game:games(${DIARY_GAME_COLUMNS}))`)
    .eq("id", listId)
    .maybeSingle();
  if (error?.code === "22P02") return null;
  if (error) fail(error);
  if (!data) return null;
  const { items, ...list } = data as unknown as GameList & { items: Array<GameRow & { position: number; note: string | null }> };
  const owner = await fetchPersonCard(supabase, list.owner_id).catch(() => null);
  return {
    list,
    owner,
    items: (items || [])
      .filter((item) => item.game)
      .sort((a, b) => a.position - b.position)
      .map((item) => ({ game: item.game!, position: item.position, note: item.note })),
  };
}

export async function fetchProfileStats(supabase: DataSupabaseClient, userId: string, audience?: ProfileAudience | null): Promise<ProfileStats> {
  const { data, error } = audience
    ? await supabase.rpc("profile_preview_stats", { as_follower: audience.follower })
    : await supabase.rpc("profile_stats", { target_user: userId });
  if (error) fail(error);
  return data as ProfileStats;
}

export async function fetchPreviewAccess(supabase: DataSupabaseClient, audience: ProfileAudience): Promise<PreviewAccess> {
  const { data, error } = await supabase.rpc("profile_preview_access", { as_follower: audience.follower });
  if (error) fail(error);
  const access = (data || {}) as Partial<PreviewAccess>;
  return { profile: Boolean(access.profile), library: Boolean(access.library) };
}

export async function fetchCanReadLibrary(supabase: DataSupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_read_library", { target_user: userId });
  if (error) fail(error);
  return Boolean(data);
}

export async function fetchPlayingStatuses(supabase: DataSupabaseClient, userId: string): Promise<PlayingEntry[]> {
  const { data, error } = await supabase
    .from("game_statuses")
    .select(`updated_at,game:games(${DIARY_GAME_COLUMNS})`)
    .eq("user_id", userId)
    .eq("status", "playing")
    .order("updated_at", { ascending: false })
    .limit(12);
  if (error) fail(error);
  return ((data || []) as unknown as Array<GameRow & { updated_at: string }>)
    .filter((row) => row.game)
    .map((row) => ({ game: row.game!, since: row.updated_at }));
}

export async function fetchFollowPeople(supabase: DataSupabaseClient, userId: string, direction: FollowDirection): Promise<FollowPeople | null> {
  const { data, error } = await supabase.rpc("profile_follows", { target_user: userId, direction, max_results: 500 });
  if (error) fail(error);
  if (!data) return null;
  const page = data as Partial<FollowPeople>;
  return { people: page.people || [], total: page.total || 0, hidden: page.hidden || 0 };
}

export async function fetchGameDiary(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<GameDiary> {
  const [status, logs] = await Promise.all([
    supabase.from("game_statuses").select("status").eq("user_id", userId).eq("game_id", gameId).maybeSingle(),
    supabase
      .from("game_logs")
      .select("*")
      .eq("user_id", userId)
      .eq("game_id", gameId)
      .order("played_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (status.error) fail(status.error);
  if (logs.error) fail(logs.error);
  return { status: (status.data?.status as GameStatus | undefined) ?? null, logs: (logs.data || []) as GameLog[] };
}

export async function fetchGameNotesCount(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<number> {
  const { count, error } = await supabase
    .from("game_notes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("game_id", gameId);
  if (error) fail(error);
  return count || 0;
}

const NOTES_PAGE_SIZE = 1000;

export async function fetchNotedGames(supabase: DataSupabaseClient, userId: string): Promise<NotedGame[]> {
  const games = new Map<string, NotedGame>();
  for (let start = 0; ; start += NOTES_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("game_notes")
      .select(`created_at,game:games(${DIARY_GAME_COLUMNS})`)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(start, start + NOTES_PAGE_SIZE - 1);
    if (error) fail(error);
    const rows = (data || []) as unknown as Array<GameRow & { created_at: string }>;
    for (const { game, created_at } of rows) {
      if (!game) continue;
      const known = games.get(game.id);
      if (known) known.count += 1;
      else games.set(game.id, { game, count: 1, latest: created_at });
    }
    if (rows.length < NOTES_PAGE_SIZE) return [...games.values()];
  }
}

export async function fetchIsFavorite(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<boolean> {
  const { data, error } = await supabase.from("favorite_games").select("game_id").eq("user_id", userId).eq("game_id", gameId).maybeSingle();
  if (error) fail(error);
  return Boolean(data);
}

export async function fetchGameClubRelations(supabase: DataSupabaseClient, gameId: string): Promise<GameClubRelation[]> {
  const { data, error } = await supabase.rpc("game_club_relations", { target_game: gameId });
  if (error) fail(error);
  return (data || []) as unknown as GameClubRelation[];
}

export async function fetchListMemberships(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<ListMembership[]> {
  const { data, error } = await supabase
    .from("game_list_items")
    .select("list_id,position,note,list:game_lists!inner(owner_id)")
    .eq("game_id", gameId)
    .eq("list.owner_id", userId);
  if (error) fail(error);
  return ((data || []) as unknown as ListMembership[]).map(({ list_id, position, note }) => ({ list_id, position, note }));
}

export async function fetchFollowGraph(supabase: DataSupabaseClient, userId: string): Promise<FollowGraph> {
  const { data, error } = await supabase.from("user_follows").select("follower_id,followee_id").limit(4000);
  if (error) fail(error);
  const rows = (data || []) as Array<{ follower_id: string; followee_id: string }>;
  return {
    following: rows.filter((row) => row.follower_id === userId).map((row) => row.followee_id),
    followers: rows.filter((row) => row.followee_id === userId).map((row) => row.follower_id),
  };
}

export async function fetchFriendActivity(supabase: DataSupabaseClient, before: string | null = null): Promise<FriendActivityPage> {
  const { data, error } = await supabase.rpc("friend_activity", rpcArgsWithNulls<"friend_activity">({ before, page_size: FRIEND_PAGE_SIZE }));
  if (error) fail(error);
  const page = (data || {}) as unknown as Partial<FriendActivityPage>;
  return { items: page.items || [], following_count: page.following_count || 0, next_before: page.next_before || null };
}

export async function fetchFollowSuggestions(supabase: DataSupabaseClient): Promise<FollowSuggestion[]> {
  const { data, error } = await supabase.rpc("follow_suggestions", { max_results: 12 });
  if (error) fail(error);
  return (data || []) as unknown as FollowSuggestion[];
}

export async function fetchDiaryVisibility(supabase: DataSupabaseClient, userId: string): Promise<DiaryVisibility> {
  const { data, error } = await supabase.from("account_preferences").select("diary_visibility").eq("user_id", userId).maybeSingle();
  if (error) fail(error);
  return (data?.diary_visibility as DiaryVisibility | undefined) || "followers";
}

export interface PublicProfile {
  id: string;
  name: string | null;
  avatar_url: string | null;
  avatar_crop: PersonCard["avatar_crop"];
  bio: string | null;
  created_at: string | null;
  backdrop_game_ids: string[] | null;
  backdrop_tone: string | null;
  backdrop_framing: Record<string, unknown> | null;
  backdrop_intensity: number | null;
}

export async function fetchPublicProfile(supabase: DataSupabaseClient, userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc("public_profile", { target_user: userId });
  if (error?.code === "22P02") return null;
  if (error) fail(error);
  return (data as PublicProfile | null) ?? null;
}

export async function fetchPersonCard(supabase: DataSupabaseClient, userId: string): Promise<PersonCard | null> {
  const profile = await fetchPublicProfile(supabase, userId);
  return profile
    ? { id: profile.id, name: profile.name || "Membro", avatar_url: profile.avatar_url, avatar_crop: profile.avatar_crop ?? null }
    : null;
}

function logFields(log: Omit<LogInput, "rating_details"> & { rating_details?: RatingDetails | null }): LogInput {
  const { played_on, status_after, rating, rating_details, liked, review, spoiler, platform, replay, visibility } = log;
  return { played_on, status_after, rating, rating_details: rating_details ?? null, liked, review, spoiler, platform, replay, visibility };
}

async function done(request: PromiseLike<{ error: unknown }>) {
  const { error } = await request;
  if (error) fail(error);
}

export function insertLog(supabase: DataSupabaseClient, log: Omit<GameLog, "updated_at">) {
  const { id, user_id, game_id, created_at } = log;
  return done(supabase.from("game_logs").insert({ id, user_id, game_id, created_at, ...logFields(log) }));
}

export function updateLog(supabase: DataSupabaseClient, logId: string, input: LogInput) {
  return done(supabase.from("game_logs").update(logFields(input)).eq("id", logId));
}

export function deleteLog(supabase: DataSupabaseClient, logId: string) {
  return done(supabase.from("game_logs").delete().eq("id", logId));
}

export function saveStatus(supabase: DataSupabaseClient, userId: string, gameId: string, status: GameStatus | null) {
  return done(
    status
      ? supabase.from("game_statuses").upsert({ user_id: userId, game_id: gameId, status }, { onConflict: "user_id,game_id" })
      : supabase.from("game_statuses").delete().eq("user_id", userId).eq("game_id", gameId),
  );
}

export async function createList(supabase: DataSupabaseClient, input: ListInput): Promise<GameList> {
  const { data, error } = await supabase.from("game_lists").insert(input).select("*").single();
  if (error) fail(error);
  return data as GameList;
}

export function updateList(supabase: DataSupabaseClient, listId: string, input: ListInput) {
  return done(supabase.from("game_lists").update(input).eq("id", listId));
}

export function deleteList(supabase: DataSupabaseClient, listId: string) {
  return done(supabase.from("game_lists").delete().eq("id", listId));
}

export function insertListItem(supabase: DataSupabaseClient, listId: string, gameId: string, extra: { position?: number; note?: string | null } = {}) {
  return done(supabase.from("game_list_items").insert({ list_id: listId, game_id: gameId, ...extra } as TablesInsert<"game_list_items">));
}

export function deleteListItem(supabase: DataSupabaseClient, listId: string, gameId: string) {
  return done(supabase.from("game_list_items").delete().eq("list_id", listId).eq("game_id", gameId));
}

export function saveListItemNote(supabase: DataSupabaseClient, listId: string, gameId: string, note: string | null) {
  return done(supabase.from("game_list_items").update({ note }).eq("list_id", listId).eq("game_id", gameId));
}

export function reorderList(supabase: DataSupabaseClient, listId: string, gameIds: string[]) {
  return done(supabase.rpc("reorder_game_list", { target_list: listId, game_ids: gameIds }));
}

export function saveFollow(supabase: DataSupabaseClient, userId: string, follow: boolean) {
  return done(supabase.rpc(follow ? "follow_user" : "unfollow_user", { target_user: userId }));
}
