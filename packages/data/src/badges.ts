import {
  computeClubBadges,
  createDemoClubBadgeInput,
  type ClubBadgeCommentRow,
  type ClubBadgeCycleRow,
  type ClubBadgeInput,
  type ClubBadgeReactionRow,
  type ClubBadgesByMember,
  type ProgressStatus,
} from '@clube-do-jogo/domain';
import { DataError, withDataErrors } from './errors';
import type { DataSupabaseClient } from './supabase';

export interface ClubBadgesQuery {
  isDemo: boolean;
}

type Rows<T> = { data: T[] | null; error: unknown };

const PAGE_SIZE = 1000;

function rowsOf<T>(response: Rows<T>): T[] {
  if (response.error) throw response.error;
  return response.data ?? [];
}

async function everyPage<T>(page: (from: number, to: number) => PromiseLike<Rows<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const batch = rowsOf(await page(from, from + PAGE_SIZE - 1));
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

function progressStatus(value: string): ProgressStatus {
  return value === 'finished' || value === 'started' ? value : 'not_started';
}

async function liveInput(client: DataSupabaseClient): Promise<ClubBadgeInput> {
  const cyclesRes = await client.from('club_months').select('month, game_id, status, started_at, closed_at').order('month', { ascending: true });
  const cycles: ClubBadgeCycleRow[] = rowsOf(cyclesRes).map(row => ({
    month: row.month,
    game_id: row.game_id,
    status: row.status === 'active' ? 'active' : 'closed',
    started_at: row.started_at,
    closed_at: row.closed_at,
  }));
  if (!cycles.length) return { cycles, games: [], progressSnapshots: [], liveProgress: [], comments: [], reactions: [] };
  const closedMonths = cycles.filter(cycle => cycle.status === 'closed').map(cycle => cycle.month);
  const gameIds = [...new Set(cycles.map(cycle => cycle.game_id))];

  const [gamesRes, snapshotsRes, comments, reactions] = await Promise.all([
    client.from('games').select('id, title, image_url').in('id', gameIds),
    client.from('cycle_progress_snapshots').select('cycle_month, game_id, user_id, status, finished_at'),
    closedMonths.length
      ? everyPage<ClubBadgeCommentRow>((from, to) => client.from('club_comments')
        .select('id, user_id, game_id, club_month, created_at')
        .in('club_month', closedMonths)
        .order('id', { ascending: true })
        .range(from, to))
      : Promise.resolve([]),
    closedMonths.length
      ? everyPage<ClubBadgeReactionRow & { id: string }>((from, to) => client.from('comment_reactions')
        .select('id, comment_id, user_id, club_month')
        .in('club_month', closedMonths)
        .order('id', { ascending: true })
        .range(from, to))
      : Promise.resolve([]),
  ]);

  const progressSnapshots = rowsOf(snapshotsRes).map(row => ({ ...row, status: progressStatus(row.status) }));
  const snapshotted = new Set(progressSnapshots.map(row => `${row.cycle_month}|${row.game_id}`));
  const liveGameIds = [...new Set(cycles
    .filter(cycle => cycle.status === 'active' || !snapshotted.has(`${cycle.month}|${cycle.game_id}`))
    .map(cycle => cycle.game_id))];
  const liveRes = liveGameIds.length
    ? await client.from('game_progress').select('game_id, user_id, status, finished_at').in('game_id', liveGameIds)
    : { data: [], error: null };

  return {
    cycles,
    games: rowsOf(gamesRes),
    progressSnapshots,
    liveProgress: rowsOf(liveRes).map(row => ({ ...row, status: progressStatus(row.status) })),
    comments,
    reactions: reactions.map(({ comment_id, user_id, club_month }) => ({ comment_id, user_id, club_month })),
  };
}

export async function readClubBadges(supabase: DataSupabaseClient | null, { isDemo }: ClubBadgesQuery): Promise<ClubBadgesByMember> {
  if (isDemo) return computeClubBadges(createDemoClubBadgeInput());
  return withDataErrors('ler selos', 'Não foi possível carregar os selos do clube.', async () => {
    if (!supabase) throw new DataError('ler selos', 'Configure o Supabase para carregar os selos.');
    return computeClubBadges(await liveInput(supabase));
  });
}
