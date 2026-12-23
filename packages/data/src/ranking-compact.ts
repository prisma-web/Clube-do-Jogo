import type { Game, Profile, VoteChoice, VoteParticipant, VoteReason } from '@clube-do-jogo/domain';

export type RankingRpcItem = {
  game: Omit<Game, 'description'>;
  added_at: string;
  would_play: VoteParticipant[];
  neutral?: VoteParticipant[];
  would_not_play: VoteParticipant[];
  would_play_count: number;
  neutral_count?: number;
  would_not_play_count: number;
  points: number;
  completed_count: number;
  completed_by_me: boolean;
  my_choice: VoteChoice | null;
  in_backlog: boolean;
  my_reason?: VoteReason | null;
  my_reason_text?: string | null;
  voters?: Profile[];
  vote_count?: number;
  playtime_points?: number;
  rating_multiplier?: number;
  legacy_total_points?: number;
};

export type RankingRpcResult = { mode: 'live' | 'snapshot'; items: RankingRpcItem[] };

type PersonIndex = number;
type RefusedVote = PersonIndex | [person: PersonIndex, reason: VoteReason | null, reasonText: string | null];

type FrozenFields = 'vote_count' | 'playtime_points' | 'rating_multiplier' | 'legacy_total_points';
type CompactItem = Pick<RankingRpcItem, 'game' | 'added_at' | 'completed_count' | 'completed_by_me' | 'in_backlog' | FrozenFields> & {
  counts: [wouldPlay: number, neutral: number, wouldNotPlay: number] | null;
  would_play: PersonIndex[] | null;
  neutral: PersonIndex[] | null;
  would_not_play: RefusedVote[] | null;
  voters?: PersonIndex[] | null;
};

export type CompactRanking = {
  mode: 'live' | 'snapshot';
  privacy: 'open' | 'hidden' | 'revealed';
  me: PersonIndex | null;
  people: Profile[];
  items: CompactItem[];
};

export function expandRanking({ mode, me, people, items }: CompactRanking): RankingRpcResult {
  const person = (index: PersonIndex) => people[index];
  return {
    mode,
    items: items.map(({ counts, would_play, neutral, would_not_play, voters, ...item }) => {
      const refused = (would_not_play ?? []).map(vote => (typeof vote === 'number' ? ([vote, null, null] as const) : vote));
      const mine = refused.find(([index]) => index === me);
      return {
        ...item,
        would_play: (would_play ?? []).map(person),
        neutral: (neutral ?? []).map(person),
        would_not_play: refused.map(([index, reason, reasonText]) => (reason || reasonText ? { ...people[index], reason, reasonText } : people[index])),
        would_play_count: counts ? counts[0] : would_play?.length ?? 0,
        neutral_count: counts ? counts[1] : neutral?.length ?? 0,
        would_not_play_count: counts ? counts[2] : refused.length,
        points: counts ? counts[0] - counts[2] : 0,
        my_choice: me === null ? null : would_play?.includes(me) ? 'would_play' : neutral?.includes(me) ? 'neutral' : mine ? 'would_not_play' : null,
        my_reason: mine?.[1] ?? null,
        my_reason_text: mine?.[2] ?? null,
        voters: voters?.map(person),
      };
    }),
  };
}
