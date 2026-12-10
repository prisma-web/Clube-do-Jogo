import { formatMonth } from './dates';
import { isVoteChoice } from './ranking';
import { gameCoverUrl } from './game-cover';
import { progressStatusLabels } from './labels';
import { formatAverageRating, formatRating, formatScore, type RatingScale } from './ratings';
import type { ClubReward } from './rewards';
import type { AvatarCrop, Game, Profile, ProgressStatus, RatingCriterion, RatingDetails, VoteChoice, VoteReason } from './types';

export type RetrospectiveScope = 'club' | 'personal';
export type RetrospectiveVoteEra = 'legacy' | 'binary' | 'ternary';
export type RetrospectiveHighlightKind = 'top_rated' | 'most_divisive' | 'most_discussed' | 'most_completed' | 'longest_wall' | 'game_changed';

export interface RetrospectiveMapPoint {
  x: number;
  y: number;
}

export interface RetrospectiveStageMember {
  profile: Profile;
  status: ProgressStatus;
  rating: number | null;
  ratingDetails: RatingDetails | null;
  commentsCount: number;
  favorite: boolean;
}

export interface RetrospectiveStage {
  index: number;
  month: string;
  shortMonth: string;
  label: string;
  game: Game;
  status: 'active' | 'closed';
  startedAt: string | null;
  closedAt: string | null;
  finishersCount: number;
  startedCount: number;
  memberCount: number;
  completionRatio: number;
  averageRating: number | null;
  ratingStdDev: number | null;
  criteriaAverages: Partial<Record<RatingCriterion, number>>;
  detailedRatingsCount: number;
  commentsCount: number;
  reactionsCount: number;
  topReaction: { emoji: string; count: number } | null;
  runnerUpTitle: string | null;
  voteEra: RetrospectiveVoteEra;
  voteCounts: Record<VoteChoice, number>;
  voteTotal: number;
  reward: Pick<ClubReward, 'id' | 'code' | 'name' | 'description' | 'theme_id'> | null;
  gameChange: { previousTitle: string | null } | null;
  members: RetrospectiveStageMember[];
}

export interface RetrospectiveHighlight {
  kind: RetrospectiveHighlightKind;
  month: string;
  gameId: string;
  gameTitle: string;
  coverUrl: string | null;
  valueLabel: string;
  detail: string;
}

export interface RetrospectiveCriteriaLeader {
  criterion: RatingCriterion;
  month: string;
  gameTitle: string;
  average: number;
}

export interface RetrospectiveSharedGameRating {
  month: string;
  gameId: string;
  gameTitle: string;
  coverUrl: string | null;
  leftRating: number;
  rightRating: number;
  delta: number;
  absDelta: number;
}

export interface RetrospectiveAffinity {
  profile: Profile;
  affinityPercent: number;
  commonGames: number;
  meanDelta: number;
  sharedGames: RetrospectiveSharedGameRating[];
}

export interface RetrospectivePersonalStage {
  month: string;
  game: Game;
  status: ProgressStatus;
  rating: number | null;
  ratingDetails: RatingDetails | null;
  clubAverageRating: number | null;
  ratingDelta: number | null;
  commentsCount: number;
  favorite: boolean;
  myVote: VoteChoice | null;
  myVoteReason: VoteReason | null;
  notesCount: number | null;
}

export interface RetrospectivePersonalSummary {
  profile: Profile;
  isSelf: boolean;
  finishedCount: number;
  startedCount: number;
  totalCycles: number;
  longestStreak: number;
  estimatedHours: number;
  averageRating: number | null;
  criteriaAverages: Partial<Record<RatingCriterion, number>>;
  commentsCount: number;
  favoritesCount: number;
  voteCounts: Record<VoteChoice, number>;
  votedWinnerCount: number;
  gotyPersonalPicks: Array<{ categoryName: string; gameId: string | null; gameTitle: string; imageUrl: string | null }>;
  biggestOutlier: { month: string; gameTitle: string; myRating: number; clubAverage: number; delta: number } | null;
  affinities: RetrospectiveAffinity[];
  tasteTwin: RetrospectiveAffinity | null;
  tasteNemesis: RetrospectiveAffinity | null;
  privateNotesCount: number | null;
  privateRewardsUnlocked: Array<Pick<ClubReward, 'id' | 'name' | 'theme_id' | 'club_month'>> | null;
  stages: RetrospectivePersonalStage[];
}

export interface RetrospectiveYearData {
  year: number;
  availableYears: number[];
  firstMonth: string | null;
  lastMonth: string | null;
  isPartialYear: boolean;
  members: Profile[];
  stages: RetrospectiveStage[];
  totalFinishes: number;
  totalEstimatedHours: number;
  totalComments: number;
  totalReactions: number;
  totalVotes: number;
  highlights: RetrospectiveHighlight[];
  criteriaLeaders: RetrospectiveCriteriaLeader[];
  personalByUserId: Record<string, RetrospectivePersonalSummary>;
}

export interface RetrospectiveCycleRow {
  month: string;
  game_id: string;
  status: 'active' | 'closed';
  started_at: string | null;
  closed_at: string | null;
}

export interface RetrospectiveProgressRow {
  user_id: string;
  game_id: string;
  status: ProgressStatus;
  rating: number | null;
  rating_details: RatingDetails | null;
}

export interface RetrospectiveProgressSnapshotRow extends RetrospectiveProgressRow {
  cycle_month: string;
}

export interface RetrospectiveRankingSnapshotRow {
  target_month: string;
  game_id: string;
  position: number;
  vote_count: number;
  voter_ids: readonly string[];
  would_play_count: number;
  neutral_count: number;
  would_not_play_count: number;
  would_play_user_ids: readonly string[];
  neutral_user_ids: readonly string[];
  would_not_play_user_ids: readonly string[];
}

export interface RetrospectiveVoteRow {
  user_id: string;
  game_id: string;
  vote_month: string;
  choice: VoteChoice;
  reason: VoteReason | null;
}

export interface RetrospectiveCommentRow {
  id: string;
  user_id: string;
  game_id: string;
  club_month: string;
}

export interface RetrospectiveReactionRow {
  comment_id: string;
  user_id: string;
  game_id: string;
  club_month: string;
  emoji: string;
}

export interface RetrospectiveCycleEventRow {
  cycle_month: string;
  action: string;
  game_id: string;
  previous_game_id: string | null;
  reverted_at: string | null;
  created_at: string;
}

export type RetrospectiveRewardRow = Pick<ClubReward, 'id' | 'club_month' | 'code' | 'name' | 'description' | 'theme_id'>;

export interface RetrospectiveFavoriteRow {
  user_id: string;
  game_id: string;
}

export interface RetrospectiveGotyCategoryRow {
  id: string;
  name: string;
  display_order: number;
}

export interface RetrospectiveGotyPickRow {
  user_id: string;
  category_id: string;
  game_id: string | null;
  game_title: string;
  game_image_url: string | null;
}

export interface RetrospectiveNoteSnapshotRow {
  note_id: string;
  user_id: string;
  game_id: string;
  cycle_month: string;
}

export interface RetrospectiveNoteRow {
  id: string;
  user_id: string;
  game_id: string;
}

export interface RetrospectiveRewardGrantRow {
  reward_id: string;
  user_id: string;
  granted_at: string;
}

export interface RetrospectiveDatasetInput {
  year: number;
  viewerUserId: string | null;
  availableYears: readonly number[];
  cycles: readonly RetrospectiveCycleRow[];
  games: readonly Game[];
  profiles: readonly Profile[];
  progressSnapshots: readonly RetrospectiveProgressSnapshotRow[];
  liveProgress: readonly RetrospectiveProgressRow[];
  rankingSnapshots: readonly RetrospectiveRankingSnapshotRow[];
  votes: readonly RetrospectiveVoteRow[];
  comments: readonly RetrospectiveCommentRow[];
  reactions: readonly RetrospectiveReactionRow[];
  cycleEvents: readonly RetrospectiveCycleEventRow[];
  rewards: readonly RetrospectiveRewardRow[];
  favorites: readonly RetrospectiveFavoriteRow[];
  gotyCategories: readonly RetrospectiveGotyCategoryRow[];
  gotyPicks: readonly RetrospectiveGotyPickRow[];
  noteSnapshots: readonly RetrospectiveNoteSnapshotRow[];
  notes: readonly RetrospectiveNoteRow[];
  rewardGrants: readonly RetrospectiveRewardGrantRow[];
}

export const retrospectiveRatingCriteria: readonly RatingCriterion[] = ['graphics', 'gameplay', 'story', 'music', 'fun'];

export const RETROSPECTIVE_FEATURE_YEAR = 2026;
export const RETROSPECTIVE_FEATURE_END_ISO = '2027-02-01T02:59:59.999Z';
export const RETROSPECTIVE_FEATURE_END_LABEL = '31 de janeiro de 2027';

export interface RetrospectiveAvailability {
  active: boolean;
  year: number;
  endsAt: string;
  endsLabel: string;
  daysRemaining: number;
}

const DAY_MS = 86_400_000;

export function getRetrospectiveAvailability(now: Date = new Date()): RetrospectiveAvailability {
  const endMs = Date.parse(RETROSPECTIVE_FEATURE_END_ISO);
  const active = now.getTime() <= endMs;
  return {
    active,
    year: RETROSPECTIVE_FEATURE_YEAR,
    endsAt: RETROSPECTIVE_FEATURE_END_ISO,
    endsLabel: RETROSPECTIVE_FEATURE_END_LABEL,
    daysRemaining: active ? Math.max(1, Math.ceil((endMs - now.getTime()) / DAY_MS)) : 0,
  };
}

export interface RetrospectiveOnboardingStep {
  id: 'map' | 'compare' | 'public';
  title: string;
  body: string;
}

export const RETROSPECTIVE_ONBOARDING_STEPS: readonly RetrospectiveOnboardingStep[] = [
  {
    id: 'map',
    title: 'Seu ano em um mapa',
    body: 'O Mapa-Múndi mostra os ciclos do ano em ordem. Toque em qualquer jogo, destaque ou número para ver os detalhes.',
  },
  {
    id: 'compare',
    title: 'Compare sua jornada',
    body: 'Na aba Pessoal, compare sua jornada com a média do clube ou com qualquer membro e veja as notas de cada jogo em comum.',
  },
  {
    id: 'public',
    title: 'Compartilhe até 31 de janeiro de 2027',
    body: 'A retrospectiva é pública: compartilhe o link ou o cartão. Suas anotações privadas nunca aparecem. Ela fica no ar até 31 de janeiro de 2027.',
  },
];

export type RetrospectiveComparisonTarget =
  | { kind: 'none' }
  | { kind: 'club' }
  | { kind: 'member'; memberId: string };

export function parseRetrospectiveCompareParam(value: string | null | undefined, selfId?: string | null): RetrospectiveComparisonTarget {
  const trimmed = value?.trim() ?? '';
  if (trimmed === 'clube' || trimmed === 'club') return { kind: 'club' };
  if (trimmed && trimmed !== selfId) return { kind: 'member', memberId: trimmed };
  return { kind: 'none' };
}

const BINARY_VOTE_MONTH = '2026-08';
const TERNARY_VOTE_MONTH = '2026-11';
const MAX_MAP_POINTS = 12;
const MIN_COMMON_RATED_GAMES = 2;

export function retrospectiveVoteEra(month: string, counts?: Readonly<Record<VoteChoice, number>>): RetrospectiveVoteEra {
  if (month >= TERNARY_VOTE_MONTH || (counts?.neutral ?? 0) > 0) return 'ternary';
  if (month >= BINARY_VOTE_MONTH || (counts?.would_not_play ?? 0) > 0) return 'binary';
  return 'legacy';
}

export function computeRetrospectiveMapPoints(count: number): RetrospectiveMapPoint[] {
  const total = Math.max(0, Math.min(MAX_MAP_POINTS, Math.floor(count)));
  if (total === 0) return [];
  const rowCount = total <= 3 ? 1 : total <= 6 ? 2 : 3;
  const base = Math.floor(total / rowCount);
  const extra = total % rowCount;
  const sizes = Array.from({ length: rowCount }, (_, row) => base + (row < extra ? 1 : 0));
  const columns = sizes[0];
  return sizes.flatMap((size, row) => {
    const offset = (columns - size) / 2;
    const y = round(((row + 0.5) / rowCount) * 100);
    const xs = Array.from({ length: size }, (_, column) => round(((offset + column + 0.5) / columns) * 100));
    return (row % 2 === 0 ? xs : xs.reverse()).map(x => ({ x, y }));
  });
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function roundedMean(values: readonly number[]): number | null {
  const value = mean(values);
  return value === null ? null : round(value);
}

function standardDeviation(values: readonly number[]): number | null {
  const average = mean(values);
  if (average === null || values.length < 2) return null;
  return round(Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length));
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function emptyVoteCounts(): Record<VoteChoice, number> {
  return { would_play: 0, neutral: 0, would_not_play: 0 };
}

function cycleKey(month: string, gameId: string): string {
  return `${month}|${gameId}`;
}

function memberKey(userId: string, gameId: string): string {
  return `${userId}|${gameId}`;
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

function numericCriteria(details: RatingDetails | null | undefined): Partial<Record<RatingCriterion, number>> {
  const criteria: Partial<Record<RatingCriterion, number>> = {};
  if (!details) return criteria;
  for (const criterion of retrospectiveRatingCriteria) {
    const value = details[criterion];
    if (typeof value === 'number' && Number.isFinite(value)) criteria[criterion] = value;
  }
  return criteria;
}

function criteriaAveragesOf(detailsList: readonly (RatingDetails | null)[]): Partial<Record<RatingCriterion, number>> {
  const averages: Partial<Record<RatingCriterion, number>> = {};
  const criteriaList = detailsList.map(numericCriteria);
  for (const criterion of retrospectiveRatingCriteria) {
    const average = roundedMean(criteriaList.flatMap(criteria => criteria[criterion] === undefined ? [] : [criteria[criterion] as number]));
    if (average !== null) averages[criterion] = average;
  }
  return averages;
}

function hasDetailedRating(details: RatingDetails | null): boolean {
  return Object.keys(numericCriteria(details)).length > 0;
}

function fallbackGame(gameId: string): Game {
  return { id: gameId, title: 'Jogo removido', duration_hours: 0, image_url: null, description: null };
}

function snapshotChoice(row: RetrospectiveRankingSnapshotRow, userId: string): VoteChoice | null {
  if (row.would_not_play_user_ids.includes(userId)) return 'would_not_play';
  if (row.neutral_user_ids.includes(userId)) return 'neutral';
  if (row.would_play_user_ids.includes(userId)) return 'would_play';
  const legacyRow = !row.would_play_user_ids.length && !row.neutral_user_ids.length && !row.would_not_play_user_ids.length;
  return legacyRow && row.voter_ids.includes(userId) ? 'would_play' : null;
}

function yearMonths(year: number): { first: string; last: string } {
  return { first: `${year}-01`, last: `${year}-12` };
}

interface StageSource {
  stage: RetrospectiveStage;
  usesSnapshot: boolean;
  rankingRow: RetrospectiveRankingSnapshotRow | undefined;
  votesByUser: Map<string, RetrospectiveVoteRow>;
  viewerNotesCount: number;
}

interface IndexedInput {
  gamesById: Map<string, Game>;
  snapshotsByCycle: Map<string, RetrospectiveProgressSnapshotRow[]>;
  liveProgressByGame: Map<string, RetrospectiveProgressRow[]>;
  rankingByMonth: Map<string, RetrospectiveRankingSnapshotRow[]>;
  votesByCycle: Map<string, RetrospectiveVoteRow[]>;
  commentsByCycle: Map<string, RetrospectiveCommentRow[]>;
  reactionsByCycle: Map<string, RetrospectiveReactionRow[]>;
  eventsByMonth: Map<string, RetrospectiveCycleEventRow[]>;
  rewardsByMonth: Map<string, RetrospectiveRewardRow[]>;
  favoriteKeys: Set<string>;
  viewerNoteSnapshotsByCycle: Map<string, RetrospectiveNoteSnapshotRow[]>;
  viewerNotesByGame: Map<string, RetrospectiveNoteRow[]>;
}

function indexInput(input: RetrospectiveDatasetInput): IndexedInput {
  const viewer = input.viewerUserId;
  return {
    gamesById: new Map(input.games.map(game => [game.id, game])),
    snapshotsByCycle: groupBy(input.progressSnapshots, row => cycleKey(row.cycle_month, row.game_id)),
    liveProgressByGame: groupBy(input.liveProgress, row => row.game_id),
    rankingByMonth: groupBy(input.rankingSnapshots, row => row.target_month),
    votesByCycle: groupBy(input.votes.filter(vote => isVoteChoice(vote.choice)), vote => cycleKey(vote.vote_month, vote.game_id)),
    commentsByCycle: groupBy(input.comments, row => cycleKey(row.club_month, row.game_id)),
    reactionsByCycle: groupBy(input.reactions, row => cycleKey(row.club_month, row.game_id)),
    eventsByMonth: groupBy(
      input.cycleEvents.filter(event => event.action === 'game_changed' && event.reverted_at === null),
      event => event.cycle_month,
    ),
    rewardsByMonth: groupBy(input.rewards, reward => reward.club_month),
    favoriteKeys: new Set(input.favorites.map(row => memberKey(row.user_id, row.game_id))),
    viewerNoteSnapshotsByCycle: groupBy(input.noteSnapshots.filter(row => row.user_id === viewer), row => cycleKey(row.cycle_month, row.game_id)),
    viewerNotesByGame: groupBy(input.notes.filter(row => row.user_id === viewer), row => row.game_id),
  };
}

export function topReactionOf(reactions: readonly Pick<RetrospectiveReactionRow, 'emoji'>[]): { emoji: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const reaction of reactions) counts.set(reaction.emoji, (counts.get(reaction.emoji) ?? 0) + 1);
  let top: { emoji: string; count: number } | null = null;
  for (const [emoji, count] of counts) {
    if (!top || count > top.count || (count === top.count && emoji < top.emoji)) top = { emoji, count };
  }
  return top;
}

function gameChangeOf(events: readonly RetrospectiveCycleEventRow[] | undefined, gamesById: Map<string, Game>): RetrospectiveStage['gameChange'] {
  if (!events?.length) return null;
  const first = [...events].sort((left, right) => left.created_at.localeCompare(right.created_at))[0];
  return { previousTitle: first.previous_game_id ? gamesById.get(first.previous_game_id)?.title ?? null : null };
}

function buildStageSource(
  cycle: RetrospectiveCycleRow,
  index: number,
  profiles: readonly Profile[],
  indexed: IndexedInput,
): StageSource {
  const key = cycleKey(cycle.month, cycle.game_id);
  const game = indexed.gamesById.get(cycle.game_id) ?? fallbackGame(cycle.game_id);
  const snapshots = indexed.snapshotsByCycle.get(key) ?? [];
  const usesSnapshot = cycle.status === 'closed' && snapshots.length > 0;
  const progressRows: readonly RetrospectiveProgressRow[] = usesSnapshot ? snapshots : indexed.liveProgressByGame.get(cycle.game_id) ?? [];
  const progressByUser = new Map(progressRows.map(row => [row.user_id, row]));
  const comments = indexed.commentsByCycle.get(key) ?? [];
  const commentsByUser = groupBy(comments, comment => comment.user_id);
  const reactions = indexed.reactionsByCycle.get(key) ?? [];
  const votes = indexed.votesByCycle.get(key) ?? [];
  const rankingRows = [...(indexed.rankingByMonth.get(cycle.month) ?? [])].sort((left, right) => left.position - right.position);
  const rankingRow = rankingRows.find(row => row.game_id === cycle.game_id);
  const runnerUp = rankingRows.find(row => row.game_id !== cycle.game_id);

  const members = profiles.map(profile => {
    const row = progressByUser.get(profile.id);
    return {
      profile,
      status: row?.status ?? 'not_started',
      rating: row?.rating ?? null,
      ratingDetails: row?.rating_details ?? null,
      commentsCount: commentsByUser.get(profile.id)?.length ?? 0,
      favorite: indexed.favoriteKeys.has(memberKey(profile.id, cycle.game_id)),
    } satisfies RetrospectiveStageMember;
  });

  const ratings = members.flatMap(member => member.rating === null ? [] : [member.rating]);
  const detailed = members.filter(member => hasDetailedRating(member.ratingDetails)).map(member => member.ratingDetails);
  const finishersCount = members.filter(member => member.status === 'finished').length;
  const voteCounts = emptyVoteCounts();
  if (rankingRow) {
    voteCounts.would_play = rankingRow.would_play_count;
    voteCounts.neutral = rankingRow.neutral_count;
    voteCounts.would_not_play = rankingRow.would_not_play_count;
  } else {
    for (const vote of votes) voteCounts[vote.choice] += 1;
  }
  const rewardRow = [...(indexed.rewardsByMonth.get(cycle.month) ?? [])].sort((left, right) => left.code.localeCompare(right.code))[0];
  const viewerNotes = usesSnapshot
    ? indexed.viewerNoteSnapshotsByCycle.get(key) ?? []
    : indexed.viewerNotesByGame.get(cycle.game_id) ?? [];

  const stage: RetrospectiveStage = {
    index,
    month: cycle.month,
    shortMonth: formatMonth(cycle.month, { includeYear: false }).slice(0, 3),
    label: formatMonth(cycle.month),
    game,
    status: cycle.status,
    startedAt: cycle.started_at,
    closedAt: cycle.closed_at,
    finishersCount,
    startedCount: members.filter(member => member.status === 'started').length,
    memberCount: members.length,
    completionRatio: members.length ? round(finishersCount / members.length, 4) : 0,
    averageRating: roundedMean(ratings),
    ratingStdDev: standardDeviation(ratings),
    criteriaAverages: criteriaAveragesOf(detailed),
    detailedRatingsCount: detailed.length,
    commentsCount: comments.length,
    reactionsCount: reactions.length,
    topReaction: topReactionOf(reactions),
    runnerUpTitle: runnerUp ? indexed.gamesById.get(runnerUp.game_id)?.title ?? null : null,
    voteEra: retrospectiveVoteEra(cycle.month, voteCounts),
    voteCounts,
    voteTotal: voteCounts.would_play + voteCounts.neutral + voteCounts.would_not_play,
    reward: rewardRow
      ? { id: rewardRow.id, code: rewardRow.code, name: rewardRow.name, description: rewardRow.description, theme_id: rewardRow.theme_id }
      : null,
    gameChange: gameChangeOf(indexed.eventsByMonth.get(cycle.month), indexed.gamesById),
    members,
  };

  return {
    stage,
    usesSnapshot,
    rankingRow,
    votesByUser: new Map(votes.map(vote => [vote.user_id, vote])),
    viewerNotesCount: viewerNotes.length,
  };
}

type HighlightValue = { rank: readonly number[]; valueLabel: string; detail: string };

function ratingsOf(stage: RetrospectiveStage): number[] {
  return stage.members.flatMap(member => member.rating === null ? [] : [member.rating]);
}

const highlightBuilders: ReadonlyArray<{ kind: RetrospectiveHighlightKind; evaluate: (stage: RetrospectiveStage) => HighlightValue | null }> = [
  {
    kind: 'top_rated',
    evaluate: stage => {
      const count = ratingsOf(stage).length;
      if (stage.averageRating === null || count < 2) return null;
      return { rank: [stage.averageRating, count], valueLabel: formatScore(stage.averageRating), detail: `Média de ${count} notas` };
    },
  },
  {
    kind: 'most_divisive',
    evaluate: stage => {
      const ratings = ratingsOf(stage);
      if (ratings.length < 3 || stage.ratingStdDev === null || stage.ratingStdDev === 0) return null;
      return {
        rank: [stage.ratingStdDev],
        valueLabel: `±${formatScore(stage.ratingStdDev)}`,
        detail: `Notas de ${formatScore(Math.min(...ratings))} a ${formatScore(Math.max(...ratings))}`,
      };
    },
  },
  {
    kind: 'most_discussed',
    evaluate: stage => stage.commentsCount > 0
      ? {
          rank: [stage.commentsCount, stage.reactionsCount],
          valueLabel: plural(stage.commentsCount, 'comentário', 'comentários'),
          detail: plural(stage.reactionsCount, 'reação', 'reações'),
        }
      : null,
  },
  {
    kind: 'most_completed',
    evaluate: stage => stage.finishersCount > 0
      ? {
          rank: [stage.completionRatio, stage.finishersCount],
          valueLabel: `${Math.round(stage.completionRatio * 100)}%`,
          detail: `${stage.finishersCount} de ${stage.memberCount} membros zeraram`,
        }
      : null,
  },
  {
    kind: 'longest_wall',
    evaluate: stage => stage.status === 'closed' && stage.startedCount > 0
      ? {
          rank: [stage.startedCount, -stage.completionRatio],
          valueLabel: plural(stage.startedCount, 'parou no meio', 'pararam no meio'),
          detail: `Começaram e não zeraram ${stage.game.title}`,
        }
      : null,
  },
  {
    kind: 'game_changed',
    evaluate: stage => {
      if (!stage.gameChange) return null;
      const previous = stage.gameChange.previousTitle;
      return {
        rank: [1],
        valueLabel: previous ? `${previous} → ${stage.game.title}` : stage.game.title,
        detail: previous ? `${previous} saiu da rota e ${stage.game.title} assumiu o ciclo` : 'O jogo do ciclo foi trocado',
      };
    },
  },
];

function compareRank(left: readonly number[], right: readonly number[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function buildHighlights(stages: readonly RetrospectiveStage[]): RetrospectiveHighlight[] {
  return highlightBuilders.flatMap(({ kind, evaluate }) => {
    let best: { stage: RetrospectiveStage; value: HighlightValue } | null = null;
    for (const stage of stages) {
      const value = evaluate(stage);
      if (value && (!best || compareRank(value.rank, best.value.rank) > 0)) best = { stage, value };
    }
    if (!best) return [];
    return [{
      kind,
      month: best.stage.month,
      gameId: best.stage.game.id,
      gameTitle: best.stage.game.title,
      coverUrl: best.stage.game.image_url,
      valueLabel: best.value.valueLabel,
      detail: best.value.detail,
    }];
  });
}

function buildCriteriaLeaders(stages: readonly RetrospectiveStage[]): RetrospectiveCriteriaLeader[] {
  return retrospectiveRatingCriteria.flatMap(criterion => {
    let leader: RetrospectiveCriteriaLeader | null = null;
    for (const stage of stages) {
      const average = stage.criteriaAverages[criterion];
      if (stage.detailedRatingsCount < 1 || average === undefined) continue;
      if (!leader || average > leader.average) leader = { criterion, month: stage.month, gameTitle: stage.game.title, average };
    }
    return leader ? [leader] : [];
  });
}

function longestFinishedStreak(statuses: readonly ProgressStatus[]): number {
  let longest = 0;
  let current = 0;
  for (const status of statuses) {
    current = status === 'finished' ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}

function compareAffinity(left: RetrospectiveAffinity, right: RetrospectiveAffinity): number {
  return right.affinityPercent - left.affinityPercent
    || right.commonGames - left.commonGames
    || left.meanDelta - right.meanDelta
    || left.profile.id.localeCompare(right.profile.id);
}

function stageKey(stage: Pick<RetrospectivePersonalStage, 'month' | 'game'>): string {
  return cycleKey(stage.month, stage.game.id);
}

export function computeRetrospectivePairAffinity(
  left: Pick<RetrospectivePersonalSummary, 'stages'>,
  right: Pick<RetrospectivePersonalSummary, 'profile' | 'stages'>,
): RetrospectiveAffinity | null {
  const theirs = new Map(right.stages.map(stage => [stageKey(stage), stage.rating]));
  const sharedGames = left.stages.flatMap(stage => {
    const rightRating = theirs.get(stageKey(stage)) ?? null;
    if (stage.rating === null || rightRating === null) return [];
    const delta = round(stage.rating - rightRating);
    return [{
      month: stage.month,
      gameId: stage.game.id,
      gameTitle: stage.game.title,
      coverUrl: stage.game.image_url,
      leftRating: stage.rating,
      rightRating,
      delta,
      absDelta: Math.abs(delta),
    } satisfies RetrospectiveSharedGameRating];
  }).sort((first, second) => first.month.localeCompare(second.month));
  if (sharedGames.length < MIN_COMMON_RATED_GAMES) return null;
  const meanDelta = mean(sharedGames.map(game => game.absDelta)) ?? 0;
  return {
    profile: right.profile,
    affinityPercent: Math.max(0, Math.min(100, Math.round(100 - meanDelta * 10))),
    commonGames: sharedGames.length,
    meanDelta: round(meanDelta),
    sharedGames,
  };
}

function affinitiesFor(
  self: Pick<RetrospectivePersonalSummary, 'profile' | 'stages'>,
  everyone: ReadonlyArray<Pick<RetrospectivePersonalSummary, 'profile' | 'stages'>>,
): RetrospectiveAffinity[] {
  return everyone
    .flatMap(other => {
      if (other.profile.id === self.profile.id) return [];
      const affinity = computeRetrospectivePairAffinity(self, other);
      return affinity ? [affinity] : [];
    })
    .sort(compareAffinity);
}

type PersonalSummaryWithoutAffinity = Omit<RetrospectivePersonalSummary, 'affinities' | 'tasteTwin' | 'tasteNemesis'>;

function buildPersonalSummary(
  profile: Profile,
  input: RetrospectiveDatasetInput,
  sources: readonly StageSource[],
  context: {
    yearVotes: readonly RetrospectiveVoteRow[];
    gotyCategoriesById: Map<string, RetrospectiveGotyCategoryRow>;
  },
): PersonalSummaryWithoutAffinity {
  const isSelf = input.viewerUserId !== null && profile.id === input.viewerUserId;
  const stages = sources.map(source => {
    const { stage } = source;
    const member = stage.members.find(item => item.profile.id === profile.id);
    const vote = source.votesByUser.get(profile.id);
    const rating = member?.rating ?? null;
    return {
      month: stage.month,
      game: stage.game,
      status: member?.status ?? 'not_started',
      rating,
      ratingDetails: member?.ratingDetails ?? null,
      clubAverageRating: stage.averageRating,
      ratingDelta: rating !== null && stage.averageRating !== null ? round(rating - stage.averageRating) : null,
      commentsCount: member?.commentsCount ?? 0,
      favorite: member?.favorite ?? false,
      myVote: vote?.choice ?? (source.rankingRow ? snapshotChoice(source.rankingRow, profile.id) : null),
      myVoteReason: vote?.reason ?? null,
      notesCount: isSelf ? source.viewerNotesCount : null,
    } satisfies RetrospectivePersonalStage;
  });

  const ratings = stages.flatMap(stage => stage.rating === null ? [] : [stage.rating]);
  const voteCounts = emptyVoteCounts();
  for (const vote of context.yearVotes) if (vote.user_id === profile.id) voteCounts[vote.choice] += 1;

  let biggestOutlier: RetrospectivePersonalSummary['biggestOutlier'] = null;
  for (const stage of stages) {
    if (stage.rating === null || stage.clubAverageRating === null || stage.ratingDelta === null || stage.ratingDelta === 0) continue;
    if (!biggestOutlier || Math.abs(stage.ratingDelta) > Math.abs(biggestOutlier.delta)) {
      biggestOutlier = { month: stage.month, gameTitle: stage.game.title, myRating: stage.rating, clubAverage: stage.clubAverageRating, delta: stage.ratingDelta };
    }
  }

  const rewardsById = new Map(input.rewards.map(reward => [reward.id, reward]));

  return {
    profile,
    isSelf,
    finishedCount: stages.filter(stage => stage.status === 'finished').length,
    startedCount: stages.filter(stage => stage.status === 'started').length,
    totalCycles: stages.length,
    longestStreak: longestFinishedStreak(stages.map(stage => stage.status)),
    estimatedHours: stages.reduce((sum, stage) => sum + (stage.status === 'finished' ? stage.game.duration_hours ?? 0 : 0), 0),
    averageRating: roundedMean(ratings),
    criteriaAverages: criteriaAveragesOf(stages.map(stage => stage.ratingDetails)),
    commentsCount: stages.reduce((sum, stage) => sum + stage.commentsCount, 0),
    favoritesCount: stages.filter(stage => stage.favorite).length,
    voteCounts,
    votedWinnerCount: stages.filter(stage => stage.myVote === 'would_play').length,
    gotyPersonalPicks: input.gotyPicks
      .filter(pick => pick.user_id === profile.id && context.gotyCategoriesById.has(pick.category_id))
      .map(pick => ({ pick, category: context.gotyCategoriesById.get(pick.category_id) as RetrospectiveGotyCategoryRow }))
      .sort((left, right) => left.category.display_order - right.category.display_order)
      .map(({ pick, category }) => ({ categoryName: category.name, gameId: pick.game_id, gameTitle: pick.game_title, imageUrl: pick.game_image_url })),
    biggestOutlier,
    privateNotesCount: isSelf ? stages.reduce((sum, stage) => sum + (stage.notesCount ?? 0), 0) : null,
    privateRewardsUnlocked: isSelf
      ? input.rewardGrants
          .filter(grant => grant.user_id === profile.id && rewardsById.has(grant.reward_id))
          .map(grant => rewardsById.get(grant.reward_id) as RetrospectiveRewardRow)
          .sort((left, right) => left.club_month.localeCompare(right.club_month) || left.code.localeCompare(right.code))
          .map(reward => ({ id: reward.id, name: reward.name, theme_id: reward.theme_id, club_month: reward.club_month }))
      : null,
    stages,
  };
}

export function buildRetrospectiveYear(input: RetrospectiveDatasetInput): RetrospectiveYearData {
  const { first, last } = yearMonths(input.year);
  const inYear = (month: string) => month >= first && month <= last;
  const indexed = indexInput(input);
  const cycles = input.cycles.filter(cycle => inYear(cycle.month)).sort((left, right) => left.month.localeCompare(right.month));
  const sources = cycles.map((cycle, index) => buildStageSource(cycle, index, input.profiles, indexed));
  const stages = sources.map(source => source.stage);
  const yearVotes = input.votes.filter(vote => inYear(vote.vote_month) && isVoteChoice(vote.choice));
  const gotyCategoriesById = new Map(input.gotyCategories.map(category => [category.id, category]));

  const summaries = input.profiles.map(profile => buildPersonalSummary(profile, input, sources, { yearVotes, gotyCategoriesById }));
  const personalByUserId: Record<string, RetrospectivePersonalSummary> = {};
  for (const summary of summaries) {
    const affinities = affinitiesFor(summary, summaries);
    personalByUserId[summary.profile.id] = {
      ...summary,
      affinities,
      tasteTwin: affinities[0] ?? null,
      tasteNemesis: affinities.length >= 2 ? affinities[affinities.length - 1] : null,
    };
  }

  return {
    year: input.year,
    availableYears: [...new Set(input.availableYears)].sort((left, right) => left - right),
    firstMonth: stages[0]?.month ?? null,
    lastMonth: stages[stages.length - 1]?.month ?? null,
    isPartialYear: stages.length < MAX_MAP_POINTS || stages.some(stage => stage.status === 'active'),
    members: [...input.profiles],
    stages,
    totalFinishes: stages.reduce((sum, stage) => sum + stage.finishersCount, 0),
    totalEstimatedHours: stages.reduce((sum, stage) => sum + stage.finishersCount * (stage.game.duration_hours ?? 0), 0),
    totalComments: stages.reduce((sum, stage) => sum + stage.commentsCount, 0),
    totalReactions: stages.reduce((sum, stage) => sum + stage.reactionsCount, 0),
    totalVotes: yearVotes.length,
    highlights: buildHighlights(stages),
    criteriaLeaders: buildCriteriaLeaders(stages),
    personalByUserId,
  };
}

export interface RetrospectiveClubStageComparison {
  month: string;
  gameId: string;
  gameTitle: string;
  coverUrl: string | null;
  myStatus: ProgressStatus;
  myRating: number | null;
  clubFinishersCount: number;
  clubMemberCount: number;
  clubCompletionRatio: number;
  clubAverageRating: number | null;
  ratingDelta: number | null;
}

export interface RetrospectiveClubComparison {
  memberCount: number;
  clubAvgFinished: number;
  clubAvgHours: number;
  clubAvgComments: number;
  clubAverageRating: number | null;
  clubRatingsCount: number;
  clubCriteriaAverages: Partial<Record<RatingCriterion, number>>;
  finishesRank: number;
  finishesDelta: number;
  hoursDelta: number;
  ratingDelta: number | null;
  stageComparisons: RetrospectiveClubStageComparison[];
}

export function computeRetrospectiveClubComparison(
  data: RetrospectiveYearData,
  personal: RetrospectivePersonalSummary,
): RetrospectiveClubComparison {
  const memberSummaries = data.members.flatMap(member => data.personalByUserId[member.id] ?? []);
  const memberMean = (value: (summary: RetrospectivePersonalSummary) => number) => roundedMean(memberSummaries.map(value)) ?? 0;
  const clubAvgFinished = memberMean(summary => summary.finishedCount);
  const clubAvgHours = memberMean(summary => summary.estimatedHours);
  const clubAvgComments = memberMean(summary => summary.commentsCount);
  const members = data.stages.flatMap(stage => stage.members);
  const ratings = members.flatMap(member => member.rating === null ? [] : [member.rating]);
  const clubAverageRating = roundedMean(ratings);
  const stagesByKey = new Map(data.stages.map(stage => [cycleKey(stage.month, stage.game.id), stage]));

  return {
    memberCount: data.members.length,
    clubAvgFinished,
    clubAvgHours,
    clubAvgComments,
    clubAverageRating,
    clubRatingsCount: ratings.length,
    clubCriteriaAverages: criteriaAveragesOf(members.map(member => member.ratingDetails)),
    finishesRank: 1 + Object.values(data.personalByUserId).filter(other => other.finishedCount > personal.finishedCount).length,
    finishesDelta: round(personal.finishedCount - clubAvgFinished),
    hoursDelta: round(personal.estimatedHours - clubAvgHours),
    ratingDelta: personal.averageRating !== null && clubAverageRating !== null ? round(personal.averageRating - clubAverageRating) : null,
    stageComparisons: personal.stages.flatMap(mine => {
      const stage = stagesByKey.get(stageKey(mine));
      if (!stage) return [];
      return [{
        month: stage.month,
        gameId: stage.game.id,
        gameTitle: stage.game.title,
        coverUrl: stage.game.image_url,
        myStatus: mine.status,
        myRating: mine.rating,
        clubFinishersCount: stage.finishersCount,
        clubMemberCount: stage.memberCount,
        clubCompletionRatio: stage.completionRatio,
        clubAverageRating: stage.averageRating,
        ratingDelta: mine.ratingDelta,
      }];
    }),
  };
}

export interface RetrospectiveMemberStageComparison {
  month: string;
  gameId: string;
  gameTitle: string;
  coverUrl: string | null;
  leftStatus: ProgressStatus;
  rightStatus: ProgressStatus;
  leftRating: number | null;
  rightRating: number | null;
  ratingDelta: number | null;
}

export interface RetrospectiveMemberComparison {
  left: Profile;
  right: Profile;
  affinity: RetrospectiveAffinity | null;
  bothFinishedCount: number;
  leftOnlyFinishedCount: number;
  rightOnlyFinishedCount: number;
  stageComparisons: RetrospectiveMemberStageComparison[];
}

export function computeRetrospectiveMemberComparison(
  left: RetrospectivePersonalSummary,
  right: RetrospectivePersonalSummary,
): RetrospectiveMemberComparison {
  const rightByKey = new Map(right.stages.map(stage => [stageKey(stage), stage]));
  const stageComparisons = left.stages.map(mine => {
    const theirs = rightByKey.get(stageKey(mine));
    const rightRating = theirs?.rating ?? null;
    return {
      month: mine.month,
      gameId: mine.game.id,
      gameTitle: mine.game.title,
      coverUrl: mine.game.image_url,
      leftStatus: mine.status,
      rightStatus: theirs?.status ?? 'not_started',
      leftRating: mine.rating,
      rightRating,
      ratingDelta: mine.rating !== null && rightRating !== null ? round(mine.rating - rightRating) : null,
    } satisfies RetrospectiveMemberStageComparison;
  });
  const count = (predicate: (stage: RetrospectiveMemberStageComparison) => boolean) => stageComparisons.filter(predicate).length;
  return {
    left: left.profile,
    right: right.profile,
    affinity: computeRetrospectivePairAffinity(left, right),
    bothFinishedCount: count(stage => stage.leftStatus === 'finished' && stage.rightStatus === 'finished'),
    leftOnlyFinishedCount: count(stage => stage.leftStatus === 'finished' && stage.rightStatus !== 'finished'),
    rightOnlyFinishedCount: count(stage => stage.leftStatus !== 'finished' && stage.rightStatus === 'finished'),
    stageComparisons,
  };
}

export type RetrospectiveView = 'club' | 'personal' | 'card';

export const RETROSPECTIVE_VIEWS: readonly RetrospectiveView[] = ['club', 'personal', 'card'];

export const retrospectiveViewParams: Readonly<Record<RetrospectiveView, string>> = {
  club: 'clube',
  personal: 'pessoal',
  card: 'cartao',
};

export function parseRetrospectiveView(value: string | null | undefined): RetrospectiveView {
  if (value === retrospectiveViewParams.personal) return 'personal';
  if (value === retrospectiveViewParams.card || value === 'card') return 'card';
  return 'club';
}

export const RETROSPECTIVE_CLUB_COMPARE_PARAM = 'clube';

export type RetrospectiveStageTone = 'finished' | 'started' | 'skipped';

export function retrospectiveStageTone(status: ProgressStatus): RetrospectiveStageTone {
  if (status === 'finished') return 'finished';
  if (status === 'started') return 'started';
  return 'skipped';
}

export function formatRetrospectiveCount(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function formatRetrospectiveDecimal(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function formatRetrospectiveHours(hours: number): string {
  return `${formatRetrospectiveCount(hours)} h`;
}

export function formatRetrospectiveSignedRating(delta: number, scale: RatingScale): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${formatAverageRating(Math.abs(delta), scale)}`;
}

export function retrospectiveShortMonth(month: string): string {
  return formatMonth(month, { includeYear: false });
}

export function retrospectiveOriginLabel(stage: Pick<RetrospectiveStage, 'shortMonth' | 'month'>): string {
  return `Início · ${stage.shortMonth.toLowerCase()}/${stage.month.slice(0, 4)}`;
}

export function retrospectiveMemberName(profile: Pick<Profile, 'name'>): string {
  return profile.name || 'Membro';
}

export function retrospectiveSelfLabel(personal: Pick<RetrospectivePersonalSummary, 'isSelf' | 'profile'>): string {
  return personal.isSelf ? 'Você' : retrospectiveMemberName(personal.profile);
}

export function retrospectiveRatingOrDash(value: number | null, scale: RatingScale): string {
  return value === null ? '–' : formatRating(value, scale);
}

export type ResolvedRetrospectiveComparison =
  | { kind: 'none' }
  | { kind: 'club'; club: RetrospectiveClubComparison }
  | { kind: 'member'; member: RetrospectivePersonalSummary; result: RetrospectiveMemberComparison };

export const NO_RETROSPECTIVE_COMPARISON: ResolvedRetrospectiveComparison = { kind: 'none' };

export function resolveRetrospectiveComparison(
  data: RetrospectiveYearData,
  personal: RetrospectivePersonalSummary | null,
  param: string | null,
): ResolvedRetrospectiveComparison {
  if (!personal) return NO_RETROSPECTIVE_COMPARISON;
  const target = parseRetrospectiveCompareParam(param, personal.profile.id);
  if (target.kind === 'club') return { kind: 'club', club: computeRetrospectiveClubComparison(data, personal) };
  const member = target.kind === 'member' && Object.hasOwn(data.personalByUserId, target.memberId) ? data.personalByUserId[target.memberId] : undefined;
  if (member) return { kind: 'member', member, result: computeRetrospectiveMemberComparison(personal, member) };
  return NO_RETROSPECTIVE_COMPARISON;
}

export function retrospectiveComparisonMember(comparison: ResolvedRetrospectiveComparison): RetrospectivePersonalSummary | null {
  return comparison.kind === 'member' ? comparison.member : null;
}

export interface RetrospectiveKpiRow {
  month: string;
  gameId: string;
  title: string;
  coverUrl: string | null;
  value: string;
  caption?: string;
}

export interface RetrospectiveKpiDefinition {
  id: string;
  label: string;
  value: string;
  explanation: string;
  rows: RetrospectiveKpiRow[];
  emptyText: string;
}

function countText(count: number, singular: string, pluralForm: string): string {
  return `${formatRetrospectiveCount(count)} ${count === 1 ? singular : pluralForm}`;
}

function clubKpis(data: RetrospectiveYearData): RetrospectiveKpiDefinition[] {
  const row = (stage: RetrospectiveStage, value: string): RetrospectiveKpiRow => ({ month: stage.month, gameId: stage.game.id, title: stage.game.title, coverUrl: stage.game.image_url, value });
  return [
    {
      id: 'cycles',
      label: 'Ciclos',
      value: formatRetrospectiveCount(data.stages.length),
      explanation: 'Cada ciclo é um mês com um jogo escolhido pelo clube. Estes são todos os ciclos do ano, em ordem.',
      rows: data.stages.map(stage => row(stage, stage.status === 'active' ? 'Em andamento' : 'Encerrado')),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'finishes',
      label: 'Zeradas',
      value: formatRetrospectiveCount(data.totalFinishes),
      explanation: 'Quantas vezes alguém do clube terminou o jogo do ciclo. Cada membro que zerou conta uma vez por ciclo.',
      rows: data.stages.map(stage => row(stage, `${stage.finishersCount} de ${stage.memberCount}`)),
      emptyText: 'Ninguém zerou um jogo do clube ainda.',
    },
    {
      id: 'comments',
      label: 'Comentários',
      value: formatRetrospectiveCount(data.totalComments),
      explanation: 'Comentários publicados na linha do tempo de cada ciclo.',
      rows: data.stages.filter(stage => stage.commentsCount > 0).map(stage => row(stage, countText(stage.commentsCount, 'comentário', 'comentários'))),
      emptyText: 'Ninguém comentou nos ciclos deste ano.',
    },
    {
      id: 'votes',
      label: 'Votos',
      value: formatRetrospectiveCount(data.totalVotes),
      explanation: 'Votos registrados nas votações do ano, somando todos os jogos candidatos. Abaixo, quantos votos o jogo escolhido de cada ciclo recebeu.',
      rows: data.stages.map(stage => row(stage, countText(stage.voteTotal, 'voto', 'votos'))),
      emptyText: 'Nenhuma votação registrada.',
    },
  ];
}

function personalKpis(personal: RetrospectivePersonalSummary, scale: RatingScale): RetrospectiveKpiDefinition[] {
  const who = personal.isSelf ? 'você' : retrospectiveMemberName(personal.profile);
  const row = (stage: RetrospectivePersonalStage, value: string, caption?: string): RetrospectiveKpiRow => ({ month: stage.month, gameId: stage.game.id, title: stage.game.title, coverUrl: stage.game.image_url, value, caption });
  return [
    {
      id: 'finished',
      label: 'Finalizados',
      value: `${personal.finishedCount}/${personal.totalCycles}`,
      explanation: `Ciclos em que ${who} terminou o jogo, de ${countText(personal.totalCycles, 'ciclo', 'ciclos')} no ano.`,
      rows: personal.stages.map(stage => row(stage, progressStatusLabels[stage.status])),
      emptyText: 'Nenhum ciclo neste ano.',
    },
    {
      id: 'started',
      label: 'Começados',
      value: formatRetrospectiveCount(personal.startedCount),
      explanation: `Ciclos em que ${who} começou o jogo, mas não chegou ao fim.`,
      rows: personal.stages.filter(stage => stage.status === 'started').map(stage => row(stage, progressStatusLabels.started)),
      emptyText: 'Nenhum jogo ficou pela metade.',
    },
    {
      id: 'hours',
      label: 'Horas estimadas',
      value: formatRetrospectiveHours(personal.estimatedHours),
      explanation: 'Soma da duração estimada de cada jogo finalizado. Jogos começados e não terminados não contam.',
      rows: personal.stages.filter(stage => stage.status === 'finished').map(stage => row(stage, formatRetrospectiveHours(stage.game.duration_hours ?? 0))),
      emptyText: 'Nenhum jogo finalizado ainda.',
    },
    {
      id: 'rating',
      label: 'Nota média',
      value: personal.averageRating === null ? '–' : formatAverageRating(personal.averageRating, scale),
      explanation: `Média das notas que ${who} deu aos jogos do ano. Ao lado, a média do clube no mesmo jogo.`,
      rows: personal.stages.flatMap(stage => stage.rating === null ? [] : [row(
        stage,
        formatRating(stage.rating, scale),
        stage.clubAverageRating === null ? undefined : `clube ${formatAverageRating(stage.clubAverageRating, scale)}`,
      )]),
      emptyText: 'Nenhuma nota registrada neste ano.',
    },
  ];
}

export function buildRetrospectiveKpis(
  data: RetrospectiveYearData,
  personal: RetrospectivePersonalSummary | null,
  view: RetrospectiveView,
  scale: RatingScale,
): RetrospectiveKpiDefinition[] {
  return view === 'personal' && personal ? personalKpis(personal, scale) : clubKpis(data);
}

export interface RetrospectiveMapNode {
  stage: RetrospectiveStage;
  ratio: number;
  tone: RetrospectiveStageTone;
  meta: string;
  against: string | null;
}

export function buildRetrospectiveMapNodes(
  stages: readonly RetrospectiveStage[],
  scope: RetrospectiveScope,
  personal: RetrospectivePersonalSummary | null,
  comparison: ResolvedRetrospectiveComparison,
  scale: RatingScale,
): RetrospectiveMapNode[] {
  const compare = retrospectiveComparisonMember(comparison);
  return stages.map(stage => {
    const ratingText = (value: number | null | undefined) => (value == null ? 'sem nota' : formatRating(value, scale));
    if (scope === 'personal' && personal) {
      const mine = personal.stages.find(item => item.month === stage.month);
      const status = mine?.status ?? 'not_started';
      const tone = retrospectiveStageTone(status);
      return {
        stage,
        ratio: tone === 'finished' ? 1 : tone === 'started' ? 0.5 : 0,
        tone,
        meta: status === 'not_started' ? 'Pulou este ciclo' : [progressStatusLabels[status], ...(mine?.rating == null ? [] : [formatRating(mine.rating, scale)])].join(' · '),
        against: compare
          ? `${retrospectiveMemberName(compare.profile)}: ${ratingText(compare.stages.find(item => item.month === stage.month)?.rating)}`
          : comparison.kind === 'club' ? `Clube: ${ratingText(stage.averageRating)}` : null,
      };
    }
    const percent = Math.round(stage.completionRatio * 100);
    return {
      stage,
      ratio: stage.completionRatio,
      tone: stage.finishersCount > 0 ? 'finished' : 'skipped',
      against: stage.averageRating === null ? null : `Média ${formatAverageRating(stage.averageRating, scale)}`,
      meta: `${percent}% zeraram`,
    };
  });
}

export function retrospectiveHighlightText(
  highlight: Pick<RetrospectiveHighlight, 'kind' | 'valueLabel' | 'detail'>,
  stage: RetrospectiveStage | undefined,
  scale: RatingScale,
): { value: string; detail: string } {
  if (!stage) return { value: highlight.valueLabel, detail: highlight.detail };
  if (highlight.kind === 'top_rated' && stage.averageRating !== null) {
    return { value: formatAverageRating(stage.averageRating, scale), detail: highlight.detail };
  }
  if (highlight.kind === 'most_divisive' && stage.ratingStdDev !== null) {
    const ratings = stage.members.flatMap(member => member.rating === null ? [] : [member.rating]);
    return {
      value: `±${formatAverageRating(stage.ratingStdDev, scale)}`,
      detail: ratings.length ? `Notas de ${formatRating(Math.min(...ratings), scale)} a ${formatRating(Math.max(...ratings), scale)}` : highlight.detail,
    };
  }
  return { value: highlight.valueLabel, detail: highlight.detail };
}

export type RetrospectivePassportSubject = 'member' | 'club';

export interface RetrospectivePassportCover {
  title: string;
  url: string;
  gameId: string;
}

export interface RetrospectivePassportStat {
  label: string;
  value: string;
}

export interface RetrospectivePassportModel {
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  avatarCrop: AvatarCrop | null;
  isClub: boolean;
  covers: RetrospectivePassportCover[];
  stats: RetrospectivePassportStat[];
  shareText: string;
  fileName: string;
}

export const RETROSPECTIVE_PASSPORT_COVER_LIMIT = 6;

export function retrospectiveYearSpan(data: Pick<RetrospectiveYearData, 'stages' | 'year'>): string {
  const first = data.stages[0];
  const last = data.stages[data.stages.length - 1];
  if (!first || !last) return String(data.year);
  if (first === last) return `${first.shortMonth.toLowerCase()}/${data.year}`;
  return `${first.shortMonth.toLowerCase()} – ${last.shortMonth.toLowerCase()}/${data.year}`;
}

export function buildRetrospectivePassportModel(
  data: RetrospectiveYearData,
  personal: RetrospectivePersonalSummary | null,
  subject: RetrospectivePassportSubject,
  showRating: boolean,
  scale: RatingScale,
): RetrospectivePassportModel {
  const span = retrospectiveYearSpan(data);
  if (subject === 'member' && personal) {
    const played = personal.stages
      .filter(stage => stage.status !== 'not_started')
      .sort((left, right) => Number(right.status === 'finished') - Number(left.status === 'finished') || (right.rating ?? -1) - (left.rating ?? -1));
    const stats: RetrospectivePassportStat[] = [
      { label: 'Finalizados', value: `${personal.finishedCount}/${personal.totalCycles}` },
      { label: 'Horas', value: formatRetrospectiveHours(personal.estimatedHours) },
      { label: 'Sequência', value: String(personal.longestStreak) },
      { label: 'Comentários', value: formatRetrospectiveCount(personal.commentsCount) },
    ];
    if (showRating && personal.averageRating !== null) stats.push({ label: 'Nota média', value: formatAverageRating(personal.averageRating, scale) });
    const name = retrospectiveMemberName(personal.profile);
    return {
      title: name,
      subtitle: `Retrospectiva ${data.year} do Clube do Jogo · ${span}`,
      avatarUrl: personal.profile.avatar_url,
      avatarCrop: personal.profile.avatar_crop ?? null,
      isClub: false,
      covers: played.slice(0, RETROSPECTIVE_PASSPORT_COVER_LIMIT).map(stage => ({ title: stage.game.title, url: gameCoverUrl(stage.game.image_url), gameId: stage.game.id })),
      stats,
      shareText: `${name} na Retrospectiva ${data.year} do Clube do Jogo: ${personal.finishedCount} de ${personal.totalCycles} jogos finalizados, ${formatRetrospectiveHours(personal.estimatedHours)} de jornada${showRating && personal.averageRating !== null ? ` e nota média ${formatAverageRating(personal.averageRating, scale)}` : ''}.`,
      fileName: `retrospectiva-${data.year}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'membro'}.png`,
    };
  }
  const rated = data.stages.flatMap(stage => stage.averageRating === null ? [] : [stage.averageRating]);
  const clubAverage = rated.length ? rated.reduce((sum, value) => sum + value, 0) / rated.length : null;
  const ranked = [...data.stages].sort((left, right) => (right.averageRating ?? -1) - (left.averageRating ?? -1));
  const stats: RetrospectivePassportStat[] = [
    { label: 'Ciclos', value: String(data.stages.length) },
    { label: 'Zeradas', value: formatRetrospectiveCount(data.totalFinishes) },
    { label: 'Horas', value: formatRetrospectiveHours(data.totalEstimatedHours) },
    { label: 'Comentários', value: formatRetrospectiveCount(data.totalComments) },
  ];
  if (showRating && clubAverage !== null) stats.push({ label: 'Nota média', value: formatAverageRating(clubAverage, scale) });
  return {
    title: 'Clube do Jogo',
    subtitle: `Retrospectiva ${data.year} · ${data.members.length} membros`,
    avatarUrl: null,
    avatarCrop: null,
    isClub: true,
    covers: ranked.slice(0, RETROSPECTIVE_PASSPORT_COVER_LIMIT).map(stage => ({ title: stage.game.title, url: gameCoverUrl(stage.game.image_url), gameId: stage.game.id })),
    stats,
    shareText: `Retrospectiva ${data.year} do Clube do Jogo: ${data.stages.length} ciclos, ${formatRetrospectiveCount(data.totalFinishes)} zeradas e ${formatRetrospectiveHours(data.totalEstimatedHours)} de jornada juntos.`,
    fileName: `retrospectiva-${data.year}-clube.png`,
  };
}
