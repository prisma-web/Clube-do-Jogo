import {
  currentRating,
  cyclePeriodOf,
  latestRegistro,
  sortFavorites,
  type NoteCyclePeriod,
  type DiaryVisibility,
  type FollowPersonState,
  type GameList,
  type GameLog,
  type GameStatus,
  type LocalNote,
  type PersonCard,
  type ProfileAudience,
  type ProfileStats,
} from '@clube-do-jogo/domain';
import { fetchAccountPreferences } from './account-preferences';
import { isAbsentFunction } from './errors';
import type { TablesInsert } from './supabase';
import type { DatabasePort } from './port';

export const DIARY_GAME_COLUMNS = "id,title,image_url,release_year,platforms,custom_club_id" as const;
const LIBRARY_GAME_COLUMNS = `${DIARY_GAME_COLUMNS},genres,platform_ids`;

export interface DiaryGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
  description?: string | null;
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
  latestRating: number | null;
}

export interface FavoriteEntry {
  game: DiaryGame;
  position: number | null;
  hidden?: boolean;
  created_at: string;
}

export interface ListSummary extends GameList {
  item_count: number;
  covers: DiaryGame[];
}

export interface ListEntry {
  game: DiaryGame;
  position: number;
  note: string | null;
  added_at?: string;
}

export interface ListDetail {
  list: GameList;
  owner: PersonCard | null;
  items: ListEntry[];
}

export type FollowDirection = "followers" | "following";

export interface FollowPerson extends PersonCard, FollowPersonState {
  bio: string | null;
  is_self: boolean;
}

export interface FollowPeople {
  people: FollowPerson[];
  total: number;
  hidden: number;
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

function fail(error: unknown): never {
  throw error;
}

type GameRow = { game: DiaryGame | null };

export async function fetchDiaryPage(
  supabase: DatabasePort,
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

export function shelfRatings(registros: Parameters<typeof currentRating>[0]): Pick<ShelfEntry, "rating" | "latestRating"> {
  return { rating: currentRating(registros), latestRating: latestRegistro(registros)?.rating ?? null };
}

export async function fetchShelves(supabase: DatabasePort, userId: string): Promise<ShelfEntry[]> {
  const [statuses, ratings] = await Promise.all([
    supabase
      .from("game_statuses")
      .select(`status,updated_at,game:games(${LIBRARY_GAME_COLUMNS})`)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(2000),
    supabase
      .from("game_logs")
      .select("id,game_id,status_after,rating,played_on,created_at")
      .eq("user_id", userId)
      .order("played_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);
  if (statuses.error) fail(statuses.error);
  if (ratings.error) fail(ratings.error);
  type Rated = Pick<GameLog, "id" | "game_id" | "status_after" | "rating" | "played_on" | "created_at">;
  const registros = new Map<string, Rated[]>();
  for (const row of (ratings.data || []) as Rated[]) registros.set(row.game_id, [...(registros.get(row.game_id) ?? []), row]);
  return ((statuses.data || []) as unknown as Array<GameRow & { status: GameStatus; updated_at: string }>)
    .filter((row) => row.game)
    .map(({ game, status, updated_at }) => ({ game: game!, status, updated_at, ...shelfRatings(registros.get(game!.id) ?? []) }));
}

export async function fetchFavorites(supabase: DatabasePort, userId: string, audience?: ProfileAudience | null): Promise<FavoriteEntry[]> {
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

export const LIST_SUMMARY_COLUMNS = `*, items:game_list_items(position,game:games(${DIARY_GAME_COLUMNS}))` as const;
export type ListSummaryRow = GameList & { items: Array<GameRow & { position: number }> };

export function listSummary({ items, ...list }: ListSummaryRow): ListSummary {
  const ordered = (items || []).filter((item) => item.game).sort((a, b) => a.position - b.position);
  return { ...list, item_count: ordered.length, covers: ordered.slice(0, 5).map((item) => item.game!) };
}

export async function fetchLists(supabase: DatabasePort, ownerId: string, audience?: ProfileAudience | null): Promise<ListSummary[]> {
  const { data, error } = await supabase.rpc("list_summaries", { target_owner: ownerId, ...(audience ? { as_follower: audience.follower } : {}) });
  if (isAbsentFunction(error)) return fetchListsWithItems(supabase, ownerId, audience);
  if (error) fail(error);
  return (data ?? []) as unknown as ListSummary[];
}

async function fetchListsWithItems(supabase: DatabasePort, ownerId: string, audience?: ProfileAudience | null): Promise<ListSummary[]> {
  const { data, error } = await (audience
    ? supabase.rpc("profile_preview_lists", { as_follower: audience.follower }).select(LIST_SUMMARY_COLUMNS)
    : supabase.from("game_lists").select(LIST_SUMMARY_COLUMNS).eq("owner_id", ownerId)
  ).order("updated_at", { ascending: false });
  if (error) fail(error);
  return ((data || []) as unknown as ListSummaryRow[]).map(listSummary);
}

type ListItemRow = GameRow & { position: number; note: string | null; added_at?: string };
type ListRow = GameList & { items: ListItemRow[] | null };

const listEntries = (items: ListItemRow[] | null): ListEntry[] =>
  (items || [])
    .filter((item) => item.game)
    .sort((a, b) => a.position - b.position)
    .map((item) => ({ game: item.game!, position: item.position, note: item.note, ...(item.added_at ? { added_at: item.added_at } : {}) }));

export async function fetchListDetail(supabase: DatabasePort, listId: string): Promise<ListDetail | null> {
  const { data, error } = await supabase
    .from("game_lists")
    .select(`*, items:game_list_items(position,note,added_at,game:games(${DIARY_GAME_COLUMNS}))`)
    .eq("id", listId)
    .maybeSingle();
  if (error?.code === "22P02") return null;
  if (error) fail(error);
  if (!data) return null;
  const { items, ...list } = data as unknown as ListRow;
  const owner = await fetchPersonCard(supabase, list.owner_id).catch(() => null);
  return { list, owner, items: listEntries(items) };
}

const NOBODY = "00000000-0000-0000-0000-000000000000";

export async function fetchPublicListDetail(supabase: DatabasePort, listId: string): Promise<ListDetail | null> {
  const { data, error } = await supabase
    .from("game_lists")
    .select(`*, items:game_list_items(position,note,added_at,game:games(${DIARY_GAME_COLUMNS},description))`)
    .eq("id", listId)
    .eq("visibility", "public")
    .retry(false)
    .maybeSingle();
  if (error) fail(error);
  const row = data as unknown as ListRow | null;
  const owner = await fetchPublicProfile(supabase, row?.owner_id ?? NOBODY);
  if (!row || !owner?.can_view || owner.profile_locked) return null;
  const { items, ...list } = row;
  const shown = listEntries(items).filter(({ game }) => !game.custom_club_id);
  if (items?.length && !shown.length) return null;
  return { list, owner: personCard(owner), items: shown.map((entry, index) => ({ ...entry, position: index + 1 })) };
}

export const GAME_DESCRIPTIONS_BATCH = 100;

export async function fetchGameDescriptions(supabase: DatabasePort, gameIds: readonly string[]): Promise<Record<string, string>> {
  const ids = [...new Set(gameIds)];
  const batches = Array.from({ length: Math.ceil(ids.length / GAME_DESCRIPTIONS_BATCH) }, (_, index) => ids.slice(index * GAME_DESCRIPTIONS_BATCH, (index + 1) * GAME_DESCRIPTIONS_BATCH));
  const pages = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await supabase.from("games").select("id,description").in("id", batch).limit(batch.length);
      if (error) fail(error);
      return data;
    }),
  );
  return Object.fromEntries(pages.flat().flatMap((row) => (row.description ? [[row.id, row.description]] : [])));
}

export async function fetchProfileStats(supabase: DatabasePort, userId: string, audience?: ProfileAudience | null): Promise<ProfileStats> {
  const { data, error } = audience
    ? await supabase.rpc("profile_preview_stats", { as_follower: audience.follower })
    : await supabase.rpc("profile_stats", { target_user: userId });
  if (error) fail(error);
  return data as ProfileStats;
}

export async function fetchFollowPeople(supabase: DatabasePort, userId: string, direction: FollowDirection): Promise<FollowPeople | null> {
  const { data, error } = await supabase.rpc("profile_follows", { target_user: userId, direction, max_results: 500 });
  if (error) fail(error);
  if (!data) return null;
  const page = data as Partial<FollowPeople>;
  return { people: page.people || [], total: page.total || 0, hidden: page.hidden || 0 };
}

export type NoteTime = Pick<LocalNote, "id" | "createdAt">;

export async function fetchGameNoteTimes(supabase: DatabasePort, userId: string, gameId: string): Promise<NoteTime[]> {
  const { data, error } = await supabase.from("game_notes").select("id,created_at").eq("user_id", userId).eq("game_id", gameId);
  if (error) fail(error);
  return data.map((note) => ({ id: note.id, createdAt: note.created_at }));
}

export async function fetchIsFavorite(supabase: DatabasePort, userId: string, gameId: string): Promise<boolean> {
  const { data, error } = await supabase.from("favorite_games").select("game_id").eq("user_id", userId).eq("game_id", gameId).maybeSingle();
  if (error) fail(error);
  return Boolean(data);
}

export async function fetchGameClubRelations(supabase: DatabasePort, gameId: string): Promise<GameClubRelation[]> {
  const { data, error } = await supabase.rpc("game_club_relations", { target_game: gameId });
  if (error) fail(error);
  return (data || []) as unknown as GameClubRelation[];
}

export async function fetchCyclePeriods(
  clubs: readonly { id: string; name: string }[],
  clientFor: (clubId: string) => DatabasePort | null,
  gameId: string,
): Promise<NoteCyclePeriod[]> {
  const answers = await Promise.allSettled(
    clubs.map(async (club) => {
      const client = clientFor(club.id);
      if (!client) throw new Error("club client unavailable");
      const { data, error } = await client
        .from("club_cycles")
        .select("month,status,started_at,ends_at,closed_at")
        .eq("game_id", gameId);
      if (error) throw error;
      return (data || []).map((cycle) => cyclePeriodOf(club, cycle));
    }),
  );
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
}

export async function fetchListMemberships(supabase: DatabasePort, userId: string, gameId: string): Promise<ListMembership[]> {
  const { data, error } = await supabase
    .from("game_list_items")
    .select("list_id,position,note,list:game_lists!inner(owner_id)")
    .eq("game_id", gameId)
    .eq("list.owner_id", userId);
  if (error) fail(error);
  return ((data || []) as unknown as ListMembership[]).map(({ list_id, position, note }) => ({ list_id, position, note }));
}

export async function fetchDiaryVisibility(supabase: DatabasePort, userId: string): Promise<DiaryVisibility> {
  return (await fetchAccountPreferences(supabase, userId)).diary_visibility;
}

export interface PublicProfile {
  id: string;
  slug?: string | null;
  name: string | null;
  avatar_url: string | null;
  avatar_crop: PersonCard["avatar_crop"];
  bio: string | null;
  created_at: string | null;
  backdrop_game_ids: string[] | null;
  backdrop_tone: string | null;
  backdrop_framing: Record<string, unknown> | null;
  backdrop_intensity: number | null;
  profile_theme?: string | null;
  profile_themes?: boolean;
  can_view?: boolean;
  profile_locked?: boolean;
  follow_requested?: boolean;
}

export async function fetchPublicProfile(supabase: DatabasePort, userId: string): Promise<PublicProfile | null> {
  const { data, error } = await supabase.rpc("public_profile", { target_user: userId });
  if (error?.code === "22P02") return null;
  if (error) fail(error);
  return (data as PublicProfile | null) ?? null;
}

const personCard = ({ id, name, avatar_url, avatar_crop, slug }: PublicProfile): PersonCard => ({
  id, name: name || "Membro", avatar_url, avatar_crop: avatar_crop ?? null, ...(slug ? { slug } : {}),
});

export async function fetchPersonCard(supabase: DatabasePort, userId: string): Promise<PersonCard | null> {
  const profile = await fetchPublicProfile(supabase, userId);
  return profile && personCard(profile);
}

async function done(request: PromiseLike<{ error: unknown }>) {
  const { error } = await request;
  if (error) fail(error);
}

export async function createList(supabase: DatabasePort, input: ListInput): Promise<GameList> {
  const { data, error } = await supabase.from("game_lists").insert(input).select("*").single();
  if (error) fail(error);
  return data as GameList;
}

export function updateList(supabase: DatabasePort, listId: string, input: ListInput) {
  return done(supabase.from("game_lists").update(input).eq("id", listId));
}

export function deleteList(supabase: DatabasePort, listId: string) {
  return done(supabase.from("game_lists").delete().eq("id", listId));
}

export function isListPositionTaken(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message, details } = error as { code?: unknown; message?: unknown; details?: unknown };
  return code === "23505" && /game_list_items_position_key/.test(`${message ?? ""} ${details ?? ""}`);
}

export async function insertListItem(supabase: DatabasePort, listId: string, gameId: string, extra: { position?: number; note?: string | null } = {}): Promise<boolean> {
  const { error } = await supabase.from("game_list_items").insert({ list_id: listId, game_id: gameId, ...extra } as TablesInsert<"game_list_items">);
  if (error && extra.position && isListPositionTaken(error)) {
    await insertListItem(supabase, listId, gameId, extra.note ? { note: extra.note } : {});
    return false;
  }
  if (error) fail(error);
  return true;
}

export function deleteListItem(supabase: DatabasePort, listId: string, gameId: string) {
  return done(supabase.from("game_list_items").delete().eq("list_id", listId).eq("game_id", gameId));
}

export function saveListItemNote(supabase: DatabasePort, listId: string, gameId: string, note: string | null) {
  return done(supabase.from("game_list_items").update({ note }).eq("list_id", listId).eq("game_id", gameId));
}

export function reorderList(supabase: DatabasePort, listId: string, gameIds: string[]) {
  return done(supabase.rpc("reorder_game_list", { target_list: listId, game_ids: gameIds }));
}

export interface GameMarksSnapshot {
  status: Array<[string, GameStatus]>;
  favorites: string[];
}

export const GAME_MARKS_LIMIT = 5000;

export async function fetchGameMarks(supabase: DatabasePort, userId: string): Promise<GameMarksSnapshot> {
  const [statuses, favorites] = await Promise.all([
    supabase.from("game_statuses").select("game_id,status").eq("user_id", userId).limit(GAME_MARKS_LIMIT),
    supabase.from("favorite_games").select("game_id").eq("user_id", userId).limit(GAME_MARKS_LIMIT),
  ]);
  if (statuses.error) fail(statuses.error);
  if (favorites.error) fail(favorites.error);
  return {
    status: ((statuses.data || []) as Array<{ game_id: string; status: GameStatus }>).map((row) => [row.game_id, row.status]),
    favorites: ((favorites.data || []) as Array<{ game_id: string }>).map((row) => row.game_id),
  };
}

export function marksWithStatus(marks: GameMarksSnapshot, gameId: string, status: GameStatus | null): GameMarksSnapshot {
  const rest = marks.status.filter(([id]) => id !== gameId);
  return { ...marks, status: status ? [...rest, [gameId, status]] : rest };
}

export function marksWithFavorite(marks: GameMarksSnapshot, gameId: string, favorite: boolean): GameMarksSnapshot {
  const rest = marks.favorites.filter((id) => id !== gameId);
  return { ...marks, favorites: favorite ? [...rest, gameId] : rest };
}
