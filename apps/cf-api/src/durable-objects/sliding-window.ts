export type Rule = { limit: number; periodMs: number };

export const BUCKETS = {
  checkout: { limit: 5, periodMs: 60_000 },
  invite: { limit: 10, periodMs: 60_000 },
} as const satisfies Record<string, Rule>;

export type Bucket = keyof typeof BUCKETS;

export type Verdict = { allowed: boolean; retryAfterSeconds: number };

export function take(hits: readonly number[], rule: Rule, now: number): Verdict & { hits: number[] } {
  const recent = hits.filter((at) => now - at < rule.periodMs);
  if (recent.length >= rule.limit) {
    return { hits: recent, allowed: false, retryAfterSeconds: Math.ceil((recent[0] + rule.periodMs - now) / 1000) };
  }
  return { hits: [...recent, now], allowed: true, retryAfterSeconds: 0 };
}
