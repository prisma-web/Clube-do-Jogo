export interface AvatarCrop {
  x: number;
  y: number;
  zoom: number;
}

export interface Profile {
  id: string;
  name: string | null;
  email?: string | null;
  avatar_url: string | null;
  avatar_crop?: AvatarCrop | null;
  bio?: string | null;
  created_at?: string | null;
}

export type AppRole = 'member' | 'admin';

export interface ClubCycle {
  id?: string;
  month: string;
  game_id: string;
  status: 'active' | 'closed';
  started_at?: string | null;
  ends_at?: string | null;
  closed_at?: string | null;
  selected_by?: string | null;
  game?: CycleGame | null;
}

export type CycleGame = Pick<Game, 'id' | 'title' | 'image_url' | 'release_year' | 'duration_hours' | 'platforms' | 'custom_club_id'> & Partial<Pick<Game, 'description' | 'screenshot_urls'>>;

import type { GameAnnouncement } from './announcement';

export type { ClubReward, RewardGrant, RewardKind } from './rewards';

export interface AdminUser extends Profile {
  role: AppRole;
}

export interface CatalogCredit {
  field: 'Sinopse' | 'Imagem';
  url: string;
  label: string;
  license?: string;
}

export interface Game {
  catalog_credits?: CatalogCredit[];
  id: string;
  slug?: string | null;
  igdb_id?: number | null;
  title: string;
  duration_hours: number | null;
  average_rating?: number | null;
  release_year?: number | null;
  release_date?: string | null;
  image_url: string | null;
  description: string | null;
  screenshot_urls?: string[] | null;
  trailer_url?: string | null;
  genres?: string[] | null;
  platforms?: string[] | null;
  platform_ids?: number[] | null;
  custom_club_id?: string | null;
  created_by?: string | null;
  merged_into?: string | null;
}

export interface GameMugshot {
  id: number;
  name: string;
  image_url: string;
}

export interface UserPlatform {
  id?: string;
  user_id?: string;
  igdb_platform_id: number;
  name: string;
  abbreviation?: string | null;
  logo_url?: string | null;
  position?: number | null;
}

export interface RankingItem {
  game: Game;
  addedAt: string;
  choiceCounts: Record<VoteChoice, number>;
  choiceProfiles: Record<VoteChoice, VoteParticipant[]>;
  myChoice: VoteChoice | null;
  myReason?: VoteReason | null;
  myReasonText?: string | null;
  votesCount: number;
  completedCount: number;
  voters?: Profile[];
  playtimePoints: number;
  ratingMultiplier: number;
  totalPoints: number;
  legacyTotalPoints: number;
  votedByMe: boolean;
  completedByMe: boolean;
  inBacklog: boolean;
}

export type VoteChoice = 'would_play' | 'neutral' | 'would_not_play';
export type VoteReason = 'played_before' | 'cannot_run' | 'too_expensive' | 'too_long' | 'not_interested' | 'played_similar' | 'other';

export interface VoteParticipant extends Profile {
  reason?: VoteReason | null;
  reasonText?: string | null;
}
export type RankingFormula = 'preference' | 'legacy';

export type DiscoverSource = 'popular' | 'rated' | 'recent' | 'anticipated' | 'announced' | 'friends' | 'ranking';

export interface DiscoverItem {
  game: Game;
  announcement?: GameAnnouncement | null;
  activityCount?: number;
  people?: string[];
  addedAt?: string | null;
}

export interface ProfileWithGames {
  profile: Profile | null;
  backlog: Game[];
  completed: Game[];
  favorites: Game[];
  library: LibraryGame[];
  votedGameIds: string[];
  rankingGameIds: string[];
  platforms: UserPlatform[];
}

export type ProgressStatus = 'not_started' | 'started' | 'finished';
export type RatingMode = 'simple' | 'detailed';
export type RatingCriterion = 'graphics' | 'gameplay' | 'story' | 'music' | 'fun';
export type RatingDetails = Partial<Record<RatingCriterion, number | null>>;

export interface GameProgress {
  id: string;
  user_id: string;
  game_id: string;
  status: ProgressStatus;
  rating: number | null;
  rating_mode?: RatingMode;
  rating_details?: RatingDetails | null;
  started_at: string | null;
  finished_at: string | null;
  profile?: Profile;
}

export interface LibraryGame {
  game: Game;
  inBacklog: boolean;
  favorite: boolean;
  progress: Pick<GameProgress, 'status' | 'rating' | 'rating_mode' | 'rating_details' | 'started_at' | 'finished_at'> | null;
  addedAt: string | null;
  updatedAt: string | null;
}

export interface CommentReaction {
  emoji: string;
  users: Profile[];
  reactedByMe: boolean;
}

export interface CommentSpoiler {
  hint: string | null;
}

export interface ClubComment {
  id: string;
  user_id: string;
  game_id: string;
  club_month: string;
  parent_id: string | null;
  body: string;
  spoiler: CommentSpoiler | null;
  created_at: string;
  updated_at: string;
  profile?: Profile;
  reactions: CommentReaction[];
  replies: ClubComment[];
}

export interface LocalNote {
  id: string;
  userId: string;
  gameId: string;
  body: string;
  imageDataUrl?: string;
  imageKey?: string;
  createdAt: string;
  updatedAt: string;
}
