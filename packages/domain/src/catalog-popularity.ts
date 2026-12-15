export const POPULARITY_MAX = 100;

export interface PopularitySignals {
  sitelinks?: number | null;
}

export function catalogPopularity({ sitelinks }: PopularitySignals): number {
  const links = Number(sitelinks);
  return Number.isFinite(links) && links > 0 ? Math.min(POPULARITY_MAX, Math.round(links)) : 0;
}

export interface PopularityRanked {
  popularity?: number | null;
  priority?: number | null;
}

const score = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

export const morePopularFirst = (a: PopularityRanked, b: PopularityRanked) =>
  score(b.popularity) - score(a.popularity) || score(b.priority) - score(a.priority);

export const popularityOrderSql = (index: string) => `${index}.popularity DESC,${index}.priority DESC`;
