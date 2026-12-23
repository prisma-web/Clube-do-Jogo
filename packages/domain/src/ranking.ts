import type { Game, Profile, RankingFormula, RankingItem, VoteChoice, VoteParticipant } from './types';
import type { RetrospectiveVoteEra } from './retrospective';

export const voteChoices: readonly VoteChoice[] = ['would_not_play', 'neutral', 'would_play'];

export const voteChoicesByEra: Readonly<Record<RetrospectiveVoteEra, readonly VoteChoice[]>> = {
  legacy: ['would_play'],
  binary: voteChoices.filter(choice => choice !== 'neutral'),
  ternary: voteChoices,
};

export function isVoteChoice(value: unknown): value is VoteChoice {
  return voteChoices.includes(value as VoteChoice);
}

export function byChoice<T>(build: (choice: VoteChoice) => T): Record<VoteChoice, T> {
  return { would_play: build('would_play'), neutral: build('neutral'), would_not_play: build('would_not_play') };
}

export function emptyChoiceProfiles(): Record<VoteChoice, VoteParticipant[]> {
  return byChoice(() => []);
}

export function countChoices(profiles: Record<VoteChoice, readonly unknown[]>): Record<VoteChoice, number> {
  return byChoice(choice => profiles[choice].length);
}

export function choiceParticipants(profiles: Record<VoteChoice, VoteParticipant[]>): VoteParticipant[] {
  return voteChoices.flatMap(choice => profiles[choice]);
}

export function rankingVoters(item: Pick<RankingItem, 'voters' | 'choiceProfiles'>): Profile[] {
  return item.voters ?? choiceParticipants(item.choiceProfiles);
}

export function moveParticipant(
  profiles: Record<VoteChoice, VoteParticipant[]>,
  participant: VoteParticipant,
  choice: VoteChoice | null,
): Record<VoteChoice, VoteParticipant[]> {
  const next = byChoice(option => profiles[option].filter(person => person.id !== participant.id));
  if (choice) {
    const kept = choice === 'would_not_play' ? participant : { ...participant, reason: null, reasonText: null };
    next[choice] = [...next[choice], kept];
  }
  return next;
}

export function legacyPlaytimePoints(hours: number | null): number {
  if (hours === null || Number.isNaN(hours) || hours < 8) return 1;
  if (hours <= 15) return 3;
  if (hours <= 20) return 2;
  return 1;
}

type ScoredGame = Pick<Game, 'duration_hours' | 'average_rating'>;

export function legacyRankingScore(game: ScoredGame, votes: number, completed: number): number {
  const playtime = legacyPlaytimePoints(Number(game.duration_hours));
  const rating = Number(game.average_rating ?? 50) / 100;
  const penalty = completed > 0 ? completed * 2 : 1;
  return Math.round(((votes * 2 * playtime * rating) / penalty) * 10) / 10;
}

export function preferenceRankingScore(counts: Record<VoteChoice, number>): number {
  return counts.would_play - counts.would_not_play;
}

export function rankingScore(
  formula: RankingFormula,
  game: ScoredGame,
  counts: Record<VoteChoice, number>,
  completed: number,
): number {
  return formula === 'legacy'
    ? legacyRankingScore(game, counts.would_play + counts.would_not_play, completed)
    : preferenceRankingScore(counts);
}

export function applyMyVote(
  item: RankingItem,
  me: VoteParticipant,
  choice: VoteChoice | null,
  formula: RankingFormula,
): RankingItem {
  const choiceProfiles = moveParticipant(item.choiceProfiles, me, choice);
  const choiceCounts = countChoices(choiceProfiles);
  const negative = choice === 'would_not_play';
  return {
    ...item,
    choiceProfiles,
    choiceCounts,
    myChoice: choice,
    myReason: negative ? me.reason ?? null : null,
    myReasonText: negative ? me.reasonText ?? null : null,
    votesCount: choiceCounts.would_play + choiceCounts.neutral + choiceCounts.would_not_play,
    totalPoints: rankingScore(formula, item.game, choiceCounts, item.completedCount),
    legacyTotalPoints: rankingScore('legacy', item.game, choiceCounts, item.completedCount),
    votedByMe: choice !== null,
  };
}

export function compareRankingItems<T extends Pick<RankingItem, 'totalPoints' | 'choiceCounts'> & { game: Pick<Game, 'title'> }>(a: T, b: T): number {
  return b.totalPoints - a.totalPoints
    || b.choiceCounts.would_play - a.choiceCounts.would_play
    || a.choiceCounts.would_not_play - b.choiceCounts.would_not_play
    || a.game.title.localeCompare(b.game.title, 'pt-BR');
}

export interface OptimisticVote {
  gameId: string;
  choice: VoteChoice | null;
  game?: Game;
  addedAt?: string;
}

export function unvotedRankingItem(game: Game, addedAt: string): RankingItem {
  const choiceProfiles = emptyChoiceProfiles();
  return {
    game,
    addedAt,
    choiceCounts: countChoices(choiceProfiles),
    choiceProfiles,
    myChoice: null,
    myReason: null,
    myReasonText: null,
    votesCount: 0,
    completedCount: 0,
    playtimePoints: legacyPlaytimePoints(game.duration_hours),
    ratingMultiplier: Number(game.average_rating ?? 50) / 100,
    totalPoints: 0,
    legacyTotalPoints: 0,
    votedByMe: false,
    completedByMe: false,
    inBacklog: false,
  };
}

export function optimisticRanking(
  items: readonly RankingItem[],
  vote: OptimisticVote,
  me: VoteParticipant,
  formula: RankingFormula,
  { keepEmpty = false }: { keepEmpty?: boolean } = {},
): RankingItem[] {
  const exists = items.some(item => item.game.id === vote.gameId);
  const next = items.map(item => item.game.id === vote.gameId ? applyMyVote(item, me, vote.choice, formula) : item);
  if (!exists && vote.choice && vote.game?.id === vote.gameId) {
    next.push(applyMyVote(unvotedRankingItem(vote.game, vote.addedAt ?? ''), me, vote.choice, formula));
  }
  return next
    .filter(item => keepEmpty || item.game.id !== vote.gameId || item.votesCount > 0)
    .sort(compareRankingItems);
}

export function revertVote(
  items: readonly RankingItem[],
  gameId: string,
  previous: RankingItem | undefined,
): RankingItem[] {
  const others = items.filter(item => item.game.id !== gameId);
  return (previous ? [...others, previous] : others).sort(compareRankingItems);
}

export function isNewVote(
  previous: readonly Pick<RankingItem, 'game' | 'myChoice'>[] | undefined,
  vote: Pick<OptimisticVote, 'gameId' | 'choice'>,
): boolean {
  if (!vote.choice) return false;
  return !previous?.find(item => item.game.id === vote.gameId)?.myChoice;
}

export function rankingLeaderId(items: readonly RankingItem[]): string | null {
  return [...items].sort(compareRankingItems)[0]?.game.id ?? null;
}
