import {
  buildRetrospectiveYear,
  createDemoRetrospectiveInput,
  DEMO_RETROSPECTIVE_YEAR,
  GOTY_2026_EDITION_YEAR,
  GOTY_2026_PERSONAL_CATEGORIES,
  isVoteChoice,
  retrospectiveRatingCriteria,
  voteReasonLabels,
  type Profile,
  type ProgressStatus,
  type RatingDetails,
  type RetrospectiveCycleRow,
  type RetrospectiveDatasetInput,
  type RetrospectiveProgressRow,
  type RetrospectiveVoteRow,
  type RetrospectiveYearData,
  type VoteReason,
} from '@clube-do-jogo/domain';
import type { DemoStore } from './demo';
import { DataError, withDataErrors } from './errors';
import { gameRowsAsDomain, type DataSupabaseClient, type Json } from './supabase';

export interface RetrospectiveYearsQuery {
  isDemo: boolean;
}

export interface RetrospectiveYearQuery {
  userId: string | null;
  year: number;
  isDemo: boolean;
}

type Rows<T> = { data: T[] | null; error: unknown };

function rowsOf<T>(response: Rows<T>): T[] {
  if (response.error) throw response.error;
  return response.data ?? [];
}

function noRows<T>(): PromiseLike<Rows<T>> {
  return Promise.resolve({ data: [], error: null });
}

function whenIds<T>(ids: readonly string[], query: () => PromiseLike<Rows<T>>): PromiseLike<Rows<T>> {
  return ids.length ? query() : noRows();
}

function whenViewer<T>(userId: string | null, query: (viewerId: string) => PromiseLike<Rows<T>>): PromiseLike<Rows<T>> {
  return userId === null ? noRows() : query(userId);
}

function yearsFromMonths(rows: ReadonlyArray<{ month: string }>): number[] {
  const years = rows.map(row => Number(row.month.slice(0, 4))).filter(year => Number.isInteger(year) && year > 0);
  return [...new Set(years)].sort((left, right) => left - right);
}

function progressStatus(value: string): ProgressStatus {
  return value === 'finished' || value === 'started' ? value : 'not_started';
}

function ratingDetails(value: Json | null): RatingDetails | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const details: RatingDetails = {};
  for (const criterion of retrospectiveRatingCriteria) {
    const score = value[criterion];
    if (typeof score === 'number' && Number.isFinite(score)) details[criterion] = score;
  }
  return Object.keys(details).length ? details : null;
}

function voteReason(value: string | null): VoteReason | null {
  return value && Object.prototype.hasOwnProperty.call(voteReasonLabels, value) ? value as VoteReason : null;
}

function progressRow(row: { user_id: string; game_id: string; status: string; rating: number | null; rating_details: Json | null }): RetrospectiveProgressRow {
  return {
    user_id: row.user_id,
    game_id: row.game_id,
    status: progressStatus(row.status),
    rating: row.rating,
    rating_details: ratingDetails(row.rating_details),
  };
}

export class RetrospectiveDataClient {
  private readonly supabase: DataSupabaseClient | null;
  private readonly demo: DemoStore | null;

  constructor(supabase?: DataSupabaseClient | null, demo?: DemoStore | null) {
    this.supabase = supabase ?? null;
    this.demo = demo ?? null;
  }

  private client(operation: string): DataSupabaseClient {
    if (!this.supabase) {
      throw new DataError(operation, 'Configure o Supabase para carregar a retrospectiva.');
    }
    return this.supabase;
  }

  async readAvailableYears({ isDemo }: RetrospectiveYearsQuery): Promise<number[]> {
    if (isDemo) return [DEMO_RETROSPECTIVE_YEAR];
    return withDataErrors('ler anos da retrospectiva', 'Não foi possível carregar os anos da retrospectiva.', async () => {
      const response = await this.client('ler anos da retrospectiva').from('club_months').select('month');
      return yearsFromMonths(rowsOf(response));
    });
  }

  async readYear({ userId, year, isDemo }: RetrospectiveYearQuery): Promise<RetrospectiveYearData> {
    if (isDemo) return buildRetrospectiveYear(this.demoInput(year, userId));
    return withDataErrors('carregar retrospectiva', 'Não foi possível carregar a retrospectiva do clube.', async () => (
      buildRetrospectiveYear(await this.liveInput(year, userId))
    ));
  }

  private demoInput(year: number, userId: string | null): RetrospectiveDatasetInput {
    const input = createDemoRetrospectiveInput(year, userId);
    const demo = this.demo;
    if (!demo) return input;
    return {
      ...input,
      profiles: input.profiles.map(profile => {
        const stored = demo.readProfile(profile.id);
        return stored.id === profile.id ? stored : profile;
      }),
    };
  }

  private async liveInput(year: number, userId: string | null): Promise<RetrospectiveDatasetInput> {
    const client = this.client('carregar retrospectiva');
    const first = `${year}-01`;
    const last = `${year}-12`;
    const [
      cyclesRes,
      monthsRes,
      profilesRes,
      snapshotsRes,
      rankingRes,
      votesRes,
      commentsRes,
      reactionsRes,
      eventsRes,
      rewardsRes,
      gotyCategoriesRes,
      gotyPicksRes,
      noteSnapshotsRes,
      grantsRes,
    ] = await Promise.all([
      client.from('club_months').select('month, game_id, status, started_at, closed_at').gte('month', first).lte('month', last).order('month', { ascending: true }),
      client.from('club_months').select('month'),
      client.from('profiles').select('id, name, avatar_url, avatar_crop, bio, created_at').order('name', { ascending: true }),
      client.from('cycle_progress_snapshots').select('cycle_month, game_id, user_id, status, rating, rating_details').gte('cycle_month', first).lte('cycle_month', last),
      client.from('ranking_snapshots')
        .select('target_month, game_id, position, vote_count, voter_ids, would_play_count, neutral_count, would_not_play_count, would_play_user_ids, neutral_user_ids, would_not_play_user_ids')
        .gte('target_month', first)
        .lte('target_month', last),
      client.from('votes').select('user_id, game_id, vote_month, choice, reason').gte('vote_month', first).lte('vote_month', last),
      client.from('club_comments').select('id, user_id, game_id, club_month').gte('club_month', first).lte('club_month', last),
      client.from('comment_reactions').select('comment_id, user_id, game_id, club_month, emoji').gte('club_month', first).lte('club_month', last),
      client.from('club_cycle_events')
        .select('cycle_month, action, game_id, previous_game_id, reverted_at, created_at')
        .gte('cycle_month', first)
        .lte('cycle_month', last)
        .eq('action', 'game_changed')
        .is('reverted_at', null),
      client.from('club_rewards').select('id, club_month, code, name, description, theme_id').gte('club_month', first).lte('club_month', last),
      client.from('goty_personal_categories').select('id, name, display_order').eq('edition_year', year),
      client.from('goty_personal_picks').select('user_id, category_id, game_title, game_image_url').eq('edition_year', year),
      whenViewer(userId, viewerId => client.from('cycle_note_snapshots')
        .select('note_id, cycle_month, game_id, user_id')
        .eq('user_id', viewerId)
        .gte('cycle_month', first)
        .lte('cycle_month', last)),
      whenViewer(userId, viewerId => client.from('user_reward_grants').select('reward_id, granted_at, user_id').eq('user_id', viewerId)),
    ]);

    const cycles: RetrospectiveCycleRow[] = rowsOf(cyclesRes).map(row => ({
      month: row.month,
      game_id: row.game_id,
      status: row.status === 'active' ? 'active' : 'closed',
      started_at: row.started_at,
      closed_at: row.closed_at,
    }));
    const progressSnapshots = rowsOf(snapshotsRes).map(row => ({ ...progressRow(row), cycle_month: row.cycle_month }));
    const rankingSnapshots = rowsOf(rankingRes);
    const cycleEvents = rowsOf(eventsRes);

    const snapshotted = new Set(progressSnapshots.map(row => `${row.cycle_month}|${row.game_id}`));
    const cycleGameIds = [...new Set(cycles.map(cycle => cycle.game_id))];
    const liveGameIds = [...new Set(cycles
      .filter(cycle => cycle.status === 'active' || !snapshotted.has(`${cycle.month}|${cycle.game_id}`))
      .map(cycle => cycle.game_id))];
    const gameIds = [...new Set([
      ...cycleGameIds,
      ...rankingSnapshots.map(row => row.game_id),
      ...cycleEvents.flatMap(event => event.previous_game_id ? [event.previous_game_id] : []),
    ])];

    const [gamesRes, liveProgressRes, favoritesRes, notesRes] = await Promise.all([
      whenIds(gameIds, () => client.from('games').select('*').in('id', gameIds)),
      whenIds(liveGameIds, () => client.from('game_progress').select('game_id, user_id, status, rating, rating_details').in('game_id', liveGameIds)),
      whenIds(cycleGameIds, () => client.from('favorite_games').select('user_id, game_id').in('game_id', cycleGameIds)),
      whenViewer(userId, viewerId => whenIds(liveGameIds, () => client.from('game_notes').select('id, game_id, user_id').eq('user_id', viewerId).in('game_id', liveGameIds))),
    ]);

    const gotyCategories = rowsOf(gotyCategoriesRes);
    const votes: RetrospectiveVoteRow[] = rowsOf(votesRes).flatMap(row => isVoteChoice(row.choice)
      ? [{ user_id: row.user_id, game_id: row.game_id, vote_month: row.vote_month, choice: row.choice, reason: voteReason(row.reason) }]
      : []);

    return {
      year,
      viewerUserId: userId,
      availableYears: yearsFromMonths(rowsOf(monthsRes)),
      cycles,
      games: gameRowsAsDomain(rowsOf(gamesRes)),
      profiles: rowsOf(profilesRes) as Profile[],
      progressSnapshots,
      liveProgress: rowsOf(liveProgressRes).map(progressRow),
      rankingSnapshots,
      votes,
      comments: rowsOf(commentsRes),
      reactions: rowsOf(reactionsRes),
      cycleEvents,
      rewards: rowsOf(rewardsRes),
      favorites: rowsOf(favoritesRes),
      gotyCategories: gotyCategories.length || year !== GOTY_2026_EDITION_YEAR
        ? gotyCategories
        : GOTY_2026_PERSONAL_CATEGORIES.map(category => ({ id: category.id, name: category.name, display_order: category.display_order })),
      gotyPicks: rowsOf(gotyPicksRes),
      noteSnapshots: rowsOf(noteSnapshotsRes).filter(row => row.user_id === userId),
      notes: rowsOf(notesRes).filter(row => row.user_id === userId),
      rewardGrants: rowsOf(grantsRes).filter(row => row.user_id === userId),
    };
  }
}
