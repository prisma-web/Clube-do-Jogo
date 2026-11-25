import { rpcArgsWithNulls, type TablesInsert } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import {
  GAME_STATUSES,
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

/**
 * Personal diary data (docs/phase2-backend-contract.md › 5. Diário): reads, writes and the pure
 * helpers the diary screens share. Everything here is account-scoped: use the account client
 * (`createClient()` without a club), never a club-scoped one.
 */

// ---------------------------------------------------------------- shapes

/** The game columns a diary row, poster or picker needs. */
export const DIARY_GAME_COLUMNS = "id,title,image_url,release_year,platforms,custom_club_id";

export interface DiaryGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
  platforms?: string[] | null;
  /** A club custom game (docs/custom-games.md): its club. */
  custom_club_id?: string | null;
}

/** A log with its game: one line of the diary. */
export interface DiaryEntry extends GameLog {
  game: DiaryGame;
}

export interface DiaryPage {
  entries: DiaryEntry[];
  hasMore: boolean;
}

/** A game on a status shelf, with the person's latest rating and like for the poster line. */
export interface ShelfEntry {
  game: DiaryGame;
  status: GameStatus;
  updated_at: string;
  rating: number | null;
  liked: boolean;
}

export interface FavoriteEntry {
  game: DiaryGame;
  /** 1–4 for a profile highlight, null for a plain favorite. */
  position: number | null;
  created_at: string;
}

export interface ListSummary extends GameList {
  item_count: number;
  /** The first five games, in list order. */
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

/** What the signed-in person has for one game: its status and their logs (newest first). */
export interface GameDiary {
  status: GameStatus | null;
  logs: GameLog[];
}

export interface FollowGraph {
  /** Ids the signed-in person follows. */
  following: string[];
  /** Ids that follow the signed-in person. */
  followers: string[];
}

/**
 * Who is imagined looking at your profile in "Ver como os outros veem": anyone (signed out, or not
 * following you) or a follower. Profiles are the same for everyone and independent of clubs
 * (supabase/migrations/20261130060000_public_profiles.sql), so clubs are not an audience.
 */
export interface ProfileAudience {
  /** Follows you: also sees what you share with followers. */
  follower: boolean;
}

/** What that visitor reaches: the profile (always) and the library (never: it is club-only). */
export interface PreviewAccess {
  profile: boolean;
  library: boolean;
}

export type FollowDirection = "followers" | "following";

/** A person of someone's followers or following, as `profile_follows` names them. */
export interface FollowPerson extends PersonCard {
  bio: string | null;
  is_self: boolean;
  /** The reader follows this person. */
  i_follow: boolean;
}

/** `profile_follows`: the people the reader may see, plus how many exist and how many are not named. */
export interface FollowPeople {
  people: FollowPerson[];
  total: number;
  hidden: number;
}

/** A game the person is playing now. */
export interface PlayingEntry {
  game: DiaryGame;
  /** When it got this status (or the day of the log that says so). */
  since: string;
}

/** The fields of the "Registrar" form. */
export interface LogInput {
  played_on: string;
  status_after: GameStatus | null;
  rating: number | null;
  /** Optional half stars per criterion (only the rated ones; null when none). */
  rating_details: RatingDetails | null;
  liked: boolean;
  review: string | null;
  spoiler: boolean;
  platform: string | null;
  replay: boolean;
  visibility: DiaryVisibility;
}

/** One relation of a game with a club of the signed-in person (`game_club_relations`). */
export interface GameClubRelation {
  /** current: the active cycle's game · voting: in the open vote · past: a closed cycle's game. */
  kind: "current" | "voting" | "past";
  club_id: string;
  club_name: string;
  club_slug: string;
  /** The cycle's month (YYYY-MM); for "voting", the month of the cycle whose vote is open. */
  month: string;
  /** The cycle's dates, which name it ("Jogo de novembro", "Jogo da semana"…). */
  started_at?: string | null;
  ends_at?: string | null;
  /** "Jogaria" votes, for "voting". */
  would_play: number | null;
}

/** The lists of the signed-in person that already have a game, with its place (for undo). */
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

/** Cache keys (useStaleQuery raw keys). One place, so every screen reads and patches the same entry. */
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
  /** The visitor preview of your own profile: one cache entry per audience, apart from your own data. */
  preview: (audience: ProfileAudience, rawKey: string) => `preview:${audienceCode(audience)}:${rawKey}`,
  game: (gameId: string) => `diary:game:${gameId}`,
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

// ---------------------------------------------------------------- errors

/** Stable backend keys (P0001 `message`) in Portuguese. Unknown keys fall back to the backend's `hint`. */
export const DIARY_ERROR_TEXT: Record<string, string> = {
  log_date_future: "A data do registro não pode estar no futuro.",
  favorites_limit: "Escolha até cinco jogos diferentes para o destaque.",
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

/** The stable key of a diary error (`null` for network failures and unexpected errors). */
export function diaryErrorKey(error: unknown): string | null {
  const row = error as { code?: string; message?: string; details?: string } | null;
  if (row?.code === "23505" && /game_list_items/.test(`${row.message} ${row.details}`)) return "list_item_duplicate";
  return stableError(row)?.key ?? null;
}

/** A short Portuguese message for any error raised by a diary read or write. */
export function diaryErrorMessage(error: unknown, fallback = "Não foi possível concluir. Tente de novo."): string {
  const key = diaryErrorKey(error);
  if (key && DIARY_ERROR_TEXT[key]) return DIARY_ERROR_TEXT[key];
  const stable = stableError(error as Parameters<typeof stableError>[0]);
  return stable?.text || userErrorMessage(error, fallback);
}

// ---------------------------------------------------------------- pure helpers

/** Today in the device's time zone, as YYYY-MM-DD (what `<input type="date">` and `played_on` use). */
export function todayISO(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** A `played_on` date as a local Date (a bare `new Date("2026-11-12")` is UTC and shifts the day). */
export function parseDay(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const fullDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });
const shortDayFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });

/** "12 de novembro de 2026" */
export function formatDay(value: string): string {
  return fullDayFormat.format(parseDay(value));
}

/** "12 de nov." */
export function formatShortDay(value: string): string {
  return shortDayFormat.format(parseDay(value));
}

/** `{ day: "12", weekday: "qui" }` for the diary's day column. */
export function dayParts(value: string): { day: string; weekday: string } {
  const date = parseDay(value);
  return { day: String(date.getDate()), weekday: weekdayFormat.format(date).replace(".", "") };
}

/** When something was posted, for a feed: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", "12 de nov.". */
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
  /** YYYY-MM */
  key: string;
  /** "novembro de 2026" */
  label: string;
  entries: DiaryEntry[];
}

/** Entries (already newest first) grouped by the month they were played in. */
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

/** Diary order: day played, then when it was written, both newest first. */
export function compareEntries(a: Pick<GameLog, "played_on" | "created_at">, b: Pick<GameLog, "played_on" | "created_at">): number {
  return b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at);
}

/** Adds or replaces an entry, keeping diary order. */
export function upsertEntry<T extends GameLog>(entries: readonly T[], entry: T): T[] {
  return [...entries.filter((item) => item.id !== entry.id), entry].sort(compareEntries);
}

/**
 * Whether a log with `status_after` would set the game's status: the database applies it unless a
 * later session of the same game already carries a status (trigger `apply_log_status`).
 */
export function logSetsStatus(log: Pick<GameLog, "id" | "played_on" | "created_at" | "status_after">, others: readonly GameLog[]): boolean {
  if (!log.status_after) return false;
  return !others.some((other) => other.id !== log.id && other.status_after && compareEntries(other, log) < 0);
}

/** Shelves in the product's order, each with its games (newest change first). */
export function shelvesByStatus(entries: readonly ShelfEntry[]): Record<GameStatus, ShelfEntry[]> {
  const shelves = Object.fromEntries(GAME_STATUSES.map((status) => [status, [] as ShelfEntry[]])) as Record<GameStatus, ShelfEntry[]>;
  for (const entry of entries) shelves[entry.status]?.push(entry);
  return shelves;
}

/** The four profile highlights in order, then the other favorites (newest first). */
export function sortFavorites(entries: readonly FavoriteEntry[]): FavoriteEntry[] {
  return [...entries].sort((a, b) => {
    if (a.position && b.position) return a.position - b.position;
    if (a.position) return -1;
    if (b.position) return 1;
    return b.created_at.localeCompare(a.created_at);
  });
}

/** A short, stable name of an audience for URLs and cache keys. */
export function audienceCode(audience: ProfileAudience): string {
  return audience.follower ? "seguidor" : "publico";
}

/**
 * "Jogando agora": the games whose status is Jogando, newest first, when the reader may see the
 * statuses (the library); otherwise the games whose latest log the reader may see says Jogando.
 */
export function playingNow(statuses: readonly PlayingEntry[] | null, entries: readonly DiaryEntry[]): PlayingEntry[] {
  if (statuses) return [...statuses];
  const latest = new Map<string, DiaryEntry>();
  for (const entry of entries) if (entry.status_after && !latest.has(entry.game.id)) latest.set(entry.game.id, entry);
  return [...latest.values()]
    .filter((entry) => entry.status_after === "playing")
    .map((entry) => ({ game: entry.game, since: entry.played_on }));
}

/** The public address of a list (shareable when the list is public). */
export function listPath(listId: string): string {
  return `/listas/${listId}`;
}

/** "5 jogos" / "1 jogo" */
export function countGames(count: number): string {
  return `${count} ${count === 1 ? "jogo" : "jogos"}`;
}

// ---------------------------------------------------------------- reads

function fail(error: unknown): never {
  throw error;
}

type GameRow = { game: DiaryGame | null };

/** One page of a person's diary. Other people's rows are already filtered by RLS (visibility). */
export async function fetchDiaryPage(
  supabase: DataSupabaseClient,
  userId: string,
  { offset = 0, limit = DIARY_PAGE_SIZE }: { offset?: number; limit?: number } = {},
  /** Your own diary as this visitor would read it (the server filters by the same rule as RLS). */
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

/** Every status of a person, with the latest rating and like of each game. */
export async function fetchShelves(supabase: DataSupabaseClient, userId: string): Promise<ShelfEntry[]> {
  const [statuses, ratings] = await Promise.all([
    supabase
      .from("game_statuses")
      .select(`status,updated_at,game:games(${DIARY_GAME_COLUMNS})`)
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

/**
 * A person's favorites the reader may see: all of them with access to the library, otherwise the
 * profile's showcase (highlights and backdrop favorites), which follows the profile. With `audience`,
 * your own as that visitor gets them (`profile_preview_favorites`).
 */
export async function fetchFavorites(supabase: DataSupabaseClient, userId: string, audience?: ProfileAudience | null): Promise<FavoriteEntry[]> {
  const columns = `position,created_at,game:games(${DIARY_GAME_COLUMNS})`;
  const { data, error } = await (audience
    ? supabase.rpc("profile_preview_favorites", { as_follower: audience.follower }).select(columns)
    : supabase.from("favorite_games").select(columns).eq("user_id", userId)
  ).limit(500);
  if (error) fail(error);
  return sortFavorites(((data || []) as unknown as Array<GameRow & Omit<FavoriteEntry, "game">>).filter((row) => row.game) as FavoriteEntry[]);
}

/** A person's lists the reader may see, most recently changed first. */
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

/** A list with its games in order, or null when it does not exist or the reader may not see it. */
export async function fetchListDetail(supabase: DataSupabaseClient, listId: string): Promise<ListDetail | null> {
  const { data, error } = await supabase
    .from("game_lists")
    .select(`*, items:game_list_items(position,note,game:games(${DIARY_GAME_COLUMNS}))`)
    .eq("id", listId)
    .maybeSingle();
  // A malformed id is "not found" too (22P02: invalid uuid).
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

/** What a visitor of this audience reaches of your profile (`profile_preview_access`). */
export async function fetchPreviewAccess(supabase: DataSupabaseClient, audience: ProfileAudience): Promise<PreviewAccess> {
  const { data, error } = await supabase.rpc("profile_preview_access", { as_follower: audience.follower });
  if (error) fail(error);
  const access = (data || {}) as Partial<PreviewAccess>;
  return { profile: Boolean(access.profile), library: Boolean(access.library) };
}

/** Whether the reader may see the person's library (so an empty shelf can say "private" instead of "empty"). */
export async function fetchCanReadLibrary(supabase: DataSupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_read_library", { target_user: userId });
  if (error) fail(error);
  return Boolean(data);
}

/** The games the person is playing now (status Jogando), newest first; empty when the library is not readable. */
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

/** Someone's followers or following, or null when the reader may not see the profile. */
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

/** How many personal notes (game_notes) the person has for a game. */
export async function fetchGameNotesCount(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<number> {
  const { count, error } = await supabase
    .from("game_notes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("game_id", gameId);
  if (error) fail(error);
  return count || 0;
}

/** Whether the game is one of the person's favorites. */
export async function fetchIsFavorite(supabase: DataSupabaseClient, userId: string, gameId: string): Promise<boolean> {
  const { data, error } = await supabase.from("favorite_games").select("game_id").eq("user_id", userId).eq("game_id", gameId).maybeSingle();
  if (error) fail(error);
  return Boolean(data);
}

/** The game's cycles and open votes in every club of the signed-in person. */
export async function fetchGameClubRelations(supabase: DataSupabaseClient, gameId: string): Promise<GameClubRelation[]> {
  const { data, error } = await supabase.rpc("game_club_relations", { target_game: gameId });
  if (error) fail(error);
  return (data || []) as unknown as GameClubRelation[];
}

/** The person's lists that have the game (RLS also returns other people's visible lists: filtered by owner). */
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

/** The visibility the forms preselect (`account_preferences.diary_visibility`, "followers" by default). */
export async function fetchDiaryVisibility(supabase: DataSupabaseClient, userId: string): Promise<DiaryVisibility> {
  const { data, error } = await supabase.from("account_preferences").select("diary_visibility").eq("user_id", userId).maybeSingle();
  if (error) fail(error);
  return (data?.diary_visibility as DiaryVisibility | undefined) || "followers";
}

/** A profile as anyone sees it (signed in or not): the card and the backdrop's settings. */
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

/** A profile by id (`public_profile`: public to everyone, read by id only), or null when it does not exist. */
export async function fetchPublicProfile(supabase: DataSupabaseClient, userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc("public_profile", { target_user: userId });
  // A malformed id is "not found" too (22P02: invalid uuid).
  if (error?.code === "22P02") return null;
  if (error) fail(error);
  return (data as PublicProfile | null) ?? null;
}

/** A profile card by id (name and avatar), or null when there is no such profile. */
export async function fetchPersonCard(supabase: DataSupabaseClient, userId: string): Promise<PersonCard | null> {
  const profile = await fetchPublicProfile(supabase, userId);
  return profile
    ? { id: profile.id, name: profile.name || "Membro", avatar_url: profile.avatar_url, avatar_crop: profile.avatar_crop ?? null }
    : null;
}

// ---------------------------------------------------------------- writes
// Each write resolves or throws the backend error (read it with `diaryErrorMessage`).

/** Exactly the columns a person may write on a log (a row read with its game carries more). */
function logFields(log: Omit<LogInput, "rating_details"> & { rating_details?: RatingDetails | null }): LogInput {
  const { played_on, status_after, rating, rating_details, liked, review, spoiler, platform, replay, visibility } = log;
  return { played_on, status_after, rating, rating_details: rating_details ?? null, liked, review, spoiler, platform, replay, visibility };
}

async function done(request: PromiseLike<{ error: unknown }>) {
  const { error } = await request;
  if (error) fail(error);
}

/** Inserts a log. `id` and `created_at` come from the client so the optimistic row is the stored one. */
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

/** Sets a game's status, or clears it with `null`. */
export function saveStatus(supabase: DataSupabaseClient, userId: string, gameId: string, status: GameStatus | null) {
  return done(
    status
      ? supabase.from("game_statuses").upsert({ user_id: userId, game_id: gameId, status }, { onConflict: "user_id,game_id" })
      : supabase.from("game_statuses").delete().eq("user_id", userId).eq("game_id", gameId),
  );
}

/** The profile's highlights, in order (up to four; `[]` clears them). */
export function saveFavoriteHighlights(supabase: DataSupabaseClient, gameIds: string[]) {
  return done(supabase.rpc("set_favorite_games", { game_ids: gameIds }));
}

export function saveFavorite(supabase: DataSupabaseClient, userId: string, gameId: string, favorite: boolean) {
  return done(
    favorite
      ? supabase.from("favorite_games").upsert({ user_id: userId, game_id: gameId }, { onConflict: "user_id,game_id" })
      : supabase.from("favorite_games").delete().eq("user_id", userId).eq("game_id", gameId),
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

/** Adds a game at the end of a list, or at `position` (used to undo a removal). */
export function insertListItem(supabase: DataSupabaseClient, listId: string, gameId: string, extra: { position?: number; note?: string | null } = {}) {
  return done(supabase.from("game_list_items").insert({ list_id: listId, game_id: gameId, ...extra } as TablesInsert<"game_list_items">));
}

export function deleteListItem(supabase: DataSupabaseClient, listId: string, gameId: string) {
  return done(supabase.from("game_list_items").delete().eq("list_id", listId).eq("game_id", gameId));
}

export function saveListItemNote(supabase: DataSupabaseClient, listId: string, gameId: string, note: string | null) {
  return done(supabase.from("game_list_items").update({ note }).eq("list_id", listId).eq("game_id", gameId));
}

/** Every game of the list, in the new order. */
export function reorderList(supabase: DataSupabaseClient, listId: string, gameIds: string[]) {
  return done(supabase.rpc("reorder_game_list", { target_list: listId, game_ids: gameIds }));
}

export function saveFollow(supabase: DataSupabaseClient, userId: string, follow: boolean) {
  return done(supabase.rpc(follow ? "follow_user" : "unfollow_user", { target_user: userId }));
}
