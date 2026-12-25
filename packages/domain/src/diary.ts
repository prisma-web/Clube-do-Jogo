import type { RatingCriterion, RatingDetails } from './types';

export type GameStatus = 'want' | 'playing' | 'paused' | 'finished' | 'completed' | 'abandoned';
export type DatePrecision = 'day' | 'month' | 'year';
export type DiaryVisibility = 'public' | 'followers' | 'private';

export const GAME_STATUSES: readonly GameStatus[] = ['want', 'playing', 'paused', 'finished', 'completed', 'abandoned'];

export const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  want: 'Quero jogar',
  playing: 'Jogando',
  paused: 'Pausado',
  finished: 'Finalizado',
  completed: '100%',
  abandoned: 'Abandonado',
};

export const DIARY_VISIBILITY_LABELS: Record<DiaryVisibility, string> = {
  public: 'Todos',
  followers: 'Seguidores',
  private: 'Só eu',
};

export const DIARY_VISIBILITY_HINTS: Record<DiaryVisibility, string> = {
  public: 'Quem pode ver seu perfil vê.',
  followers: 'Só quem segue você pode ver.',
  private: 'Só você vê.',
};

export function isGameStatus(value: unknown): value is GameStatus {
  return typeof value === 'string' && (GAME_STATUSES as readonly string[]).includes(value);
}

export function isDiaryVisibility(value: unknown): value is DiaryVisibility {
  return value === 'public' || value === 'followers' || value === 'private';
}

export function isFinishedStatus(status: GameStatus | null | undefined): boolean {
  return status === 'finished' || status === 'completed';
}

export function statusFromProgress(progress: 'not_started' | 'started' | 'finished'): GameStatus | null {
  if (progress === 'started') return 'playing';
  if (progress === 'finished') return 'finished';
  return null;
}

export const LOG_RATING_MIN = 1;
export const LOG_RATING_MAX = 10;

export function isLogRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= LOG_RATING_MIN && value <= LOG_RATING_MAX;
}

export function ratingToStars(rating: number | null | undefined): number | null {
  return isLogRating(rating) ? rating / 2 : null;
}

export function starsToRating(stars: number | null | undefined): number | null {
  if (stars === null || stars === undefined || !Number.isFinite(stars) || stars <= 0) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(stars * 2)));
}

export function starParts(rating: number | null | undefined): { full: number; half: boolean; empty: number } {
  const value = isLogRating(rating) ? rating : 0;
  const full = Math.floor(value / 2);
  const half = value % 2 === 1;
  return { full, half, empty: 5 - full - (half ? 1 : 0) };
}

export function formatStars(rating: number | null | undefined): string {
  const { full, half } = starParts(rating);
  return '★'.repeat(full) + (half ? '½' : '');
}

export function formatStarsNumber(rating: number | null | undefined): string {
  const stars = ratingToStars(rating);
  return stars === null ? '' : stars.toLocaleString('pt-BR', { minimumFractionDigits: stars % 1 ? 1 : 0, maximumFractionDigits: 1 });
}

export function logRatingFromTenPoint(rating: number | null | undefined): number | null {
  if (rating === null || rating === undefined || !Number.isFinite(rating) || rating <= 0) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(rating)));
}

export function ratingDistribution(source: Record<string, number> | ReadonlyArray<number | null | undefined> | null | undefined): number[] {
  const buckets = Array.from({ length: 10 }, () => 0);
  if (!source) return buckets;
  if (Array.isArray(source)) {
    for (const rating of source as ReadonlyArray<number | null | undefined>) if (isLogRating(rating)) buckets[rating - 1] += 1;
    return buckets;
  }
  for (const [key, count] of Object.entries(source as Record<string, number>)) {
    const rating = Number(key);
    if (isLogRating(rating) && Number.isFinite(count)) buckets[rating - 1] = Math.max(0, Math.trunc(count));
  }
  return buckets;
}

export const LOG_CRITERIA: ReadonlyArray<{ key: RatingCriterion; label: string }> = [
  { key: 'graphics', label: 'Gráficos' },
  { key: 'gameplay', label: 'Gameplay' },
  { key: 'story', label: 'História' },
  { key: 'music', label: 'Música' },
  { key: 'fun', label: 'Diversão' },
];

export function cleanLogCriteria(details: RatingDetails | null | undefined): RatingDetails | null {
  const clean: RatingDetails = {};
  for (const { key } of LOG_CRITERIA) {
    const value = details?.[key];
    if (isLogRating(value)) clean[key] = value;
  }
  return Object.keys(clean).length ? clean : null;
}

export function logCriteriaAverage(details: RatingDetails | null | undefined): number | null {
  const values = Object.values(cleanLogCriteria(details) || {}) as number[];
  if (!values.length) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)));
}

export const LOG_REVIEW_MAX_LENGTH = 5000;
export const LIST_TITLE_MAX_LENGTH = 120;
export const LIST_DESCRIPTION_MAX_LENGTH = 2000;
export const LIST_ITEM_NOTE_MAX_LENGTH = 500;
export const FAVORITE_SLOTS = 5;

export interface GameLog {
  id: string;
  user_id: string;
  game_id: string;
  played_on: string;
  status_after: GameStatus | null;
  rating: number | null;
  rating_details?: RatingDetails | null;
  liked: boolean;
  review: string | null;
  spoiler: boolean;
  platform: string | null;
  replay: boolean;
  visibility: DiaryVisibility;
  created_at: string;
  updated_at: string;
  started_on?: string | null;
  started_precision?: DatePrecision | null;
  ended_precision?: DatePrecision | null;
  feed_at?: string | null;
  implied?: boolean;
}

export const UNDATED_DAY = '1900-01-01';

export function isUndated(log: Pick<GameLog, 'played_on'>): boolean {
  return log.played_on === UNDATED_DAY;
}

export interface GameStatusRow {
  user_id: string;
  game_id: string;
  status: GameStatus;
  created_at: string;
  updated_at: string;
}

export interface GameList {
  id: string;
  slug?: string | null;
  owner_id: string;
  title: string;
  description: string | null;
  ranked: boolean;
  visibility: DiaryVisibility;
  created_at: string;
  updated_at: string;
}

export interface GameListItem {
  list_id: string;
  game_id: string;
  position: number;
  note: string | null;
  added_at: string;
}

export interface PersonCard {
  id: string;
  slug?: string | null;
  name: string;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

export interface LogActivity {
  id: string;
  created_at: string;
  game: { id: string; title: string; image_url: string | null; release_year: number | null };
  log: Pick<GameLog, 'played_on' | 'status_after' | 'rating' | 'liked' | 'review' | 'spoiler' | 'platform' | 'replay' | 'visibility'
    | 'started_on' | 'started_precision' | 'ended_precision'>;
}

export type FriendActivityItem =
  | (LogActivity & {
      kind: 'log';
      user: PersonCard;
      group?: { count: number; items: LogActivity[] };
    })
  | {
      kind: 'list';
      id: string;
      created_at: string;
      user: PersonCard;
      list: Pick<GameList, 'id' | 'title' | 'description' | 'ranked' | 'visibility'> & {
        item_count: number;
        covers: Array<{ game_id: string; title: string; image_url: string | null }>;
      };
    };

export interface FriendActivityPage {
  items: FriendActivityItem[];
  following_count: number;
  next_before: string | null;
}

export interface FollowSuggestion extends PersonCard {
  bio: string | null;
  shared_clubs: number;
  club_names: string[];
  follows_me: boolean;
}

export type ProfileStats =
  | { user_id: string; visible: false }
  | {
      user_id: string;
      visible: true;
      is_self: boolean;
      is_following: boolean;
      follows_me: boolean;
      followers: number;
      following: number;
      logs: number;
      games_logged: number;
      games_this_year: number;
      reviews: number;
      likes: number;
      average_rating: number | null;
      rating_distribution: Record<string, number>;
      finished: number;
      lists: number;
    };

export function shouldHideReview(log: Pick<GameLog, 'spoiler' | 'review' | 'user_id'>, viewerId: string | null): boolean {
  return Boolean(log.review) && log.spoiler && log.user_id !== viewerId;
}

export function loadedTail<T>(fresh: readonly T[], current: readonly T[], keyOf: (row: T) => string): T[] {
  if (!fresh.length || current.length <= fresh.length) return [];
  const lastKey = keyOf(fresh[fresh.length - 1]);
  const at = current.findIndex((row) => keyOf(row) === lastKey);
  if (at < 0) return [];
  const known = new Set(fresh.map(keyOf));
  return current.slice(at + 1).filter((row) => !known.has(keyOf(row)));
}
