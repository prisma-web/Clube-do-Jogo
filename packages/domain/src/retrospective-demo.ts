import { demoGames, demoProfiles } from './demo';
import { GOTY_2026_PERSONAL_CATEGORIES } from './goty-data-2026';
import { DEMO_RETROSPECTIVE_YEAR } from './retrospective-feature';
import type {
  RetrospectiveCommentRow,
  RetrospectiveDatasetInput,
  RetrospectiveProgressRow,
  RetrospectiveRankingSnapshotRow,
  RetrospectiveReactionRow,
  RetrospectiveVoteRow,
} from './retrospective';
import type { ProgressStatus, RatingDetails, VoteChoice, VoteReason } from './types';

const DEMO_SELF_ID = 'demo-user';
const members = ['self', 'bia', 'caio', 'luiza', 'leo'] as const;
type DemoMember = typeof members[number];

type DemoProgress = [ProgressStatus, number | null, RatingDetails?];

interface DemoCycle {
  month: string;
  gameId: string;
  status: 'active' | 'closed';
  snapshotted: boolean;
  progress: Record<DemoMember, DemoProgress>;
  comments: Partial<Record<DemoMember, number>>;
  reactions: string[];
}

const demoCycles: DemoCycle[] = [
  {
    month: '2026-07',
    gameId: 'celeste',
    status: 'closed',
    snapshotted: false,
    progress: {
      self: ['finished', 9],
      bia: ['finished', 8],
      caio: ['finished', 10],
      luiza: ['started', null],
      leo: ['not_started', null],
    },
    comments: { self: 1, bia: 2, caio: 1 },
    reactions: ['🔥', '🔥', '💜'],
  },
  {
    month: '2026-08',
    gameId: 'outer-wilds',
    status: 'closed',
    snapshotted: true,
    progress: {
      self: ['finished', 10, { graphics: 9, gameplay: 9, story: 10, music: 10, fun: 10 }],
      bia: ['finished', 9, { graphics: 8, gameplay: 8, story: 10, music: 9, fun: 9 }],
      caio: ['started', null],
      luiza: ['finished', 10, { graphics: 9, gameplay: 10, story: 10, music: 10, fun: 10 }],
      leo: ['finished', 7],
    },
    comments: { self: 2, bia: 1, luiza: 3, leo: 1 },
    reactions: ['🌌', '🌌', '🌌', '😭', '🔥'],
  },
  {
    month: '2026-09',
    gameId: 'hades',
    status: 'closed',
    snapshotted: true,
    progress: {
      self: ['finished', 8, { graphics: 9, gameplay: 10, story: 7, music: 9, fun: 9 }],
      bia: ['finished', 9],
      caio: ['finished', 6],
      luiza: ['finished', 9, { graphics: 10, gameplay: 9, story: 8, music: 10, fun: 9 }],
      leo: ['finished', 4],
    },
    comments: { self: 3, bia: 2, caio: 3, luiza: 2, leo: 2 },
    reactions: ['🔥', '🔥', '🔥', '🛡️', '👏', '👏', '💜'],
  },
  {
    month: '2026-10',
    gameId: 'hollow-knight',
    status: 'closed',
    snapshotted: true,
    progress: {
      self: ['started', null],
      bia: ['finished', 9, { graphics: 9, gameplay: 9, story: 8, music: 10, fun: 8 }],
      caio: ['finished', 10],
      luiza: ['started', null],
      leo: ['started', null],
    },
    comments: { bia: 1, caio: 2, leo: 1 },
    reactions: ['🦋', '😵'],
  },
  {
    month: '2026-11',
    gameId: 'balatro',
    status: 'active',
    snapshotted: false,
    progress: {
      self: ['finished', 9],
      bia: ['started', null],
      caio: ['not_started', null],
      luiza: ['started', null],
      leo: ['finished', 8, { graphics: 7, gameplay: 10, story: 3, music: 9, fun: 10 }],
    },
    comments: { self: 1, leo: 2 },
    reactions: ['🃏', '🃏'],
  },
];

type DemoVote = [DemoMember, VoteChoice, VoteReason?];

const demoVotes: Array<{ month: string; gameId: string; votes: DemoVote[] }> = [
  { month: '2026-07', gameId: 'celeste', votes: [['self', 'would_play'], ['bia', 'would_play'], ['caio', 'would_play']] },
  { month: '2026-07', gameId: 'tunic', votes: [['luiza', 'would_play'], ['leo', 'would_play']] },
  { month: '2026-08', gameId: 'outer-wilds', votes: [['self', 'would_play'], ['bia', 'would_play'], ['luiza', 'would_play'], ['leo', 'would_not_play', 'cannot_run']] },
  { month: '2026-08', gameId: 'inscryption', votes: [['caio', 'would_play'], ['self', 'would_not_play', 'other']] },
  { month: '2026-09', gameId: 'dredge', votes: [['bia', 'would_play'], ['caio', 'would_play'], ['leo', 'would_play'], ['self', 'would_not_play', 'played_before']] },
  { month: '2026-09', gameId: 'hades', votes: [['self', 'would_play'], ['luiza', 'would_play'], ['caio', 'would_not_play', 'played_before']] },
  { month: '2026-10', gameId: 'hollow-knight', votes: [['self', 'would_play'], ['bia', 'would_play'], ['caio', 'would_play'], ['luiza', 'would_play'], ['leo', 'would_not_play', 'too_expensive']] },
  { month: '2026-10', gameId: 'sea-of-stars', votes: [['bia', 'would_play'], ['leo', 'would_play']] },
  { month: '2026-11', gameId: 'balatro', votes: [['self', 'would_play'], ['bia', 'would_play'], ['caio', 'neutral'], ['luiza', 'would_play'], ['leo', 'neutral']] },
  { month: '2026-11', gameId: 'animal-well', votes: [['caio', 'would_play'], ['luiza', 'neutral']] },
  { month: '2026-12', gameId: 'gris', votes: [['self', 'neutral'], ['bia', 'would_play']] },
];

const demoFavorites: Array<[DemoMember, string]> = [
  ['self', 'outer-wilds'],
  ['self', 'balatro'],
  ['bia', 'hollow-knight'],
  ['luiza', 'outer-wilds'],
  ['caio', 'celeste'],
  ['leo', 'balatro'],
];

const demoGotyPicks: Array<[DemoMember, string, string]> = [
  ['self', 'personal2026:meu-goty', 'outer-wilds'],
  ['self', 'personal2026:melhor-narrativa', 'hades'],
  ['bia', 'personal2026:meu-goty', 'hollow-knight'],
  ['luiza', 'personal2026:meu-goty', 'outer-wilds'],
];

function rankingRows(idOf: (member: DemoMember) => string): RetrospectiveRankingSnapshotRow[] {
  const cycleMonths = new Set(demoCycles.map(cycle => cycle.month));
  const byMonth = new Map<string, RetrospectiveRankingSnapshotRow[]>();
  for (const entry of demoVotes) {
    if (!cycleMonths.has(entry.month)) continue;
    const idsOf = (choice: VoteChoice) => entry.votes.filter(vote => vote[1] === choice).map(vote => idOf(vote[0]));
    const rows = byMonth.get(entry.month) ?? [];
    rows.push({
      target_month: entry.month,
      game_id: entry.gameId,
      position: 0,
      vote_count: entry.votes.length,
      voter_ids: entry.votes.map(vote => idOf(vote[0])),
      would_play_count: idsOf('would_play').length,
      neutral_count: idsOf('neutral').length,
      would_not_play_count: idsOf('would_not_play').length,
      would_play_user_ids: idsOf('would_play'),
      neutral_user_ids: idsOf('neutral'),
      would_not_play_user_ids: idsOf('would_not_play'),
    });
    byMonth.set(entry.month, rows);
  }
  return [...byMonth.values()].flatMap(rows => rows
    .sort((left, right) => right.would_play_count - left.would_play_count || left.game_id.localeCompare(right.game_id))
    .map((row, index) => ({ ...row, position: index + 1 })));
}

function demoPrivateRows(viewerUserId: string): Pick<RetrospectiveDatasetInput, 'noteSnapshots' | 'notes' | 'rewardGrants'> {
  return {
    noteSnapshots: [
      { note_id: 'demo-retro-note-ow-1', user_id: viewerUserId, game_id: 'outer-wilds', cycle_month: '2026-08' },
      { note_id: 'demo-retro-note-ow-2', user_id: viewerUserId, game_id: 'outer-wilds', cycle_month: '2026-08' },
      { note_id: 'demo-retro-note-hades-1', user_id: viewerUserId, game_id: 'hades', cycle_month: '2026-09' },
    ],
    notes: [
      { id: 'demo-retro-note-celeste-1', user_id: viewerUserId, game_id: 'celeste' },
      { id: 'demo-retro-note-balatro-1', user_id: viewerUserId, game_id: 'balatro' },
      { id: 'demo-retro-note-balatro-2', user_id: viewerUserId, game_id: 'balatro' },
    ],
    rewardGrants: [
      { reward_id: 'demo-retro-reward-ori', user_id: viewerUserId, granted_at: '2026-07-31T23:00:00.000Z' },
      { reward_id: 'demo-retro-reward-cosmic', user_id: viewerUserId, granted_at: '2026-08-31T23:00:00.000Z' },
    ],
  };
}

type DemoComment = RetrospectiveCommentRow & { id: string };
type DemoRetrospectiveInput = Omit<RetrospectiveDatasetInput, 'comments'> & { comments: readonly DemoComment[] };

export function createDemoRetrospectiveInput(year: number, viewerUserId: string | null): DemoRetrospectiveInput {
  const selfId = viewerUserId === null || demoProfiles.some(profile => profile.id === viewerUserId) ? DEMO_SELF_ID : viewerUserId;
  const idOf = (member: DemoMember) => member === 'self' ? selfId : member;
  const profiles = demoProfiles.map(profile => profile.id === DEMO_SELF_ID ? { ...profile, id: selfId } : { ...profile });
  const base: DemoRetrospectiveInput = {
    year,
    viewerUserId,
    availableYears: [DEMO_RETROSPECTIVE_YEAR],
    cycles: [],
    games: demoGames.map(game => ({ ...game })),
    profiles,
    progressSnapshots: [],
    liveProgress: [],
    rankingSnapshots: [],
    votes: [],
    comments: [],
    reactions: [],
    cycleEvents: [],
    rewards: [],
    favorites: [],
    gotyCategories: [],
    gotyPicks: [],
    noteSnapshots: [],
    notes: [],
    rewardGrants: [],
  };
  if (year !== DEMO_RETROSPECTIVE_YEAR) return base;

  const progressOf = (cycle: DemoCycle): RetrospectiveProgressRow[] => members.map(member => {
    const [status, rating, details] = cycle.progress[member];
    return { user_id: idOf(member), game_id: cycle.gameId, status, rating, rating_details: details ?? null };
  });
  const comments: DemoComment[] = demoCycles.flatMap(cycle => members.flatMap(member =>
    Array.from({ length: cycle.comments[member] ?? 0 }, (_, index) => ({
      id: `demo-retro-comment:${cycle.month}:${member}:${index}`,
      user_id: idOf(member),
      game_id: cycle.gameId,
      club_month: cycle.month,
    }))));
  const reactions: RetrospectiveReactionRow[] = demoCycles.flatMap(cycle => {
    const cycleComments = comments.filter(comment => comment.club_month === cycle.month);
    return cycle.reactions.map((emoji, index) => ({
      comment_id: cycleComments[index % cycleComments.length].id,
      user_id: idOf(members[index % members.length]),
      game_id: cycle.gameId,
      club_month: cycle.month,
      emoji,
    }));
  });
  const votes: RetrospectiveVoteRow[] = demoVotes.flatMap(entry => entry.votes.map(([member, choice, reason]) => ({
    user_id: idOf(member),
    game_id: entry.gameId,
    vote_month: entry.month,
    choice,
    reason: reason ?? null,
  })));

  return {
    ...base,
    cycles: demoCycles.map(cycle => ({
      month: cycle.month,
      game_id: cycle.gameId,
      status: cycle.status,
      started_at: `${cycle.month}-01T12:00:00.000Z`,
      closed_at: cycle.status === 'closed' ? `${cycle.month}-28T23:00:00.000Z` : null,
    })),
    progressSnapshots: demoCycles
      .filter(cycle => cycle.snapshotted)
      .flatMap(cycle => progressOf(cycle).map(row => ({ ...row, cycle_month: cycle.month }))),
    liveProgress: demoCycles.filter(cycle => !cycle.snapshotted).flatMap(progressOf),
    rankingSnapshots: rankingRows(idOf),
    votes,
    comments,
    reactions,
    cycleEvents: [{
      cycle_month: '2026-09',
      action: 'game_changed',
      game_id: 'hades',
      previous_game_id: 'dredge',
      reverted_at: null,
      created_at: '2026-09-02T15:00:00.000Z',
    }],
    rewards: [
      { id: 'demo-retro-reward-ori', club_month: '2026-07', code: '2026-07-theme-luminous-grove', name: 'Bosque Luminoso', description: 'Tema desbloqueado por quem zerou o ciclo de julho.', theme_id: 'luminous-grove' },
      { id: 'demo-retro-reward-cosmic', club_month: '2026-08', code: '2026-08-theme-cosmic-campfire', name: 'Fogueira Cósmica', description: 'Tema desbloqueado por quem zerou o ciclo de agosto.', theme_id: 'cosmic-campfire' },
    ],
    favorites: demoFavorites.map(([member, gameId]) => ({ user_id: idOf(member), game_id: gameId })),
    gotyCategories: GOTY_2026_PERSONAL_CATEGORIES.map(category => ({ id: category.id, name: category.name, display_order: category.display_order })),
    gotyPicks: demoGotyPicks.map(([member, categoryId, gameId]) => {
      const game = demoGames.find(item => item.id === gameId);
      return { user_id: idOf(member), category_id: categoryId, game_id: game?.id ?? null, game_title: game?.title ?? gameId, game_image_url: game?.image_url ?? null };
    }),
    ...(viewerUserId === null ? {} : demoPrivateRows(viewerUserId)),
  };
}
