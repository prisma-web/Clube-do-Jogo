import { rpcArgsWithNulls, type DataSupabaseClient, type Json } from './supabase';
import { demoCommentsFor } from '@clube-do-jogo/domain/demo';
import {
  buildMonthClosing,
  byChoice,
  compareClassProgress,
  compareRankingItems,
  countChoices,
  isVoteChoice,
  legacyPlaytimePoints,
  normalizeAvatarCrop,
  OPEN_VOTE_PRIVACY,
  parseLinkSegment,
  parsePendingVotes,
  parseVoteParticipation,
  parseVoteOutcome,
  parseVotePrivacy,
  voteSideEffects,
  rankingScore,
  shiftMonth,
  sortUserPlatforms,
  transitionProgress,
  voteChoices,
  type LinkKind,
  type MessageSpoiler,
  type ThreadKind,
  type ThreadMessage,
  type ThreadMessagesPage,
  type ThreadNotificationLevel,
} from '@clube-do-jogo/domain';
import type {
  ClubBadgesByMember,
  ClubCycle,
  MonthClosing,
  DiscoverItem,
  DiscoverSource,
  Game,
  GameProgress,
  GameMugshot,
  LibraryGame,
  PendingClubVotes,
  Profile,
  ProfileWithGames,
  ProgressStatus,
  RankingFormula,
  RankingItem,
  RatingCriterion,
  RatingDetails,
  RatingMode,
  UserPlatform,
  VoteChoice,
  VoteParticipant,
  VoteParticipation,
  VotePrivacy,
  VoteReason,
  VoteEffectsInput,
  VoteOutcome,
  VoteSideEffect,
} from '@clube-do-jogo/domain';
import { ApiError, readApiJson, type ApiTransport } from './api';
import { CLUB_REQUIRED_MESSAGE } from './club-scope';
import { isClubManager, readActiveMemberIds, readClubPicture, readMyClubCards, type ClubCardSummary, type ClubPicture, type ClubRole } from './clubs';
import { createCommentsClient } from './comments';
import { CatalogRequestsClient } from './catalog-requests';
import { ExploreDataClient } from './explore';
import { GotyDataClient } from './goty';
import { RetrospectiveDataClient } from './retrospective';
import { readClubBadges, type ClubBadgesQuery } from './badges';
import { apiRoutes, normalizeSearchQuery, type ApiResponse, type Unvalidated } from './api-contracts';
import { DemoStore, type DemoVote } from './demo';
import { readClubCycles, readCycleArt, readCyclesFrom, type CycleArt } from './club-cycles';
import { expandRanking, type CompactRanking, type RankingRpcResult } from './ranking-compact';
import { DEMO_VOTE_LIMIT, readClubVoteLimit } from './vote-limit';
import { deleteThreadMessage, editThreadMessage, postThreadMessage, readThreadMessages, readThreadPage, setThreadLevel, setThreadReaction, subscribeThread, type ThreadChange } from './threads';
import { demoClubMembers, manageClubMember, readClubMembers, type ClubMember, type ClubMemberAction } from './club-members';
import { voteRow } from './vote-row';
import { sendQuickVotingPresence, sendVoteSideEffects } from './vote-targets';
import { CONSTRAINT_MESSAGES, DataError, isAbsentFunction, requireValue, withDataErrors } from './errors';
import { createSupabaseDataPort, type DatabasePort, type DataPort } from './port';
import type { GameMediaQuery } from './media';
import { linkResolution, type LinkResolution } from './links';
import {
  PLATFORM_ABBREVIATION_MAX_LENGTH,
  PLATFORM_NAME_MAX_LENGTH,
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_NAME_MAX_LENGTH,
  isStoredImageUrl,
} from './profiles';
import type {
  PlatformSearchQuery,
  ProfilePatch,
  ProfileUpdateInput,
  UserPlatformInput,
  UserPlatformMutation,
  UserPlatformOrder,
  UserPlatformRemoval,
} from './profiles';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const VOTE_CONFLICT_KEY = 'club_id,user_id,game_id,vote_month';
const ratingCriteria: RatingCriterion[] = ['graphics', 'gameplay', 'story', 'music', 'fun'];

export interface DataScope {
  userId: string;
  isDemo: boolean;
}

export interface RankingQuery extends DataScope {
  month: string;
  historical?: boolean;
}

export interface GameQuery extends DataScope {
  gameId: string;
}


export interface LinkQuery {
  kind: LinkKind;
  segment: string;
  isDemo: boolean;
}

export interface GameOfMonthQuery extends DataScope {
  month: string;
}

export interface MonthClosingQuery extends DataScope {
  month: string;
}

export interface MonthClosingQuery extends DataScope {
  month: string;
}

export interface LibraryQuery extends DataScope {
  profileId: string;
  voteMonth?: string;
}

export interface ProgressQuery extends DataScope {
  gameId: string;
  month?: string;
  historical?: boolean;
}

export interface DiscoveryQuery extends DataScope {
  source: DiscoverSource;
  search?: string;
  month?: string;
}

export interface GameSearchQuery extends DataScope {
  query: string;
  signal?: AbortSignal;
}

export interface DiscoveryFilters {
  search?: string;
  genre?: number;
  platform?: number;
  year?: number;
  month?: string;
}

export interface DiscoveryPageQuery extends DataScope {
  source: DiscoverSource;
  filters?: DiscoveryFilters;
  offset?: number;
  limit?: number;
}

export interface DiscoveryPage {
  items: DiscoverItem[];
  hasMore: boolean;
}

export interface VoteInput extends DataScope {
  month: string;
  historical?: boolean;
  gameId: string;
  choice: VoteChoice | null;
  reason?: VoteReason | null;
  reasonText?: string;
}

export interface VoteWrite {
  userId: string;
  gameId: string;
  voteMonth: string;
  choice: VoteChoice | null;
  reason?: VoteReason | null;
  reasonText?: string | null;
}

export type VoteEffectsContext = VoteEffectsInput;

export interface VoteWriteResult {
  error: unknown;
  effects: VoteSideEffect[];
  outcome?: VoteOutcome | null;
}

function missingRpc(error: unknown): boolean {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return code === 'PGRST202' || code === '42883';
}

async function castVoteRow(client: DatabasePort, clubId: string, write: VoteWrite): Promise<{ error: unknown; outcome: VoteOutcome | null }> {
  const negative = write.choice === 'would_not_play';
  const { data, error } = await client.rpc('cast_vote', rpcArgsWithNulls<'cast_vote'>({
    target_club: clubId,
    target_vote_month: write.voteMonth,
    target_game: write.gameId,
    target_choice: write.choice,
    target_reason: negative ? write.reason || null : null,
    target_reason_text: negative ? write.reasonText?.trim() || null : null,
  }));
  if (error && missingRpc(error)) return { ...(await writeVoteRow(client, clubId, write)), outcome: null };
  return { error: error ?? null, outcome: error ? null : parseVoteOutcome(data) };
}

async function writeVoteRow(client: DatabasePort, clubId: string, write: VoteWrite): Promise<{ error: unknown }> {
  if (!write.choice) {
    const { error } = await client.from('votes').delete()
      .eq('club_id', clubId)
      .eq('user_id', write.userId)
      .eq('game_id', write.gameId)
      .eq('vote_month', write.voteMonth);
    return { error: error ?? null };
  }
  const { error } = await client.from('votes').upsert(
    voteRow({ clubId, userId: write.userId, gameId: write.gameId, voteMonth: write.voteMonth, choice: write.choice, reason: write.reason, reasonText: write.reasonText }),
    { onConflict: VOTE_CONFLICT_KEY },
  );
  return { error: error ?? null };
}

export interface ProgressInput extends DataScope {
  gameId: string;
  status: ProgressStatus;
  historical?: boolean;
}

export interface RatingInput extends DataScope {
  gameId: string;
  historical?: boolean;
  rating: number | null;
  ratingMode: RatingMode;
  ratingDetails?: RatingDetails | null;
}

export interface BacklogInput extends DataScope {
  gameId: string;
  inBacklog: boolean;
}

export interface FavoriteInput extends DataScope {
  gameId: string;
  favorite: boolean;
}

export interface CycleState {
  cycles: ClubCycle[];
  months: string[];
  activeMonth: string;
}

export interface SessionProfile {
  profile: Profile | null;
  isAdmin: boolean;
  clubRole: ClubRole | null;
}

export interface DataClientOptions {
  supabase?: DataSupabaseClient | null;
  port?: DataPort | null;
  api?: ApiTransport | null;
  demo?: DemoStore;
  rankingFormula?: RankingFormula;
  clubId?: string | null;
  localCatalog?: boolean;
}

export const CATALOG_GAME_COLUMNS =
  'id,igdb_id,title,duration_hours,average_rating,release_year,image_url,description,created_at,screenshot_urls,trailer_url,genres,platforms,platform_ids,custom_club_id';

export const PUBLIC_PROFILE_COLUMNS = 'id, name, avatar_url, avatar_crop, bio, created_at';

type RawVote = {
  game_id: string;
  user_id: string;
  choice: VoteChoice | null;
  reason: VoteReason | null;
  reason_text: string | null;
  created_at: string;
};

type RawSnapshot = {
  game_id: string;
  vote_count: number;
  completed_count: number;
  voter_ids: string[];
  completed_user_ids: string[];
  playtime_points: number;
  rating_multiplier: number;
  total_points: number;
  finalized_at?: string;
  legacy_total_points?: number | null;
  would_play_count?: number;
  neutral_count?: number;
  would_not_play_count?: number;
  would_play_user_ids?: string[];
  neutral_user_ids?: string[];
  would_not_play_user_ids?: string[];
  games: Game | null;
};

type RawProgress = {
  id: string;
  user_id: string;
  game_id: string;
  status: ProgressStatus;
  rating: number | null;
  rating_mode?: RatingMode;
  rating_details?: RatingDetails | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at?: string;
};

function fallbackProfile(id: string): Profile {
  return { id, name: 'Membro', avatar_url: null };
}

const RANKING_FORMATS = [
  { rpc: 'club_ranking_compact', read: (data: unknown) => expandRanking(data as CompactRanking) },
  { rpc: 'club_ranking', read: (data: unknown) => data as RankingRpcResult },
] as const;
let rankingFormat = 0;

function profileMap(profiles: Profile[]) {
  return new Map(profiles.map(profile => [profile.id, profile]));
}

function asProfiles(value: unknown): Profile[] {
  return Array.isArray(value) ? value as Profile[] : [];
}

function validateRatingValue(value: unknown, label: string): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10) {
    throw new DataError('salvar avaliação', `${label} deve estar entre 0 e 10.`);
  }
  return value;
}

function normalizeRatingDetails(value: RatingDetails | null | undefined): RatingDetails | null {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new DataError('salvar avaliação', 'Os critérios da avaliação são inválidos.');
  }
  const normalized: RatingDetails = {};
  for (const [key, criterionValue] of Object.entries(value as Record<string, unknown>)) {
    if (!ratingCriteria.includes(key as RatingCriterion)) {
      throw new DataError('salvar avaliação', `O critério de avaliação “${key}” não é válido.`);
    }
    normalized[key as RatingCriterion] = validateRatingValue(criterionValue, `A nota de ${key}`);
  }
  return normalized;
}

function normalizePageOffset(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function normalizePageLimit(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 24;
  return Math.min(40, Math.max(1, Math.floor(value)));
}

function dedupeDiscoveryItems(items: DiscoverItem[]) {
  const seen = new Set<string>();
  return items.filter(item => {
    if (!item || !item.game || seen.has(item.game.id)) return false;
    seen.add(item.game.id);
    return true;
  });
}

function discoveryPageFromPayload(payload: unknown): DiscoveryPage {
  if (Array.isArray(payload)) {
    return { items: dedupeDiscoveryItems(payload as DiscoverItem[]), hasMore: false };
  }
  if (!payload || typeof payload !== 'object') return { items: [], hasMore: false };
  const record = payload as Unvalidated<ApiResponse<'discover'>>;
  return {
    items: Array.isArray(record.items) ? dedupeDiscoveryItems(record.items as DiscoverItem[]) : [],
    hasMore: record.hasMore === true,
  };
}

function gamesFromSearchPayload(payload: unknown): Game[] {
  if (!Array.isArray(payload)) return [];
  const seen = new Set<string>();
  const games: Game[] = [];
  for (const value of payload) {
    if (!value || typeof value !== 'object') continue;
    const game = value as Game;
    if (typeof game.id !== 'string' || typeof game.title !== 'string' || seen.has(game.id)) continue;
    seen.add(game.id);
    games.push(game);
  }
  return games;
}

function normalizeProfileText(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new DataError('atualizar perfil', `${label} é inválido.`);
  const normalized = value.trim();
  return normalized || null;
}

function normalizeProfilePatch(patch: ProfilePatch): ProfilePatch {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new DataError('atualizar perfil', 'As alterações do perfil são inválidas.');
  }
  const knownFields = new Set(['name', 'bio', 'avatar_url', 'avatar_crop']);
  for (const key of Object.keys(patch)) {
    if (!knownFields.has(key)) throw new DataError('atualizar perfil', `O campo “${key}” não pode ser alterado.`);
  }
  const normalized: ProfilePatch = {};
  if (patch.name !== undefined) normalized.name = normalizeProfileText(patch.name, 'O nome');
  if (patch.bio !== undefined) normalized.bio = normalizeProfileText(patch.bio, 'A descrição');
  if (patch.avatar_url !== undefined) normalized.avatar_url = normalizeProfileText(patch.avatar_url, 'A URL do avatar');
  if (normalized.name && normalized.name.length > PROFILE_NAME_MAX_LENGTH) {
    throw new DataError('atualizar perfil', CONSTRAINT_MESSAGES.profiles_name_length, undefined, 'profiles_name_length');
  }
  if (normalized.bio && normalized.bio.length > PROFILE_BIO_MAX_LENGTH) {
    throw new DataError('atualizar perfil', CONSTRAINT_MESSAGES.profiles_bio_length, undefined, 'profiles_bio_length');
  }
  if (normalized.avatar_url && !isStoredImageUrl(normalized.avatar_url)) {
    throw new DataError('atualizar perfil', CONSTRAINT_MESSAGES.profiles_avatar_url_valid, undefined, 'profiles_avatar_url_valid');
  }
  if (patch.avatar_crop !== undefined) {
    if (patch.avatar_crop !== null && (typeof patch.avatar_crop !== 'object' || Array.isArray(patch.avatar_crop))) {
      throw new DataError('atualizar perfil', 'O enquadramento do avatar é inválido.');
    }
    normalized.avatar_crop = patch.avatar_crop ? normalizeAvatarCrop(patch.avatar_crop) : null;
  }
  return normalized;
}

type ProfilePatchRow = Omit<ProfilePatch, 'avatar_crop'> & { avatar_crop?: Json };

function profilePatchRow(patch: ProfilePatch): ProfilePatchRow {
  return patch as ProfilePatchRow;
}

function normalizePlatformInput(platform: UserPlatformInput): UserPlatformInput {
  if (!platform || typeof platform !== 'object' || Array.isArray(platform)) {
    throw new DataError('salvar console', 'Os dados do console são inválidos.');
  }
  if (!Number.isInteger(platform.igdb_platform_id) || platform.igdb_platform_id <= 0) {
    throw new DataError('salvar console', 'O identificador do console é inválido.');
  }
  if (typeof platform.name !== 'string' || !platform.name.trim()) {
    throw new DataError('salvar console', 'O nome do console é obrigatório.');
  }
  const optionalText = (value: string | null | undefined) => {
    if (value == null) return null;
    if (typeof value !== 'string') throw new DataError('salvar console', 'Os dados do console são inválidos.');
    return value.trim() || null;
  };
  const normalized = {
    igdb_platform_id: platform.igdb_platform_id,
    name: platform.name.trim(),
    abbreviation: optionalText(platform.abbreviation),
    logo_url: optionalText(platform.logo_url),
  };
  if (normalized.name.length > PLATFORM_NAME_MAX_LENGTH) {
    throw new DataError('salvar console', CONSTRAINT_MESSAGES.user_platforms_fields_valid, undefined, 'user_platforms_fields_valid');
  }
  if (normalized.abbreviation && normalized.abbreviation.length > PLATFORM_ABBREVIATION_MAX_LENGTH) normalized.abbreviation = null;
  if (normalized.logo_url && !isStoredImageUrl(normalized.logo_url)) normalized.logo_url = null;
  return normalized;
}

function platformItemsFromPayload(payload: unknown): UserPlatform[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && 'items' in payload && Array.isArray((payload as { items?: unknown }).items)
      ? (payload as { items: unknown[] }).items
      : [];
  return rows.flatMap(value => {
    if (!value || typeof value !== 'object') return [];
    const row = value as Partial<UserPlatformInput>;
    const platformId = row.igdb_platform_id;
    if (typeof platformId !== 'number' || !Number.isInteger(platformId) || platformId <= 0 || typeof row.name !== 'string' || !row.name.trim()) return [];
    return [{
      igdb_platform_id: platformId,
      name: row.name.trim(),
      abbreviation: typeof row.abbreviation === 'string' ? row.abbreviation.trim() || null : null,
      logo_url: typeof row.logo_url === 'string' ? row.logo_url.trim() || null : null,
    } satisfies UserPlatform];
  });
}

function mugshotsFromPayload(payload: unknown): GameMugshot[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && 'mugshots' in payload && Array.isArray((payload as Unvalidated<ApiResponse<'gameMugshots'>>).mugshots)
      ? (payload as { mugshots: unknown[] }).mugshots
      : [];
  return rows.flatMap(value => {
    if (!value || typeof value !== 'object') return [];
    const row = value as Partial<GameMugshot>;
    const id = row.id;
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || typeof row.name !== 'string' || !row.name.trim() || typeof row.image_url !== 'string' || !row.image_url.trim()) return [];
    return [{ id, name: row.name.trim(), image_url: row.image_url.trim() }];
  });
}

function rankingFromRows(
  games: Game[],
  votes: RawVote[],
  completed: Array<{ game_id: string; user_id: string }>,
  backlogIds: Set<string>,
  profiles: Profile[],
  userId: string,
  formula: RankingFormula,
) {
  const profilesById = profileMap(profiles);
  return games.map(game => {
    const gameVotes = votes.filter(vote => vote.game_id === game.id && isVoteChoice(vote.choice));
    const gameCompleted = completed.filter(item => item.game_id === game.id);
    const choiceProfiles = byChoice<VoteParticipant[]>(choice => gameVotes
      .filter(vote => vote.choice === choice)
      .map(vote => ({
        ...(profilesById.get(vote.user_id) || fallbackProfile(vote.user_id)),
        reason: vote.reason,
        reasonText: vote.reason_text,
      })));
    const choiceCounts = countChoices(choiceProfiles);
    const myVote = gameVotes.find(vote => vote.user_id === userId);
    const myChoice = myVote?.choice || null;
    const addedAt = gameVotes.reduce((earliest, vote) => !earliest || vote.created_at < earliest ? vote.created_at : earliest, '');
    return {
      game,
      addedAt,
      choiceCounts,
      choiceProfiles,
      myChoice,
      myReason: myVote?.reason || null,
      myReasonText: myVote?.reason_text || null,
      votesCount: gameVotes.length,
      completedCount: gameCompleted.length,
      playtimePoints: legacyPlaytimePoints(Number(game.duration_hours)),
      ratingMultiplier: Number(game.average_rating ?? 50) / 100,
      totalPoints: rankingScore(formula, game, choiceCounts, gameCompleted.length),
      legacyTotalPoints: rankingScore('legacy', game, choiceCounts, gameCompleted.length),
      votedByMe: myChoice !== null,
      completedByMe: gameCompleted.some(item => item.user_id === userId),
      inBacklog: backlogIds.has(game.id),
    } satisfies RankingItem;
  }).sort(compareRankingItems);
}

function snapshotRanking(
  rows: RawSnapshot[],
  profiles: Profile[],
  backlogIds: Set<string>,
  userId: string,
  formula: RankingFormula,
  month: string,
) {
  const profilesById = profileMap(profiles);
  return rows.filter(row => row.games).map(row => {
    const game = row.games as Game;
    const choiceIds: Record<VoteChoice, string[]> = {
      would_play: row.would_play_user_ids || row.voter_ids || [],
      neutral: row.neutral_user_ids || [],
      would_not_play: row.would_not_play_user_ids || [],
    };
    const choiceCounts: Record<VoteChoice, number> = {
      would_play: row.would_play_count ?? choiceIds.would_play.length,
      neutral: row.neutral_count ?? choiceIds.neutral.length,
      would_not_play: row.would_not_play_count ?? choiceIds.would_not_play.length,
    };
    const myChoice = voteChoices.find(choice => choiceIds[choice].includes(userId)) || null;
    const legacyTotalPoints = Number(row.legacy_total_points ?? row.total_points);
    return {
      game,
      addedAt: row.finalized_at || `${month}-01T00:00:00.000Z`,
      choiceCounts,
      choiceProfiles: byChoice<VoteParticipant[]>(choice => choiceIds[choice].map(id => profilesById.get(id) || fallbackProfile(id))),
      myChoice,
      myReason: null,
      myReasonText: null,
      votesCount: Number(row.vote_count),
      completedCount: Number(row.completed_count),
      voters: (row.voter_ids || []).map(id => profilesById.get(id) || fallbackProfile(id)),
      playtimePoints: Number(row.playtime_points),
      ratingMultiplier: Number(row.rating_multiplier),
      totalPoints: formula === 'legacy' ? legacyTotalPoints : rankingScore(formula, game, choiceCounts, Number(row.completed_count)),
      legacyTotalPoints,
      votedByMe: myChoice !== null,
      completedByMe: (row.completed_user_ids || []).includes(userId),
      inBacklog: backlogIds.has(row.game_id),
    } satisfies RankingItem;
  }).sort(compareRankingItems);
}

async function rankingFromRpc(
  client: DatabasePort,
  format: (typeof RANKING_FORMATS)[number],
  clubId: string,
  month: string,
  formula: RankingFormula,
): Promise<RankingItem[] | null> {
  const { data, error } = await client.rpc(format.rpc, {
    target_club: clubId,
    vote_month: shiftMonth(month, 1),
  });
  if (isAbsentFunction(error)) return null;
  if (error) throw error;

  const result = format.read(data);
  return (result.items || []).map(row => {
    const game = { description: '', ...row.game } as Game;
    const choiceProfiles: Record<VoteChoice, VoteParticipant[]> = {
      would_play: row.would_play || [],
      neutral: row.neutral || [],
      would_not_play: row.would_not_play || [],
    };
    const choiceCounts: Record<VoteChoice, number> = {
      would_play: Number(row.would_play_count),
      neutral: Number(row.neutral_count ?? choiceProfiles.neutral.length),
      would_not_play: Number(row.would_not_play_count),
    };
    const common = {
      game,
      choiceCounts,
      choiceProfiles,
      myChoice: row.my_choice,
      completedCount: Number(row.completed_count),
      votedByMe: row.my_choice !== null,
      completedByMe: Boolean(row.completed_by_me),
      inBacklog: Boolean(row.in_backlog),
    };

    if (result.mode === 'snapshot') {
      const legacyTotalPoints = Number(row.legacy_total_points);
      return {
        ...common,
        addedAt: row.added_at || `${month}-01T00:00:00.000Z`,
        myReason: null,
        myReasonText: null,
        votesCount: Number(row.vote_count),
        voters: row.voters || [],
        playtimePoints: Number(row.playtime_points),
        ratingMultiplier: Number(row.rating_multiplier),
        totalPoints: formula === 'legacy' ? legacyTotalPoints : Number(row.points),
        legacyTotalPoints,
      } satisfies RankingItem;
    }

    const legacyTotalPoints = rankingScore('legacy', game, choiceCounts, Number(row.completed_count));
    return {
      ...common,
      addedAt: row.added_at,
      myReason: row.my_reason || null,
      myReasonText: row.my_reason_text || null,
      votesCount: voteChoices.reduce((total, choice) => total + choiceProfiles[choice].length, 0),
      playtimePoints: legacyPlaytimePoints(Number(game.duration_hours)),
      ratingMultiplier: Number(game.average_rating ?? 50) / 100,
      totalPoints: formula === 'legacy' ? legacyTotalPoints : Number(row.points),
      legacyTotalPoints,
    } satisfies RankingItem;
  }).sort(compareRankingItems);
}

function libraryFromRows(
  profile: Profile | null,
  backlogRows: Array<{ created_at: string; games: Game | null }>,
  progressRows: Array<RawProgress & { games: Game | null }>,
  favoriteRows: Array<{ created_at: string; games: Game | null }>,
  votes: Array<{ game_id: string; user_id: string }>,
  platforms: UserPlatform[],
): ProfileWithGames {
  const gameMap = new Map<string, LibraryGame>();
  backlogRows.forEach(row => {
    if (!row.games) return;
    const game = row.games;
    gameMap.set(game.id, { game, inBacklog: true, favorite: false, progress: null, addedAt: row.created_at, updatedAt: row.created_at });
  });
  progressRows.forEach(row => {
    if (!row.games) return;
    const current = gameMap.get(row.games.id);
    gameMap.set(row.games.id, {
      game: row.games,
      inBacklog: current?.inBacklog || false,
      favorite: current?.favorite || false,
      progress: {
        status: row.status,
        rating: row.rating,
        rating_mode: row.rating_mode,
        rating_details: row.rating_details,
        started_at: row.started_at,
        finished_at: row.finished_at,
      },
      addedAt: current?.addedAt || row.started_at || row.updated_at || null,
      updatedAt: row.updated_at || row.started_at || null,
    });
  });
  favoriteRows.forEach(row => {
    if (!row.games) return;
    const current = gameMap.get(row.games.id);
    gameMap.set(row.games.id, {
      game: row.games,
      inBacklog: current?.inBacklog || false,
      favorite: true,
      progress: current?.progress || null,
      addedAt: current?.addedAt || row.created_at,
      updatedAt: current?.updatedAt || row.created_at,
    });
  });
  return {
    profile,
    backlog: Array.from(gameMap.values()).filter(item => item.inBacklog).map(item => item.game),
    completed: Array.from(gameMap.values()).filter(item => item.progress?.status === 'finished').map(item => item.game),
    favorites: Array.from(gameMap.values()).filter(item => item.favorite).map(item => item.game),
    library: Array.from(gameMap.values()).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    votedGameIds: votes.filter(item => item.user_id === profile?.id).map(item => item.game_id),
    rankingGameIds: Array.from(new Set(votes.map(item => item.game_id))),
    platforms,
  };
}

export class DataClient {
  readonly demo: DemoStore;
  readonly explore: ExploreDataClient;
  readonly catalogRequests: CatalogRequestsClient;
  readonly goty: GotyDataClient;
  readonly retrospective: RetrospectiveDataClient;
  readonly rankingFormula: RankingFormula;
  readonly clubId: string | null;
  readonly port: DataPort | null;
  private readonly api: ApiTransport | null;
  readonly localCatalog: boolean;

  constructor(options: DataClientOptions = {}) {
    this.port = options.port || (options.supabase ? createSupabaseDataPort(options.supabase) : null);
    this.api = options.api || null;
    this.demo = options.demo || new DemoStore();
    this.rankingFormula = options.rankingFormula || 'preference';
    this.clubId = options.clubId || null;
    this.localCatalog = options.localCatalog === true;
    this.explore = new ExploreDataClient(this.port?.database ?? null, this.api);
    this.catalogRequests = new CatalogRequestsClient(this.api);
    this.goty = new GotyDataClient(null, this.demo, this.api, this.port);
    this.retrospective = new RetrospectiveDataClient(this.port?.database ?? null, this.demo, this.clubId);
  }

  private requireClub(operation: string): string {
    if (!this.clubId) throw new DataError(operation, CLUB_REQUIRED_MESSAGE);
    return this.clubId;
  }

  private connection(operation: string): DataPort {
    if (!this.port) throw new DataError(operation, 'Configure o Supabase para acessar sua conta.');
    return this.port;
  }

  private client(operation: string): DatabasePort {
    return this.connection(operation).database;
  }

  private transport(operation: string) {
    if (!this.api) {
      throw new DataError(operation, 'Configure a URL da API para explorar jogos.');
    }
    return this.api;
  }

  private async authenticatedClient(operation: string, userId: string) {
    const { auth, database } = this.connection(operation);
    if ((await auth.verifiedUserId()) !== userId) {
      throw new DataError(operation, 'Sua sessão não está autorizada para essa operação.');
    }
    return database;
  }

  async readCycles(isDemo: boolean): Promise<CycleState> {
    if (isDemo) {
      const cycles = this.demo.readCycles();
      return { cycles, months: cycles.map(cycle => cycle.month), activeMonth: cycles.find(cycle => cycle.status === 'active')?.month || '' };
    }
    return withDataErrors('ler ciclos', 'Não foi possível carregar os ciclos do clube.', async () => {
      const clubId = this.requireClub('ler ciclos');
      const cycles = await readClubCycles(this.client('ler ciclos'), clubId);
      const activeMonth = cycles.find(cycle => cycle.status === 'active')?.month || cycles[0]?.month || '';
      return { cycles, months: cycles.map(cycle => cycle.month), activeMonth };
    });
  }

  async readCycleArt(month: string, isDemo: boolean): Promise<CycleArt | null> {
    if (isDemo) {
      const game = this.demo.readCycles().find(cycle => cycle.month === month)?.game;
      return game ? { description: game.description ?? null, screenshot_urls: game.screenshot_urls } : null;
    }
    return withDataErrors('ler ciclo', 'Não foi possível carregar os ciclos do clube.', () =>
      readCycleArt(this.client('ler ciclo'), this.requireClub('ler ciclo'), month));
  }

  async readVoteLimit(isDemo: boolean): Promise<number | null> {
    if (isDemo) return DEMO_VOTE_LIMIT;
    return withDataErrors('ler limite de votos', 'Não foi possível carregar o limite de votos.', () =>
      readClubVoteLimit(this.client('ler limite de votos'), this.requireClub('ler limite de votos')));
  }

  async readVotePrivacy(isDemo: boolean): Promise<VotePrivacy> {
    if (isDemo) return OPEN_VOTE_PRIVACY;
    return withDataErrors('ler voto secreto', 'Não foi possível carregar a privacidade da votação.', async () => {
      const { data, error } = await this.client('ler voto secreto')
        .rpc('club_vote_privacy', { target_club: this.requireClub('ler voto secreto') });
      if (error) throw error;
      return parseVotePrivacy(data);
    });
  }

  async setVotesRevealed(revealed: boolean): Promise<VotePrivacy> {
    return withDataErrors(revealed ? 'revelar votos' : 'esconder votos', revealed ? 'Não foi possível revelar os votos.' : 'Não foi possível esconder os votos.', async () => {
      const operation = revealed ? 'revelar votos' : 'esconder votos';
      const { data, error } = await this.client(operation)
        .rpc('set_club_votes_revealed', { target_club: this.requireClub(operation), revealed });
      if (error) throw error;
      return parseVotePrivacy(data);
    });
  }

  async readVoteParticipation(isDemo: boolean): Promise<VoteParticipation> {
    if (isDemo) return parseVoteParticipation(null);
    return withDataErrors('ler quem falta votar', 'Não foi possível carregar quem falta votar.', async () => {
      const { data, error } = await this.client('ler quem falta votar')
        .rpc('club_vote_participation', { target_club: this.requireClub('ler quem falta votar') });
      if (error) throw error;
      return parseVoteParticipation(data);
    });
  }

  async readPendingVotes(isDemo: boolean): Promise<PendingClubVotes[]> {
    if (isDemo) return [];
    return withDataErrors('ler votos pendentes', 'Não foi possível carregar os jogos sem voto.', async () => {
      const { data, error } = await this.client('ler votos pendentes').rpc('my_pending_votes');
      if (error) throw error;
      return parsePendingVotes(data);
    });
  }

  async readClubPicture(clubId: string, isDemo: boolean): Promise<ClubPicture | null> {
    if (isDemo) return null;
    return withDataErrors('ler foto do clube', 'Não foi possível carregar a foto do clube.', () => readClubPicture(this.client('ler foto do clube'), clubId));
  }

  async readClubMembers(input: { userId: string | null; isDemo: boolean; manager: boolean }): Promise<ClubMember[]> {
    if (input.isDemo) return demoClubMembers(input.userId);
    return withDataErrors('ler membros', 'Não foi possível carregar os membros.', () =>
      readClubMembers(this.client('ler membros'), this.requireClub('ler membros'), input.manager));
  }

  async manageClubMember(targetUserId: string, action: ClubMemberAction): Promise<void> {
    await withDataErrors('gerenciar membro', 'Não foi possível concluir esta ação.', () =>
      manageClubMember(this.client('gerenciar membro'), this.requireClub('gerenciar membro'), targetUserId, action));
  }

  readThreadPage(kind: ThreadKind, threadId: string, before: string | null = null): Promise<ThreadMessagesPage> {
    return readThreadPage(this.client('ler conversa'), kind, threadId, before);
  }

  readThreadMessages(kind: ThreadKind, threadId: string, ids: readonly string[]): Promise<ThreadMessage[]> {
    return readThreadMessages(this.client('ler mensagens'), kind, threadId, ids);
  }

  postThreadMessage(kind: ThreadKind, threadId: string, body: string, replyTo: string | null, mentions: readonly string[], spoiler: MessageSpoiler | null = null): Promise<ThreadMessage> {
    return postThreadMessage(this.client('enviar mensagem'), kind, threadId, body, replyTo, mentions, spoiler);
  }

  editThreadMessage(kind: ThreadKind, messageId: string, body: string, mentions: readonly string[], spoiler?: MessageSpoiler | null): Promise<ThreadMessage> {
    return editThreadMessage(this.client('editar mensagem'), kind, messageId, body, mentions, spoiler);
  }

  deleteThreadMessage(kind: ThreadKind, messageId: string): Promise<null> {
    return deleteThreadMessage(this.client('apagar mensagem'), kind, messageId);
  }

  setThreadReaction(kind: ThreadKind, messageId: string, emoji: string, enabled: boolean): Promise<boolean> {
    return setThreadReaction(this.client('reagir'), kind, messageId, emoji, enabled);
  }

  setThreadLevel(kind: ThreadKind, threadId: string, level: ThreadNotificationLevel | null): Promise<ThreadNotificationLevel> {
    return setThreadLevel(this.client('mudar notificações da conversa'), kind, threadId, level);
  }

  subscribeThread(kind: ThreadKind, threadId: string, onChange: (change: ThreadChange) => void, onStatus?: (status: string) => void): () => void {
    if (!this.port || !this.clubId) return () => {};
    return subscribeThread(this.port.realtime, { kind, threadId, clubId: this.clubId }, onChange, onStatus);
  }

  async readClubCards(isDemo: boolean): Promise<ClubCardSummary[]> {
    if (isDemo) return [];
    return readMyClubCards(this.client('ler cartões dos clubes'));
  }

  async setSecretVoting(enabled: boolean): Promise<void> {
    await withDataErrors('mudar voto secreto', 'Não foi possível mudar o voto secreto.', async () => {
      const { data, error } = await this.client('mudar voto secreto')
        .from('club_settings')
        .update({ secret_voting: enabled })
        .eq('club_id', this.requireClub('mudar voto secreto'))
        .select('club_id');
      if (error) throw error;
      if (!data?.length) throw new DataError('mudar voto secreto', 'Só administradores mudam o voto secreto.');
    });
  }

  readClubBadges(input: Omit<ClubBadgesQuery, 'clubId'>): Promise<ClubBadgesByMember> {
    return readClubBadges(this.port?.database ?? null, { ...input, clubId: this.clubId });
  }

  async readMonthClosing(input: MonthClosingQuery): Promise<MonthClosing | null> {
    const cycles = input.isDemo ? this.demo.readCycles() : await withDataErrors('ler ciclos', 'Não foi possível carregar os ciclos do clube.', () =>
      readCyclesFrom(this.client('ler ciclos'), this.requireClub('ler ciclos'), input.month));
    const cycle = cycles.find(item => item.month === input.month);
    if (!cycle?.game || cycle.status !== 'closed') return null;
    const game = cycle.game;
    const next = cycles.filter(item => item.month > input.month).sort((left, right) => left.month.localeCompare(right.month))[0];
    return withDataErrors('ler fechamento do mês', 'Não foi possível carregar o fechamento do mês.', async () => {
      const progressQuery = { userId: input.userId, isDemo: input.isDemo, gameId: cycle.game_id, month: cycle.month };
      const [snapshot, comments] = await Promise.all([
        this.readProgress({ ...progressQuery, historical: true }),
        input.isDemo
          ? demoCommentsFor(cycle.game_id, cycle.month)
          : createCommentsClient({ port: this.port, clubId: this.clubId }).read({ userId: input.userId, isDemo: false, gameId: cycle.game_id, clubMonth: cycle.month }),
      ]);
      const progress = snapshot.length ? snapshot : await this.readProgress(progressQuery);
      return buildMonthClosing({
        cycle: { month: cycle.month, status: cycle.status, started_at: cycle.started_at, closed_at: cycle.closed_at, game },
        next: next?.game ? { month: next.month, game: next.game } : null,
        members: progress.map(row => ({ profile: row.profile || fallbackProfile(row.user_id), status: row.status, rating: row.rating, started_at: row.started_at, finished_at: row.finished_at })),
        comments,
      });
    });
  }

  async readSessionProfile(userId: string, isDemo: boolean): Promise<SessionProfile> {
    if (isDemo) {
      const isAdmin = this.demo.readRole(userId) === 'admin';
      return { profile: this.demo.readProfile(userId), isAdmin, clubRole: isAdmin ? 'admin' : 'member' };
    }
    return withDataErrors('ler perfil', 'Não foi possível carregar o perfil da conta.', async () => {
      const { auth, database: client } = this.connection('ler perfil');
      const [{ data: profile, error: profileError }, membership, session] = await Promise.all([
        client.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
        this.clubId
          ? client.from('club_memberships').select('role').eq('club_id', this.clubId).eq('user_id', userId).eq('status', 'active').maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        auth.session().catch(() => null),
      ]);
      if (profileError) throw profileError;
      if (membership.error) throw membership.error;
      const role = (membership.data as { role?: unknown } | null)?.role;
      const clubRole: ClubRole | null = role === 'owner' || role === 'admin' || role === 'member' ? role : null;
      const withEmail = profile && session?.userId === userId && session.email
        ? { ...(profile as Profile), email: session.email }
        : profile as Profile | null;
      return { profile: withEmail, isAdmin: isClubManager(clubRole), clubRole };
    });
  }

  async readProfile(profileId: string, isDemo: boolean): Promise<Profile | null> {
    if (isDemo) return this.demo.readProfile(profileId);
    if (!UUID_PATTERN.test(profileId)) return null;
    return withDataErrors('ler perfil', 'Não foi possível carregar o perfil.', async () => {
      const { data, error } = await this.client('ler perfil').from('profiles')
        .select(PUBLIC_PROFILE_COLUMNS)
        .eq('id', profileId)
        .maybeSingle();
      if (error) throw error;
      return (data as Profile | null) ?? this.readProfileCard(profileId);
    });
  }

  private async readProfileCard(profileId: string): Promise<Profile | null> {
    const { data, error } = await this.client('ler perfil').rpc('public_profile', { target_user: profileId });
    if (error) throw error;
    if (!data) return null;
    const { id, name, avatar_url, avatar_crop, bio, created_at } = data as unknown as Profile;
    return { id, name, avatar_url, avatar_crop, bio, created_at };
  }

  async updateProfile(input: ProfileUpdateInput): Promise<Profile> {
    const patch = normalizeProfilePatch(input.patch);
    if (input.isDemo) return this.demo.updateProfile(input.userId, patch);
    return withDataErrors('atualizar perfil', 'Não foi possível atualizar seu perfil.', async () => {
      const client = await this.authenticatedClient('atualizar perfil', input.userId);
      const { data, error } = await client.from('profiles')
        .update(profilePatchRow(patch))
        .eq('id', input.userId)
        .select(PUBLIC_PROFILE_COLUMNS)
        .single();
      if (error) throw error;
      return data as Profile;
    });
  }

  async readRanking(input: RankingQuery): Promise<RankingItem[]> {
    if (input.isDemo) return this.demo.readRanking(input.userId, this.rankingFormula);
    return withDataErrors('ler ranking', 'Não foi possível carregar o ranking.', async () => {
      const client = this.client('ler ranking');
      const clubId = this.requireClub('ler ranking');
      for (let format = rankingFormat; format < RANKING_FORMATS.length; format += 1) {
        const ranking = await rankingFromRpc(client, RANKING_FORMATS[format], clubId, input.month, this.rankingFormula);
        if (ranking) return ranking;
        rankingFormat = 1;
      }
      if (input.historical) {
        const { data, error } = await client.from('ranking_snapshots')
          .select('*, games (*)')
          .eq('club_id', clubId)
          .eq('voting_month', input.month)
          .order('position');
        if (error) throw error;
        const rows = (data || []) as unknown as RawSnapshot[];
        const ids = Array.from(new Set(rows.flatMap(row => [
          ...(row.would_play_user_ids || row.voter_ids || []),
          ...(row.neutral_user_ids || []),
          ...(row.would_not_play_user_ids || []),
          ...(row.completed_user_ids || []),
        ])));
        const profiles = ids.length
          ? await client.from('profiles').select('id, name, avatar_url, avatar_crop').in('id', ids)
          : { data: [], error: null };
        if (profiles.error) throw profiles.error;
        const gameIds = rows.map(row => row.game_id);
        const backlog = gameIds.length
          ? await client.from('backlogs').select('game_id').eq('user_id', input.userId).in('game_id', gameIds)
          : { data: [], error: null };
        if (backlog.error) throw backlog.error;
        return snapshotRanking(
          rows,
          asProfiles(profiles.data),
          new Set((backlog.data || []).map(item => item.game_id)),
          input.userId,
          this.rankingFormula,
          input.month,
        );
      }

      const voteMonth = shiftMonth(input.month, 1);
      const { data: rawVotes, error: votesError } = await client.from('votes')
        .select('game_id, user_id, choice, reason, reason_text, created_at')
        .eq('club_id', clubId)
        .eq('vote_month', voteMonth);
      if (votesError) throw votesError;
      const votes = ((rawVotes || []) as RawVote[]).filter(vote => isVoteChoice(vote.choice));
      const gameIds = Array.from(new Set(votes.map(vote => vote.game_id)));
      if (!gameIds.length) return [];
      const memberIds = await readActiveMemberIds(client, clubId);
      const [{ data: completed, error: completedError }, { data: games, error: gamesError }, { data: backlog, error: backlogError }] = await Promise.all([
        memberIds.length
          ? client.from('game_progress').select('game_id, user_id').eq('status', 'finished').in('game_id', gameIds).in('user_id', memberIds)
          : Promise.resolve({ data: [], error: null }),
        client.from('games').select('*').in('id', gameIds),
        client.from('backlogs').select('game_id').eq('user_id', input.userId).in('game_id', gameIds),
      ]);
      if (completedError) throw completedError;
      if (gamesError) throw gamesError;
      if (backlogError) throw backlogError;
      const participantIds = Array.from(new Set([
        ...votes.map(vote => vote.user_id),
        ...((completed || []) as Array<{ user_id: string }>).map(item => item.user_id),
      ]));
      const profiles = participantIds.length
        ? await client.from('profiles').select('id, name, avatar_url, avatar_crop').in('id', participantIds)
        : { data: [], error: null };
      if (profiles.error) throw profiles.error;
      return rankingFromRows(
        (games || []) as Game[],
        votes,
        (completed || []) as Array<{ game_id: string; user_id: string }>,
        new Set((backlog || []).map(item => item.game_id)),
        asProfiles(profiles.data),
        input.userId,
        this.rankingFormula,
      );
    });
  }

  async readGame(input: GameQuery): Promise<Game | null> {
    if (input.isDemo) return this.demo.readGame(input.gameId);
    if (this.localCatalog) return this.readSiteGame('game', input.gameId, { cache: 'no-store' });
    return withDataErrors('ler jogo', 'Não foi possível carregar o jogo.', async () => {
      const readRow = async () => {
        const { data, error } = await this.client('ler jogo').from('games').select(input.userId ? '*' : CATALOG_GAME_COLUMNS).eq('id', input.gameId).maybeSingle();
        if (error) throw error;
        return data as Game | null;
      };
      if (!this.port?.databaseSleeps) return readRow();
      const readRecord = () => this.readSiteGame('catalogGame', input.gameId);
      return input.userId ? (await readRow()) ?? readRecord() : (await readRecord()) ?? readRow();
    });
  }

  private async readSiteGame(route: 'game' | 'catalogGame', gameId: string, init?: RequestInit): Promise<Game | null> {
    const response = await this.transport('ler jogo').request(apiRoutes[route].path(gameId), { method: apiRoutes[route].method, ...init });
    if (response.status === 404) return null;
    if (!response.ok) throw new DataError('ler jogo', 'Jogo temporariamente indisponível.');
    return (await response.json()) as Game;
  }

  async resolveLink(input: LinkQuery): Promise<LinkResolution | null> {
    const parsed = parseLinkSegment(input.segment);
    if (input.isDemo) return parsed ? { id: 'id' in parsed ? parsed.id : parsed.slug, slug: null } : null;
    if (!parsed) return null;
    return withDataErrors('abrir link', 'Não foi possível abrir este link.', async () => {
      try {
        const path = apiRoutes.link.path(input.kind, 'id' in parsed ? parsed.id : parsed.slug);
        return linkResolution(await readApiJson<unknown>(this.transport('abrir link'), path, { method: apiRoutes.link.method }));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === '404') return null;
        throw new DataError('abrir link', error.message, error, error.code);
      }
    });
  }

  async readGameMedia(input: GameMediaQuery): Promise<Game | null> {
    if (!input.gameId.trim()) throw new DataError('carregar mídia', 'O jogo não foi informado.');
    if (input.isDemo) return this.demo.readGame(input.gameId);
    return withDataErrors('carregar mídia', 'Não foi possível carregar a mídia do jogo.', async () => {
      const payload = await readApiJson<ApiResponse<'gameMedia'> | null>(
        this.transport('carregar mídia'),
        apiRoutes.gameMedia.path(input.gameId),
        { method: apiRoutes.gameMedia.method },
      );
      return payload;
    });
  }

  async readGameMugshots(input: GameMediaQuery): Promise<GameMugshot[]> {
    if (!input.gameId.trim()) throw new DataError('carregar personagens', 'O jogo não foi informado.');
    if (input.isDemo) return this.demo.readGameMugshots(input.gameId);
    return withDataErrors('carregar personagens', 'Não foi possível carregar os personagens do jogo.', async () => {
      const payload = await readApiJson<unknown>(
        this.transport('carregar personagens'),
        apiRoutes.gameMugshots.path(input.gameId),
        { method: apiRoutes.gameMugshots.method },
      );
      return mugshotsFromPayload(payload);
    });
  }

  async readGameOfMonth(input: GameOfMonthQuery): Promise<Game | null> {
    if (input.isDemo) {
      const cycle = this.demo.readCycles().find(item => item.month === input.month);
      return cycle ? this.demo.readGame(cycle.game_id) : null;
    }
    return withDataErrors('ler jogo do mês', 'Não foi possível carregar o jogo do mês.', async () => {
      const clubId = this.requireClub('ler jogo do mês');
      const { data, error } = await this.client('ler jogo do mês').from('club_cycles')
        .select('game_id, games (*)')
        .eq('club_id', clubId)
        .eq('month', input.month)
        .maybeSingle();
      if (error) throw error;
      return (data?.games || null) as unknown as Game | null;
    });
  }

  async readUserPlatforms(userId: string, isDemo: boolean): Promise<UserPlatform[]> {
    if (isDemo) return this.demo.readUserPlatforms(userId);
    return withDataErrors('ler consoles', 'Não foi possível carregar seus consoles.', async () => {
      const { data, error } = await this.client('ler consoles').from('user_platforms')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      return sortUserPlatforms((data || []).map(({ id, user_id, igdb_platform_id, name, abbreviation, logo_url, position }) => (
        { id, user_id, igdb_platform_id, name, abbreviation, logo_url, position: position ?? null }
      )));
    });
  }

  async searchPlatforms(input: PlatformSearchQuery): Promise<UserPlatform[]> {
    const query = normalizeSearchQuery(input.query);
    if (!query) throw new DataError('buscar consoles', 'Informe um console para buscar.');
    if (input.isDemo) return this.demo.searchPlatforms(query, input.userId);
    return withDataErrors('buscar consoles', 'Não foi possível buscar consoles.', async () => {
      const payload = await readApiJson<unknown>(
        this.transport('buscar consoles'),
        apiRoutes.searchPlatforms.path({ q: query }),
        { method: apiRoutes.searchPlatforms.method },
      );
      return platformItemsFromPayload(payload);
    });
  }

  async setUserPlatform(input: UserPlatformMutation): Promise<void> {
    const platform = normalizePlatformInput(input.platform);
    if (input.isDemo) {
      this.demo.setUserPlatform(input.userId, platform);
      return;
    }
    await withDataErrors('salvar console', 'Não foi possível adicionar o console.', async () => {
      const client = await this.authenticatedClient('salvar console', input.userId);
      const { error } = await client.from('user_platforms').insert({
        user_id: input.userId,
        igdb_platform_id: platform.igdb_platform_id,
        name: platform.name,
        abbreviation: platform.abbreviation,
        logo_url: platform.logo_url,
      });
      if (error && error.code !== '23505') throw error;
    });
  }

  async reorderUserPlatforms(input: UserPlatformOrder): Promise<void> {
    const order = input.order;
    if (order.length > 100 || new Set(order).size !== order.length || order.some(id => !Number.isInteger(id) || id <= 0)) {
      throw new DataError('ordenar consoles', 'A ordem dos consoles é inválida.');
    }
    if (input.isDemo) {
      this.demo.reorderUserPlatforms(input.userId, order);
      return;
    }
    await withDataErrors('ordenar consoles', 'Não foi possível salvar a ordem dos consoles.', async () => {
      const client = await this.authenticatedClient('ordenar consoles', input.userId);
      const { error } = await client.rpc('reorder_my_platforms', { platform_ids: [...order] });
      if (error) throw error;
    });
  }

  async removeUserPlatform(input: UserPlatformRemoval): Promise<void> {
    if (!Number.isInteger(input.igdbPlatformId) || input.igdbPlatformId <= 0) {
      throw new DataError('remover console', 'O identificador do console é inválido.');
    }
    if (input.isDemo) {
      this.demo.removeUserPlatform(input.userId, input.igdbPlatformId);
      return;
    }
    await withDataErrors('remover console', 'Não foi possível remover o console.', async () => {
      const client = await this.authenticatedClient('remover console', input.userId);
      const { error } = await client.from('user_platforms')
        .delete()
        .eq('user_id', input.userId)
        .eq('igdb_platform_id', input.igdbPlatformId);
      if (error) throw error;
    });
  }

  async readLibrary(input: LibraryQuery): Promise<ProfileWithGames> {
    if (input.isDemo) return this.demo.readLibrary(input.profileId);
    if (!UUID_PATTERN.test(input.profileId)) return libraryFromRows(null, [], [], [], [], []);
    return withDataErrors('ler biblioteca', 'Não foi possível carregar a biblioteca.', async () => {
      const client = this.client('ler biblioteca');
      const [{ data: profile, error: profileError }, { data: backlog, error: backlogError }, { data: progress, error: progressError }, { data: favorites, error: favoritesError }, votesResponse, platforms] = await Promise.all([
        client.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', input.profileId).maybeSingle(),
        client.from('backlogs').select('created_at, games (*)').eq('user_id', input.profileId).order('created_at', { ascending: false }),
        client.from('game_progress').select('id, user_id, game_id, status, rating, rating_mode, rating_details, started_at, finished_at, updated_at, games (*)').eq('user_id', input.profileId).order('updated_at', { ascending: false }),
        client.from('favorite_games').select('created_at, games (*)').eq('user_id', input.profileId).order('created_at', { ascending: false }),
        input.voteMonth && this.clubId
          ? client.from('votes').select('game_id, user_id').eq('club_id', this.clubId).eq('vote_month', input.voteMonth)
          : Promise.resolve({ data: [], error: null }),
        this.readUserPlatforms(input.profileId, false),
      ]);
      if (profileError) throw profileError;
      if (backlogError) throw backlogError;
      if (progressError) throw progressError;
      if (favoritesError) throw favoritesError;
      if (votesResponse.error) throw votesResponse.error;
      return libraryFromRows(
        (profile as Profile | null) ?? await this.readProfileCard(input.profileId),
        (backlog || []) as unknown as Array<{ created_at: string; games: Game | null }>,
        (progress || []) as unknown as Array<RawProgress & { games: Game | null }>,
        (favorites || []) as unknown as Array<{ created_at: string; games: Game | null }>,
        (votesResponse.data || []) as Array<{ game_id: string; user_id: string }>,
        platforms,
      );
    });
  }

  async readProgress(input: ProgressQuery): Promise<GameProgress[]> {
    if (input.isDemo) return this.demo.readProgress(input.userId, input.gameId, input.historical ? input.month : undefined);
    return withDataErrors('ler progresso', 'Não foi possível carregar o progresso.', async () => {
      const client = this.client('ler progresso');
      if (input.historical) {
        if (!input.month) throw new DataError('ler progresso', 'O mês histórico não foi informado.');
        const clubId = this.requireClub('ler progresso');
        const { data, error } = await client.from('cycle_progress_snapshots')
          .select('*, profile:profiles!cycle_progress_snapshots_user_id_fkey (id, name, avatar_url, avatar_crop)')
          .eq('club_id', clubId)
          .eq('cycle_month', input.month)
          .eq('game_id', input.gameId);
        if (error) throw error;
        return ((data || []) as unknown as GameProgress[]).sort(compareClassProgress);
      }
      const memberIds = this.clubId ? await readActiveMemberIds(client, this.clubId) : [input.userId];
      const [{ data: profiles, error: profilesError }, { data: progress, error: progressError }] = await Promise.all([
        client.from('profiles').select('id, name, avatar_url, avatar_crop').in('id', memberIds),
        client.from('game_progress').select('*').eq('game_id', input.gameId).in('user_id', memberIds),
      ]);
      if (profilesError) throw profilesError;
      if (progressError) throw progressError;
      const progressMap = new Map(((progress || []) as RawProgress[]).map(item => [item.user_id, item]));
      return asProfiles(profiles).map(profile => {
        const row = progressMap.get(profile.id);
        return {
          id: row?.id || `new-${profile.id}`,
          user_id: profile.id,
          game_id: input.gameId,
          status: row?.status || 'not_started',
          rating: row?.rating ?? null,
          rating_mode: row?.rating_mode || 'simple',
          rating_details: row?.rating_details || null,
          started_at: row?.started_at || null,
          finished_at: row?.finished_at || null,
          profile,
        } satisfies GameProgress;
      }).sort(compareClassProgress);
    });
  }

  async readDiscoveryPage(input: DiscoveryPageQuery): Promise<DiscoveryPage> {
    const offset = normalizePageOffset(input.offset);
    const limit = normalizePageLimit(input.limit);
    const filters = input.filters || {};
    if (input.isDemo) {
      return this.demo.readDiscoveryPage(input.userId, input.source, filters, offset, limit);
    }
    return withDataErrors('explorar jogos', 'Não foi possível carregar a descoberta.', async () => {
      const path = apiRoutes.discover.path({
        source: input.source,
        offset: String(offset),
        limit: String(limit),
        q: filters.search?.trim() || undefined,
        genre: filters.genre !== undefined ? String(filters.genre) : undefined,
        platform: filters.platform !== undefined ? String(filters.platform) : undefined,
        year: filters.year !== undefined ? String(filters.year) : undefined,
        month: filters.month?.trim() || undefined,
        club_id: this.clubId || undefined,
      });
      const payload = await readApiJson<unknown>(this.transport('explorar jogos'), path, { method: apiRoutes.discover.method });
      return discoveryPageFromPayload(payload);
    });
  }

  async searchGames(input: GameSearchQuery): Promise<Game[]> {
    const query = normalizeSearchQuery(input.query);
    if (!query) return [];
    if (input.isDemo) return this.demo.searchGames(query);
    return withDataErrors('buscar jogos', 'Não foi possível buscar jogos.', async () => {
      const payload = await readApiJson<unknown>(this.transport('buscar jogos'), apiRoutes.searchGames.path({ q: query }), { method: apiRoutes.searchGames.method, signal: input.signal });
      return gamesFromSearchPayload(payload);
    });
  }

  async readDiscovery(input: DiscoveryQuery): Promise<DiscoverItem[]> {
    const page = await this.readDiscoveryPage({
      userId: input.userId,
      isDemo: input.isDemo,
      source: input.source,
      filters: { search: input.search, month: input.month },
      offset: 0,
      limit: 24,
    });
    return page.items;
  }

  async setVote(input: VoteInput): Promise<void> {
    if (input.historical) throw new DataError('salvar voto', 'O histórico é somente leitura.');
    const voteMonth = shiftMonth(input.month, 1);
    const negative = input.choice === 'would_not_play';
    const reason = negative ? input.reason || null : null;
    const reasonText = negative ? input.reasonText?.trim() || null : null;
    if (input.isDemo) {
      const vote: DemoVote | null = input.choice ? { choice: input.choice, reason, reasonText } : null;
      this.demo.setVote(input.userId, input.gameId, vote);
      return;
    }
    await withDataErrors('salvar voto', 'Não foi possível salvar seu voto.', async () => {
      const clubId = this.requireClub('salvar voto');
      const client = await this.authenticatedClient('salvar voto', input.userId);
      const { error } = await writeVoteRow(client, clubId, { userId: input.userId, gameId: input.gameId, voteMonth, choice: input.choice, reason, reasonText });
      if (error) throw error;
    });
  }

  async castVote(write: VoteWrite, context?: VoteEffectsContext): Promise<VoteWriteResult> {
    const clubId = this.requireClub('salvar voto');
    const { error, outcome } = await castVoteRow(this.client('salvar voto'), clubId, write);
    const effects = error || !context
      ? []
      : voteSideEffects({ clubId, voteMonth: write.voteMonth, gameId: write.gameId, choice: write.choice, ...context });
    return { error, effects, outcome };
  }

  removeVote(write: Omit<VoteWrite, 'choice' | 'reason' | 'reasonText'>, context?: VoteEffectsContext): Promise<VoteWriteResult> {
    return this.castVote({ ...write, choice: null }, context);
  }

  undoVote(write: VoteWrite): Promise<VoteWriteResult> {
    return this.castVote(write);
  }

  sendVoteSideEffects(userId: string, effects: readonly VoteSideEffect[], generation: number): void {
    if (this.api && effects.length) sendVoteSideEffects(this.api, userId, effects, generation);
  }

  sendQuickVotingPresence(action: 'opened' | 'closed', voteMonth: string): void {
    if (this.api && this.clubId) sendQuickVotingPresence(this.api, { clubId: this.clubId, voteMonth, action });
  }

  async setProgress(input: ProgressInput): Promise<void> {
    if (input.historical) throw new DataError('salvar progresso', 'O histórico é somente leitura.');
    if (input.isDemo) {
      const existing = this.demo.currentProgress(input.userId, input.gameId);
      this.demo.setProgress(input.userId, input.gameId, transitionProgress(existing, input.status));
      return;
    }
    await withDataErrors('salvar progresso', 'Não foi possível salvar o progresso.', async () => {
      const client = await this.authenticatedClient('salvar progresso', input.userId);
      const { data: existing, error: existingError } = await client.from('game_progress')
        .select('status, rating, rating_mode, rating_details, started_at, finished_at')
        .eq('user_id', input.userId)
        .eq('game_id', input.gameId)
        .maybeSingle();
      if (existingError) throw existingError;
      const now = new Date().toISOString();
      const next = transitionProgress(existing as GameProgress | null, input.status, now);
      const { error } = await client.from('game_progress').upsert({
        user_id: input.userId,
        game_id: input.gameId,
        ...next,
        updated_at: now,
      }, { onConflict: 'user_id,game_id' });
      if (error) throw error;
    });
  }

  async setRating(input: RatingInput): Promise<void> {
    if (input.historical) throw new DataError('salvar avaliação', 'O histórico é somente leitura.');
    if (input.ratingMode !== 'simple' && input.ratingMode !== 'detailed') {
      throw new DataError('salvar avaliação', 'O modo da avaliação é inválido.');
    }
    const rating = validateRatingValue(input.rating, 'A nota');
    const ratingDetails = normalizeRatingDetails(input.ratingDetails);
    if (input.isDemo) {
      this.demo.setRating(input.userId, input.gameId, rating, input.ratingMode, ratingDetails);
      return;
    }
    await withDataErrors('salvar avaliação', 'Não foi possível salvar sua avaliação.', async () => {
      const client = await this.authenticatedClient('salvar avaliação', input.userId);
      const { data: existing, error: existingError } = await client.from('game_progress')
        .select('status, started_at, finished_at')
        .eq('user_id', input.userId)
        .eq('game_id', input.gameId)
        .maybeSingle();
      if (existingError) throw existingError;
      const { error } = await client.from('game_progress').upsert({
        user_id: input.userId,
        game_id: input.gameId,
        status: (existing as { status?: ProgressStatus } | null)?.status || 'not_started',
        rating,
        rating_mode: input.ratingMode,
        rating_details: ratingDetails,
        started_at: (existing as { started_at?: string | null } | null)?.started_at || null,
        finished_at: (existing as { finished_at?: string | null } | null)?.finished_at || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,game_id' });
      if (error) throw error;
    });
  }

  async setBacklog(input: BacklogInput): Promise<void> {
    if (input.isDemo) {
      this.demo.setBacklog(input.userId, input.gameId, input.inBacklog);
      return;
    }
    await withDataErrors(input.inBacklog ? 'adicionar à biblioteca' : 'remover da biblioteca', input.inBacklog ? 'Não foi possível adicionar o jogo à biblioteca.' : 'Não foi possível remover o jogo da biblioteca.', async () => {
      const client = await this.authenticatedClient(input.inBacklog ? 'adicionar à biblioteca' : 'remover da biblioteca', input.userId);
      if (input.inBacklog) {
        const { error } = await client.from('backlogs').insert({ user_id: input.userId, game_id: input.gameId });
        if (error && error.code !== '23505') throw error;
        return;
      }
      const { error } = await client.from('backlogs').delete().eq('user_id', input.userId).eq('game_id', input.gameId);
      if (error) throw error;
    });
  }

  async setFavorite(input: FavoriteInput): Promise<void> {
    if (input.isDemo) {
      this.demo.setFavorite(input.userId, input.gameId, input.favorite);
      return;
    }
    await withDataErrors(input.favorite ? 'adicionar favorito' : 'remover favorito', input.favorite ? 'Não foi possível adicionar o favorito.' : 'Não foi possível remover o favorito.', async () => {
      const client = await this.authenticatedClient(input.favorite ? 'adicionar favorito' : 'remover favorito', input.userId);
      if (input.favorite) {
        const { error } = await client.from('favorite_games').insert({ user_id: input.userId, game_id: input.gameId });
        if (error && error.code !== '23505') throw error;
        return;
      }
      const { error } = await client.from('favorite_games').delete().eq('user_id', input.userId).eq('game_id', input.gameId);
      if (error) throw error;
    });
  }

  resetDemo() {
    this.demo.reset();
  }
}

export function createDataClient(options: DataClientOptions = {}) {
  return new DataClient(options);
}

export function requireClient(client: DataClient | null | undefined, operation = 'acessar os dados') {
  return requireValue(client, operation, 'A camada de dados não foi configurada.');
}
