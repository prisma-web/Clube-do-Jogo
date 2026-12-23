import {
  computeClubBadges,
  type ClubBadgeCommentRow,
  type ClubBadgeCycleRow,
  type ClubBadgeGame,
  type ClubBadgeInput,
  type ClubBadgeProgressRow,
  type ClubBadgeProgressSnapshotRow,
  type ClubBadgeReactionRow,
  type ClubBadgesByMember,
  type ProgressStatus,
} from '@clube-do-jogo/domain';
import { createDemoClubBadgeInput } from '@clube-do-jogo/domain/demo';
import { CLUB_REQUIRED_MESSAGE } from './club-scope';
import { playedCycleRows, readActiveMemberIds } from './clubs';
import { DataError, isAbsentFunction, withDataErrors } from './errors';
import type { DatabasePort } from './port';

export interface ClubBadgesQuery {
  isDemo: boolean;
  clubId: string | null;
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

type StoredStatus<T extends { status: ProgressStatus }> = Omit<T, 'status'> & { status: string };

interface ClubBadgeInputRow {
  cycles: ClubBadgeCycleRow[];
  games: ClubBadgeGame[];
  progressSnapshots: StoredStatus<ClubBadgeProgressSnapshotRow>[];
  liveProgress: StoredStatus<ClubBadgeProgressRow>[];
  comments: ClubBadgeCommentRow[];
  reactions: ClubBadgeReactionRow[];
}

async function serverInput(client: DatabasePort, clubId: string): Promise<ClubBadgeInput | null> {
  const { data, error } = await client.rpc('club_badge_input', { target_club: clubId });
  if (isAbsentFunction(error)) return null;
  if (error) throw error;
  const input = data as unknown as ClubBadgeInputRow;
  return {
    ...input,
    progressSnapshots: input.progressSnapshots.map(row => ({ ...row, status: progressStatus(row.status) })),
    liveProgress: input.liveProgress.map(row => ({ ...row, status: progressStatus(row.status) })),
  };
}

async function liveInput(client: DatabasePort, clubId: string): Promise<ClubBadgeInput> {
  const [cyclesRes, memberIds] = await Promise.all([
    client.from('club_cycles').select('month, game_id, status, started_at, closed_at').eq('club_id', clubId).order('month', { ascending: true }),
    readActiveMemberIds(client, clubId),
  ]);
  const cycles: ClubBadgeCycleRow[] = playedCycleRows(rowsOf(cyclesRes));
  if (!cycles.length) return { cycles, games: [], progressSnapshots: [], liveProgress: [], comments: [], reactions: [] };
  const closedMonths = cycles.filter(cycle => cycle.status === 'closed').map(cycle => cycle.month);
  const gameIds = [...new Set(cycles.map(cycle => cycle.game_id))];

  const [gamesRes, snapshotRows, comments, reactions] = await Promise.all([
    client.from('games').select('id, title, image_url').in('id', gameIds),
    everyPage<Omit<ClubBadgeProgressSnapshotRow, 'status'> & { id: string; status: string }>((from, to) => client.from('cycle_progress_snapshots')
      .select('id, cycle_month, game_id, user_id, status, finished_at')
      .eq('club_id', clubId)
      .order('id', { ascending: true })
      .range(from, to)),
    closedMonths.length
      ? everyPage<ClubBadgeCommentRow>((from, to) => client.from('club_comments')
        .select('id, user_id, game_id, club_month, created_at')
        .eq('club_id', clubId)
        .in('club_month', closedMonths)
        .order('id', { ascending: true })
        .range(from, to))
      : Promise.resolve([]),
    closedMonths.length
      ? everyPage<ClubBadgeReactionRow & { id: string }>((from, to) => client.from('comment_reactions')
        .select('id, comment_id, user_id, club_month')
        .eq('club_id', clubId)
        .in('club_month', closedMonths)
        .order('id', { ascending: true })
        .range(from, to))
      : Promise.resolve([]),
  ]);

  const progressSnapshots = snapshotRows.map(({ cycle_month, game_id, user_id, status, finished_at }) => ({
    cycle_month,
    game_id,
    user_id,
    status: progressStatus(status),
    finished_at,
  }));
  const snapshotted = new Set(progressSnapshots.map(row => `${row.cycle_month}|${row.game_id}`));
  const liveGameIds = [...new Set(cycles
    .filter(cycle => cycle.status === 'active' || !snapshotted.has(`${cycle.month}|${cycle.game_id}`))
    .map(cycle => cycle.game_id))];
  const liveRows = liveGameIds.length && memberIds.length
    ? await everyPage<Omit<ClubBadgeProgressRow, 'status'> & { id: string; status: string }>((from, to) => client.from('game_progress')
      .select('id, game_id, user_id, status, finished_at')
      .in('game_id', liveGameIds)
      .in('user_id', memberIds)
      .order('id', { ascending: true })
      .range(from, to))
    : [];

  return {
    cycles,
    games: rowsOf(gamesRes),
    progressSnapshots,
    liveProgress: liveRows.map(({ game_id, user_id, status, finished_at }) => ({
      game_id,
      user_id,
      status: progressStatus(status),
      finished_at,
    })),
    comments,
    reactions: reactions.map(({ comment_id, user_id, club_month }) => ({ comment_id, user_id, club_month })),
  };
}

export async function readClubBadges(supabase: DatabasePort | null, { isDemo, clubId }: ClubBadgesQuery): Promise<ClubBadgesByMember> {
  if (isDemo) return computeClubBadges(createDemoClubBadgeInput());
  return withDataErrors('ler selos', 'Não foi possível carregar os selos do clube.', async () => {
    if (!supabase) throw new DataError('ler selos', 'Configure o Supabase para carregar os selos.');
    if (!clubId) throw new DataError('ler selos', CLUB_REQUIRED_MESSAGE);
    return computeClubBadges((await serverInput(supabase, clubId)) ?? await liveInput(supabase, clubId));
  });
}
