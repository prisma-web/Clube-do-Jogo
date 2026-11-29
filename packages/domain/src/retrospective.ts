import { formatMonth } from './dates';
import { isVoteChoice } from './ranking';
import type { ClubReward } from './rewards';
import type { Game, Profile, ProgressStatus, RatingCriterion, RatingDetails, VoteChoice, VoteReason } from './types';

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

export interface RetrospectiveAffinity {
  profile: Profile;
  affinityPercent: number;
  commonGames: number;
  meanDelta: number;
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
  gotyPersonalPicks: Array<{ categoryName: string; gameTitle: string; imageUrl: string | null }>;
  biggestOutlier: { month: string; gameTitle: string; myRating: number; clubAverage: number; delta: number } | null;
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
  viewerUserId: string;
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

function formatDecimal(value: number): string {
  return value.toFixed(1).replace('.', ',');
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

function topReactionOf(reactions: readonly RetrospectiveReactionRow[]): { emoji: string; count: number } | null {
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
      return { rank: [stage.averageRating, count], valueLabel: formatDecimal(stage.averageRating), detail: `Média de ${count} notas` };
    },
  },
  {
    kind: 'most_divisive',
    evaluate: stage => {
      const ratings = ratingsOf(stage);
      if (ratings.length < 3 || stage.ratingStdDev === null || stage.ratingStdDev === 0) return null;
      return {
        rank: [stage.ratingStdDev],
        valueLabel: `±${formatDecimal(stage.ratingStdDev)}`,
        detail: `Notas de ${formatDecimal(Math.min(...ratings))} a ${formatDecimal(Math.max(...ratings))}`,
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

export function computeRetrospectivePairAffinity(
  left: Pick<RetrospectivePersonalSummary, 'stages'>,
  right: Pick<RetrospectivePersonalSummary, 'profile' | 'stages'>,
): RetrospectiveAffinity | null {
  const theirs = new Map(right.stages.map(stage => [stage.month, stage.rating]));
  const deltas = left.stages.flatMap(stage => {
    const other = theirs.get(stage.month) ?? null;
    return stage.rating === null || other === null ? [] : [Math.abs(stage.rating - other)];
  });
  if (deltas.length < MIN_COMMON_RATED_GAMES) return null;
  const meanDelta = mean(deltas) ?? 0;
  return {
    profile: right.profile,
    affinityPercent: Math.max(0, Math.min(100, Math.round(100 - meanDelta * 10))),
    commonGames: deltas.length,
    meanDelta: round(meanDelta),
  };
}

function affinitiesFor(profileId: string, profiles: readonly Profile[], stages: readonly RetrospectiveStage[]): RetrospectiveAffinity[] {
  return profiles.flatMap(other => {
    if (other.id === profileId) return [];
    const deltas = stages.flatMap(stage => {
      const mine = stage.members.find(member => member.profile.id === profileId)?.rating ?? null;
      const theirs = stage.members.find(member => member.profile.id === other.id)?.rating ?? null;
      return mine === null || theirs === null ? [] : [Math.abs(mine - theirs)];
    });
    if (deltas.length < MIN_COMMON_RATED_GAMES) return [];
    const meanDelta = mean(deltas) ?? 0;
    return [{
      profile: other,
      affinityPercent: Math.max(0, Math.min(100, Math.round(100 - meanDelta * 10))),
      commonGames: deltas.length,
      meanDelta: round(meanDelta),
    }];
  }).sort(compareAffinity);
}

function buildPersonalSummary(
  profile: Profile,
  input: RetrospectiveDatasetInput,
  sources: readonly StageSource[],
  context: {
    yearVotes: readonly RetrospectiveVoteRow[];
    gotyCategoriesById: Map<string, RetrospectiveGotyCategoryRow>;
    stages: readonly RetrospectiveStage[];
  },
): RetrospectivePersonalSummary {
  const isSelf = profile.id === input.viewerUserId;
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

  const affinities = affinitiesFor(profile.id, input.profiles, context.stages);
  const tasteTwin = affinities[0] ?? null;
  const tasteNemesis = affinities.length >= 2 ? affinities[affinities.length - 1] : null;
  const rewardsById = new Map(input.rewards.map(reward => [reward.id, reward]));

  return {
    profile,
    isSelf,
    finishedCount: stages.filter(stage => stage.status === 'finished').length,
    startedCount: stages.filter(stage => stage.status === 'started').length,
    totalCycles: stages.length,
    longestStreak: longestFinishedStreak(stages.map(stage => stage.status)),
    estimatedHours: stages.reduce((sum, stage) => sum + (stage.status === 'finished' ? stage.game.duration_hours : 0), 0),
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
      .map(({ pick, category }) => ({ categoryName: category.name, gameTitle: pick.game_title, imageUrl: pick.game_image_url })),
    biggestOutlier,
    tasteTwin,
    tasteNemesis,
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

  const personalByUserId: Record<string, RetrospectivePersonalSummary> = {};
  for (const profile of input.profiles) {
    personalByUserId[profile.id] = buildPersonalSummary(profile, input, sources, { yearVotes, gotyCategoriesById, stages });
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
    totalEstimatedHours: stages.reduce((sum, stage) => sum + stage.finishersCount * stage.game.duration_hours, 0),
    totalComments: stages.reduce((sum, stage) => sum + stage.commentsCount, 0),
    totalReactions: stages.reduce((sum, stage) => sum + stage.reactionsCount, 0),
    totalVotes: yearVotes.length,
    highlights: buildHighlights(stages),
    criteriaLeaders: buildCriteriaLeaders(stages),
    personalByUserId,
  };
}
