// Personal diary: logs, statuses, lists, follows (docs/phase2-backend-contract.md, "Diário").
import type { RatingCriterion, RatingDetails } from './types';

export type GameStatus = 'want' | 'playing' | 'paused' | 'finished' | 'completed' | 'abandoned';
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
  public: 'Pública',
  followers: 'Seguidores',
  private: 'Privada',
};

export function isGameStatus(value: unknown): value is GameStatus {
  return typeof value === 'string' && (GAME_STATUSES as readonly string[]).includes(value);
}

export function isDiaryVisibility(value: unknown): value is DiaryVisibility {
  return value === 'public' || value === 'followers' || value === 'private';
}

/** "Finalizado" and "100%" both count as finished in stats. */
export function isFinishedStatus(status: GameStatus | null | undefined): boolean {
  return status === 'finished' || status === 'completed';
}

/** The diary status a cycle-progress status feeds (same rule as the database sync). */
export function statusFromProgress(progress: 'not_started' | 'started' | 'finished'): GameStatus | null {
  if (progress === 'started') return 'playing';
  if (progress === 'finished') return 'finished';
  return null;
}

// ---------------------------------------------------------------- half-star rating
// Stored as an integer 1-10 (game_logs.rating); shown as 0.5-5 stars.

export const LOG_RATING_MIN = 1;
export const LOG_RATING_MAX = 10;

export function isLogRating(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= LOG_RATING_MIN && value <= LOG_RATING_MAX;
}

/** 7 -> 3.5. Null for no rating. */
export function ratingToStars(rating: number | null | undefined): number | null {
  return isLogRating(rating) ? rating / 2 : null;
}

/** 3.5 -> 7. Rounds to the nearest half star and clamps to 0.5-5; 0, null or NaN mean "no rating". */
export function starsToRating(stars: number | null | undefined): number | null {
  if (stars === null || stars === undefined || !Number.isFinite(stars) || stars <= 0) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(stars * 2)));
}

/** `{ full: 3, half: true, empty: 1 }` for 7, to draw five stars. */
export function starParts(rating: number | null | undefined): { full: number; half: boolean; empty: number } {
  const value = isLogRating(rating) ? rating : 0;
  const full = Math.floor(value / 2);
  const half = value % 2 === 1;
  return { full, half, empty: 5 - full - (half ? 1 : 0) };
}

/** "★★★½" (empty string for no rating). */
export function formatStars(rating: number | null | undefined): string {
  const { full, half } = starParts(rating);
  return '★'.repeat(full) + (half ? '½' : '');
}

/** "3,5" in pt-BR, for labels and accessibility text. */
export function formatStarsNumber(rating: number | null | undefined): string {
  const stars = ratingToStars(rating);
  return stars === null ? '' : stars.toLocaleString('pt-BR', { minimumFractionDigits: stars % 1 ? 1 : 0, maximumFractionDigits: 1 });
}

/** The legacy cycle rating (0-10, decimals) as a log rating: 8.5 -> 9 (4.5 stars); 0 or null -> null. */
export function logRatingFromTenPoint(rating: number | null | undefined): number | null {
  if (rating === null || rating === undefined || !Number.isFinite(rating) || rating <= 0) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(rating)));
}

/**
 * Ten buckets (1-10) for the profile chart, from `profile_stats.rating_distribution`
 * (`{"1": n, …, "10": n}`) or from a list of ratings.
 */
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

// ---------------------------------------------------------------- per-criterion rating
// Optional half stars per criterion on a log (game_logs.rating_details), same keys as the club
// progress' detailed rating. The overall rating stays the person's own; the average is a hint.

export const LOG_CRITERIA: ReadonlyArray<{ key: RatingCriterion; label: string }> = [
  { key: 'graphics', label: 'Gráficos' },
  { key: 'gameplay', label: 'Gameplay' },
  { key: 'story', label: 'História' },
  { key: 'music', label: 'Música' },
  { key: 'fun', label: 'Diversão' },
];

/** Only the rated criteria, in order; null when none is rated (what the log stores). */
export function cleanLogCriteria(details: RatingDetails | null | undefined): RatingDetails | null {
  const clean: RatingDetails = {};
  for (const { key } of LOG_CRITERIA) {
    const value = details?.[key];
    if (isLogRating(value)) clean[key] = value;
  }
  return Object.keys(clean).length ? clean : null;
}

/** The average of the rated criteria as a log rating (nearest half star), or null. */
export function logCriteriaAverage(details: RatingDetails | null | undefined): number | null {
  const values = Object.values(cleanLogCriteria(details) || {}) as number[];
  if (!values.length) return null;
  return Math.min(LOG_RATING_MAX, Math.max(LOG_RATING_MIN, Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)));
}

// ---------------------------------------------------------------- rows and RPC results

export const LOG_REVIEW_MAX_LENGTH = 5000;
export const LIST_TITLE_MAX_LENGTH = 120;
export const LIST_DESCRIPTION_MAX_LENGTH = 2000;
export const LIST_ITEM_NOTE_MAX_LENGTH = 500;
export const FAVORITE_SLOTS = 5;

export interface GameLog {
  id: string;
  user_id: string;
  game_id: string;
  /** YYYY-MM-DD */
  played_on: string;
  status_after: GameStatus | null;
  /** Half stars, 1-10. */
  rating: number | null;
  /** Optional half stars (1-10) per criterion; absent on rows read before phase 3. */
  rating_details?: RatingDetails | null;
  liked: boolean;
  review: string | null;
  spoiler: boolean;
  platform: string | null;
  replay: boolean;
  visibility: DiaryVisibility;
  created_at: string;
  updated_at: string;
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
  name: string;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

export type FriendActivityItem =
  | {
      kind: 'log';
      id: string;
      created_at: string;
      user: PersonCard;
      game: { id: string; title: string; image_url: string | null; release_year: number | null };
      log: Pick<GameLog, 'played_on' | 'status_after' | 'rating' | 'liked' | 'review' | 'spoiler' | 'platform' | 'replay' | 'visibility'>;
    }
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

/** `friend_activity` result. */
export interface FriendActivityPage {
  items: FriendActivityItem[];
  following_count: number;
  next_before: string | null;
}

/** One person of `follow_suggestions`. */
export interface FollowSuggestion extends PersonCard {
  bio: string | null;
  shared_clubs: number;
  club_names: string[];
  follows_me: boolean;
}

/** `profile_stats` result. When `visible` is false nothing else is present. */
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
      /** Mean of the half-star ratings (1-10 scale); null without ratings. */
      average_rating: number | null;
      rating_distribution: Record<string, number>;
      finished: number;
      lists: number;
    };

/** A review is hidden behind "mostrar spoiler" until the reader asks, except for its author. */
export function shouldHideReview(log: Pick<GameLog, 'spoiler' | 'review' | 'user_id'>, viewerId: string | null): boolean {
  return Boolean(log.review) && log.spoiler && log.user_id !== viewerId;
}

/** The profile highlights (up to five) in order, with empty slots as null. */
export function favoriteSlots<T extends { position: number | null }>(favorites: readonly T[]): Array<T | null> {
  const slots: Array<T | null> = Array.from({ length: FAVORITE_SLOTS }, () => null);
  for (const favorite of favorites) {
    if (favorite.position && favorite.position >= 1 && favorite.position <= FAVORITE_SLOTS) slots[favorite.position - 1] = favorite;
  }
  return slots;
}

/**
 * The rows loaded with "mostrar mais" that a refreshed first page does not cover: the cached rows
 * after the last row of the fresh page, minus any the fresh page already has. Empty when the fresh
 * page is everything there is, or when its last row is no longer among the cached rows (the list
 * changed too much to stitch without a gap).
 */
export function loadedTail<T>(fresh: readonly T[], current: readonly T[], keyOf: (row: T) => string): T[] {
  if (!fresh.length || current.length <= fresh.length) return [];
  const lastKey = keyOf(fresh[fresh.length - 1]);
  const at = current.findIndex((row) => keyOf(row) === lastKey);
  if (at < 0) return [];
  const known = new Set(fresh.map(keyOf));
  return current.slice(at + 1).filter((row) => !known.has(keyOf(row)));
}
