export const themePriceCents = 300;
export const premiumPeriods = [1, 3, 6, 12] as const;
export function extendPremium(
  previousEnd: Date | null,
  months: number,
  now: Date,
) {
  if (!premiumPeriods.includes(months as 1))
    throw new Error("Invalid premium period");
  const start = previousEnd && previousEnd > now ? previousEnd : now;
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0),
  ).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return { start, end };
}
export function capabilities(
  premium: boolean,
  requestedVotes: number,
  freeMembers = 10,
) {
  return {
    maxMembers: premium ? 50 : freeMembers,
    maxVotes: Math.min(
      premium ? 10 : 3,
      Math.max(1, Math.trunc(requestedVotes)),
    ),
    adsDisabled: premium,
  };
}
