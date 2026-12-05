export interface QuickVotingRound {
  readonly key: string;
  readonly reviewed: ReadonlySet<string>;
}

export function quickVotingRound(key: string): QuickVotingRound {
  return { key, reviewed: new Set() };
}

export function roundForKey(round: QuickVotingRound, key: string): QuickVotingRound {
  return round.key === key ? round : quickVotingRound(key);
}

export function answerInRound(round: QuickVotingRound, gameId: string): QuickVotingRound {
  return round.reviewed.has(gameId) ? round : { ...round, reviewed: new Set([...round.reviewed, gameId]) };
}

export function undoInRound(round: QuickVotingRound, gameId: string): QuickVotingRound {
  if (!round.reviewed.has(gameId)) return round;
  const reviewed = new Set(round.reviewed);
  reviewed.delete(gameId);
  return { ...round, reviewed };
}

export function quickVotingPosition(round: QuickVotingRound, remaining: number): { position: number; total: number } {
  return { position: round.reviewed.size + 1, total: round.reviewed.size + remaining };
}
