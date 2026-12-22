export const RETROSPECTIVE_FEATURE_YEAR = 2026;
export const DEMO_RETROSPECTIVE_YEAR = 2026;
export const RETROSPECTIVE_FEATURE_END_ISO = '2027-02-01T02:59:59.999Z';
export const RETROSPECTIVE_FEATURE_END_LABEL = '31 de janeiro de 2027';

export interface RetrospectiveAvailability {
  active: boolean;
  year: number;
  endsAt: string;
  endsLabel: string;
  daysRemaining: number;
}

const DAY_MS = 86_400_000;

export function getRetrospectiveAvailability(now: Date = new Date()): RetrospectiveAvailability {
  const endMs = Date.parse(RETROSPECTIVE_FEATURE_END_ISO);
  const active = now.getTime() <= endMs;
  return {
    active,
    year: RETROSPECTIVE_FEATURE_YEAR,
    endsAt: RETROSPECTIVE_FEATURE_END_ISO,
    endsLabel: RETROSPECTIVE_FEATURE_END_LABEL,
    daysRemaining: active ? Math.max(1, Math.ceil((endMs - now.getTime()) / DAY_MS)) : 0,
  };
}

export function retrospectiveHref(slug: string | null | undefined, year: number): string {
  return slug ? `/c/${slug}/retrospectiva/${year}` : `/retrospectiva/${year}`;
}
