import type { GameLog, ProfileStats } from '@clube-do-jogo/domain';
import {
  DIARY_GAME_COLUMNS,
  DIARY_PAGE_SIZE,
  fetchFavorites,
  fetchFollowPeople,
  listSummary,
  fetchPublicProfile,
  type DiaryEntry,
  type DiaryPage,
  type FavoriteEntry,
  type FollowDirection,
  type FollowPeople,
  LIST_SUMMARY_COLUMNS,
  type ListSummary,
  type ListSummaryRow,
  type PublicProfile,
} from './diary';
import type { DatabasePort } from './port';
import { readShowcase, type ProfileShowcase } from './profile-showcase';

export interface PublicProfileFront {
  card: PublicProfile;
  showcase: ProfileShowcase;
  favorites: FavoriteEntry[];
}

export interface PublicProfilePage extends PublicProfileFront {
  stats: ProfileStats;
  diary: DiaryPage;
  lists: ListSummary[];
}

const STATS_BATCH = 1000;
const STATS_BATCHES = 10;

async function openProfile(db: DatabasePort, profileId: string): Promise<PublicProfile | null> {
  const card = await fetchPublicProfile(db, profileId);
  return card?.can_view && !card.profile_locked ? card : null;
}

const publicLogs = <Columns extends string>(db: DatabasePort, profileId: string, columns: Columns) =>
  db.from('game_logs').select(columns).eq('user_id', profileId).eq('visibility', 'public').is('game.custom_club_id', null);

async function readPublicDiary(db: DatabasePort, profileId: string, offset: number): Promise<DiaryPage> {
  const { data, error } = await publicLogs(db, profileId, `*, game:games!inner(${DIARY_GAME_COLUMNS})`)
    .order('played_on', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + DIARY_PAGE_SIZE);
  if (error) throw error;
  const rows = data as unknown as DiaryEntry[];
  return { entries: rows.slice(0, DIARY_PAGE_SIZE), hasMore: rows.length > DIARY_PAGE_SIZE };
}

export type StatsLog = Pick<GameLog, 'game_id' | 'played_on' | 'status_after' | 'rating' | 'liked'>;

async function readStatsLogs(db: DatabasePort, profileId: string): Promise<StatsLog[]> {
  const logs: StatsLog[] = [];
  for (let batch = 0; batch < STATS_BATCHES; batch += 1) {
    const { data, error } = await publicLogs(db, profileId, 'game_id,played_on,status_after,rating,liked,game:games!inner(custom_club_id)')
      .order('id')
      .range(batch * STATS_BATCH, (batch + 1) * STATS_BATCH - 1);
    if (error) throw error;
    logs.push(...(data as unknown as StatsLog[]));
    if (data.length < STATS_BATCH) break;
  }
  return logs;
}

async function countPublicReviews(db: DatabasePort, profileId: string): Promise<number> {
  const { count, error } = await db
    .from('game_logs')
    .select('id,game:games!inner(id)', { count: 'exact', head: true })
    .eq('user_id', profileId)
    .eq('visibility', 'public')
    .is('game.custom_club_id', null)
    .not('review', 'is', null);
  if (error) throw error;
  return count ?? 0;
}

const gamesOf = (logs: readonly StatsLog[]) => new Set(logs.map((log) => log.game_id)).size;

export function publicProfileStats(
  profileId: string,
  logs: readonly StatsLog[],
  { followers, following, reviews, lists }: { followers: number; following: number; reviews: number; lists: number },
  now = new Date(),
): Extract<ProfileStats, { visible: true }> {
  const ratings = logs.flatMap(({ rating }) => (rating === null ? [] : [rating]));
  return {
    user_id: profileId,
    visible: true,
    is_self: false,
    is_following: false,
    follows_me: false,
    followers,
    following,
    logs: logs.length,
    games_logged: gamesOf(logs),
    games_this_year: gamesOf(logs.filter((log) => log.played_on >= `${now.getUTCFullYear()}-01-01`)),
    reviews,
    likes: logs.filter((log) => log.liked).length,
    average_rating: ratings.length ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 100) / 100 : null,
    rating_distribution: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [String(index + 1), ratings.filter((rating) => rating === index + 1).length])),
    finished: gamesOf(logs.filter((log) => log.status_after === 'finished' || log.status_after === 'completed')),
    lists,
  };
}

async function readPublicFavorites(db: DatabasePort, profileId: string): Promise<FavoriteEntry[]> {
  return (await fetchFavorites(db, profileId)).filter((entry) => !entry.hidden && !entry.game.custom_club_id);
}

async function readPublicLists(db: DatabasePort, profileId: string): Promise<ListSummary[]> {
  const { data, error } = await db
    .from('game_lists')
    .select(LIST_SUMMARY_COLUMNS)
    .eq('owner_id', profileId)
    .eq('visibility', 'public')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data as unknown as ListSummaryRow[]).flatMap((row) => {
    const items = row.items.filter(({ game }) => !game?.custom_club_id);
    return row.items.length && !items.length ? [] : [listSummary({ ...row, items })];
  });
}

async function readFront(db: DatabasePort, card: PublicProfile): Promise<PublicProfileFront> {
  const [showcase, favorites] = await Promise.all([readShowcase(db, card, { catalogOnly: true }), readPublicFavorites(db, card.id)]);
  const shown = new Set([...showcase.games, ...favorites.map(({ game }) => game)].map((game) => game.id));
  const framing = showcase.framing && Object.fromEntries(Object.entries(showcase.framing).filter(([gameId]) => shown.has(gameId)));
  const gameIds = showcase.gameIds?.filter((gameId) => shown.has(gameId)) ?? null;
  return {
    card: { ...card, backdrop_game_ids: gameIds, backdrop_framing: framing },
    showcase: { ...showcase, gameIds: gameIds?.length ? gameIds : null, framing },
    favorites,
  };
}

export async function fetchPublicProfileFront(db: DatabasePort, profileId: string): Promise<PublicProfileFront | null> {
  const card = await openProfile(db, profileId);
  return card && readFront(db, card);
}

export async function fetchPublicProfilePage(db: DatabasePort, profileId: string): Promise<PublicProfilePage | null> {
  const card = await openProfile(db, profileId);
  if (!card) return null;
  const [front, diary, lists, logs, reviews, follows] = await Promise.all([
    readFront(db, card),
    readPublicDiary(db, profileId, 0),
    readPublicLists(db, profileId),
    readStatsLogs(db, profileId),
    countPublicReviews(db, profileId),
    db.rpc('follow_counts', { target_user: profileId }),
  ]);
  if (follows.error) throw follows.error;
  const { followers = 0, following = 0 } = (follows.data ?? {}) as { followers?: number; following?: number };
  return { ...front, diary, lists, stats: publicProfileStats(profileId, logs, { followers, following, reviews, lists: lists.length }) };
}

export async function fetchPublicDiaryPage(db: DatabasePort, profileId: string, offset: number): Promise<DiaryPage | null> {
  return (await openProfile(db, profileId)) && readPublicDiary(db, profileId, offset);
}

export async function fetchPublicFollowPeople(db: DatabasePort, profileId: string, direction: FollowDirection): Promise<FollowPeople | null> {
  if (!(await openProfile(db, profileId))) return null;
  const page = await fetchFollowPeople(db, profileId, direction);
  if (!page) return null;
  const people = page.people.filter((person) => !person.profile_locked);
  return { ...page, people, hidden: page.hidden + page.people.length - people.length };
}
