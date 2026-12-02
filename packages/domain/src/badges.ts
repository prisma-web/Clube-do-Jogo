import type { Game, ProgressStatus } from './types';

export type ClubBadgeKind = 'finish_streak' | 'first_finisher' | 'comment_of_month';

export const clubBadgeKinds: readonly ClubBadgeKind[] = ['finish_streak', 'first_finisher', 'comment_of_month'];

export const MIN_FINISH_STREAK = 3;
export const MIN_COMMENT_REACTORS = 2;

export type ClubBadgeGame = Pick<Game, 'id' | 'title' | 'image_url'>;

interface ClubBadgeBase {
  id: string;
  userId: string;
  month: string;
  game: ClubBadgeGame;
}

export interface FinishStreakBadge extends ClubBadgeBase {
  kind: 'finish_streak';
  months: number;
  firstMonth: string;
}

export interface FirstFinisherBadge extends ClubBadgeBase {
  kind: 'first_finisher';
}

export interface CommentOfMonthBadge extends ClubBadgeBase {
  kind: 'comment_of_month';
  reactors: number;
}

export type ClubBadge = FinishStreakBadge | FirstFinisherBadge | CommentOfMonthBadge;

export type ClubBadgesByMember = Record<string, ClubBadge[]>;

export interface ClubBadgeCycleRow {
  month: string;
  game_id: string;
  status: 'active' | 'closed';
  started_at: string | null;
  closed_at: string | null;
}

export interface ClubBadgeProgressRow {
  user_id: string;
  game_id: string;
  status: ProgressStatus;
  finished_at: string | null;
}

export interface ClubBadgeProgressSnapshotRow extends ClubBadgeProgressRow {
  cycle_month: string;
}

export interface ClubBadgeCommentRow {
  id: string;
  user_id: string;
  game_id: string;
  club_month: string;
  created_at: string;
}

export interface ClubBadgeReactionRow {
  comment_id: string;
  user_id: string;
  club_month: string;
}

export interface ClubBadgeInput {
  cycles: readonly ClubBadgeCycleRow[];
  games: readonly ClubBadgeGame[];
  progressSnapshots: readonly ClubBadgeProgressSnapshotRow[];
  liveProgress: readonly ClubBadgeProgressRow[];
  comments: readonly ClubBadgeCommentRow[];
  reactions: readonly ClubBadgeReactionRow[];
}

interface CycleView {
  cycle: ClubBadgeCycleRow;
  game: ClubBadgeGame;
  progress: readonly ClubBadgeProgressRow[];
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

function time(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function cycleViews(input: ClubBadgeInput): CycleView[] {
  const games = new Map(input.games.map(game => [game.id, game]));
  const snapshots = groupBy(input.progressSnapshots, row => `${row.cycle_month}|${row.game_id}`);
  const live = groupBy(input.liveProgress, row => row.game_id);
  return [...input.cycles]
    .sort((left, right) => left.month.localeCompare(right.month))
    .map(cycle => {
      const frozen = snapshots.get(`${cycle.month}|${cycle.game_id}`) ?? [];
      return {
        cycle,
        game: games.get(cycle.game_id) ?? { id: cycle.game_id, title: 'Jogo removido', image_url: null },
        progress: cycle.status === 'closed' && frozen.length ? frozen : live.get(cycle.game_id) ?? [],
      };
    });
}

function finishedBy(view: CycleView): Set<string> {
  return new Set(view.progress.filter(row => row.status === 'finished').map(row => row.user_id));
}

function streakBadges(views: readonly CycleView[]): FinishStreakBadge[] {
  const badges: FinishStreakBadge[] = [];
  const runs = new Map<string, CycleView[]>();
  const close = (userId: string) => {
    const run = runs.get(userId);
    runs.delete(userId);
    if (!run || run.length < MIN_FINISH_STREAK) return;
    const first = run[0];
    const last = run[run.length - 1];
    badges.push({
      id: `finish_streak:${first.cycle.month}:${userId}`,
      kind: 'finish_streak',
      userId,
      month: last.cycle.month,
      game: last.game,
      months: run.length,
      firstMonth: first.cycle.month,
    });
  };
  const members = new Set(views.flatMap(view => view.progress.map(row => row.user_id)));
  for (const view of views) {
    const finished = finishedBy(view);
    for (const userId of members) {
      if (finished.has(userId)) runs.set(userId, [...(runs.get(userId) ?? []), view]);
      else if (view.cycle.status === 'closed') close(userId);
    }
  }
  for (const userId of members) close(userId);
  return badges;
}

function firstFinisherBadge(view: CycleView): FirstFinisherBadge | null {
  const start = time(view.cycle.started_at) ?? time(`${view.cycle.month}-01T00:00:00.000Z`) ?? 0;
  const end = view.cycle.status === 'closed' ? time(view.cycle.closed_at) ?? Infinity : Infinity;
  const finishes = view.progress.flatMap(row => {
    const at = row.status === 'finished' ? time(row.finished_at) : null;
    return at !== null && at >= start && at <= end ? [{ userId: row.user_id, at }] : [];
  });
  const first = finishes.sort((left, right) => left.at - right.at || left.userId.localeCompare(right.userId))[0];
  if (!first) return null;
  return {
    id: `first_finisher:${view.cycle.month}:${first.userId}`,
    kind: 'first_finisher',
    userId: first.userId,
    month: view.cycle.month,
    game: view.game,
  };
}

function commentOfMonthBadge(
  view: CycleView,
  comments: readonly ClubBadgeCommentRow[],
  reactorsByComment: ReadonlyMap<string, ReadonlySet<string>>,
): CommentOfMonthBadge | null {
  if (view.cycle.status !== 'closed') return null;
  const scored = comments
    .filter(comment => comment.game_id === view.cycle.game_id)
    .map(comment => {
      const reactors = [...(reactorsByComment.get(comment.id) ?? [])].filter(userId => userId !== comment.user_id);
      return { comment, reactors: reactors.length };
    })
    .filter(entry => entry.reactors >= MIN_COMMENT_REACTORS)
    .sort((left, right) => right.reactors - left.reactors
      || (time(left.comment.created_at) ?? 0) - (time(right.comment.created_at) ?? 0)
      || left.comment.id.localeCompare(right.comment.id));
  const winner = scored[0];
  if (!winner) return null;
  return {
    id: `comment_of_month:${view.cycle.month}:${winner.comment.user_id}`,
    kind: 'comment_of_month',
    userId: winner.comment.user_id,
    month: view.cycle.month,
    game: view.game,
    reactors: winner.reactors,
  };
}

function reactorsByComment(reactions: readonly ClubBadgeReactionRow[]): Map<string, Set<string>> {
  const reactors = new Map<string, Set<string>>();
  for (const reaction of reactions) {
    const users = reactors.get(reaction.comment_id);
    if (users) users.add(reaction.user_id);
    else reactors.set(reaction.comment_id, new Set([reaction.user_id]));
  }
  return reactors;
}

function compareBadges(left: ClubBadge, right: ClubBadge): number {
  return right.month.localeCompare(left.month)
    || clubBadgeKinds.indexOf(left.kind) - clubBadgeKinds.indexOf(right.kind);
}

export function computeClubBadges(input: ClubBadgeInput): ClubBadgesByMember {
  const views = cycleViews(input);
  const commentsByMonth = groupBy(input.comments, comment => comment.club_month);
  const reactors = reactorsByComment(input.reactions);
  const badges: ClubBadge[] = [
    ...streakBadges(views),
    ...views.flatMap(view => [
      firstFinisherBadge(view),
      commentOfMonthBadge(view, commentsByMonth.get(view.cycle.month) ?? [], reactors),
    ].filter(badge => badge !== null)),
  ];
  const byMember: ClubBadgesByMember = {};
  for (const badge of badges.sort(compareBadges)) {
    (byMember[badge.userId] ??= []).push(badge);
  }
  return byMember;
}
