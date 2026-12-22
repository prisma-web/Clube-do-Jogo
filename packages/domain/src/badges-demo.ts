import type { ClubBadgeInput, ClubBadgeReactionRow } from './badges';
import { createDemoRetrospectiveInput } from './retrospective-demo';
import { DEMO_RETROSPECTIVE_YEAR } from './retrospective-feature';

const DEMO_SELF_ID = 'demo-user';

const finishOrder: Readonly<Record<string, readonly string[]>> = {
  '2026-07': ['caio', 'bia', DEMO_SELF_ID],
  '2026-08': [DEMO_SELF_ID, 'luiza', 'bia', 'leo'],
  '2026-09': ['luiza', DEMO_SELF_ID, 'bia', 'caio', 'leo'],
  '2026-10': ['bia', 'caio'],
  '2026-11': ['leo', DEMO_SELF_ID],
};

const topComments: ReadonlyArray<{ month: string; author: string; reactors: readonly string[] }> = [
  { month: '2026-07', author: 'bia', reactors: [DEMO_SELF_ID, 'caio'] },
  { month: '2026-08', author: 'luiza', reactors: [DEMO_SELF_ID, 'bia', 'leo', 'caio'] },
  { month: '2026-09', author: DEMO_SELF_ID, reactors: ['bia', 'caio', 'luiza'] },
  { month: '2026-10', author: 'caio', reactors: ['bia', 'leo'] },
];

function finishedAt(month: string, userId: string): string | null {
  const index = finishOrder[month]?.indexOf(userId) ?? -1;
  return index < 0 ? null : `${month}-${String(4 + index * 3).padStart(2, '0')}T20:00:00.000Z`;
}

export function createDemoClubBadgeInput(): ClubBadgeInput {
  const retrospective = createDemoRetrospectiveInput(DEMO_RETROSPECTIVE_YEAR, DEMO_SELF_ID);
  const comments = retrospective.comments.map((comment, index) => ({
    ...comment,
    created_at: `${comment.club_month}-${String(2 + (index % 20)).padStart(2, '0')}T18:00:00.000Z`,
  }));
  const reactions: ClubBadgeReactionRow[] = topComments.flatMap(entry => entry.reactors.map(userId => ({
    comment_id: `demo-retro-comment:${entry.month}:${entry.author === DEMO_SELF_ID ? 'self' : entry.author}:0`,
    user_id: userId,
    club_month: entry.month,
  })));
  return {
    cycles: retrospective.cycles,
    games: retrospective.games,
    progressSnapshots: retrospective.progressSnapshots.map(row => ({
      user_id: row.user_id,
      game_id: row.game_id,
      cycle_month: row.cycle_month,
      status: row.status,
      finished_at: row.status === 'finished' ? finishedAt(row.cycle_month, row.user_id) : null,
    })),
    liveProgress: retrospective.liveProgress.map(row => {
      const month = retrospective.cycles.find(cycle => cycle.game_id === row.game_id)?.month ?? '';
      return {
        user_id: row.user_id,
        game_id: row.game_id,
        status: row.status,
        finished_at: row.status === 'finished' ? finishedAt(month, row.user_id) : null,
      };
    }),
    comments,
    reactions,
  };
}
