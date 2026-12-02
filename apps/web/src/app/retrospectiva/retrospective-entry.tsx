'use client';

import { useApp } from '@/components/app-provider';
import { RetrospectiveExperience } from '@/components/retrospective/retrospective-experience';
import { ClubRedirect } from '@/app/jogo-do-mes/club-redirect';

export function RetrospectiveEntry({ year }: { year: number }) {
  const { user } = useApp();
  if (user) return <ClubRedirect to={`retrospectiva/${year}`} />;
  return <RetrospectiveExperience key={year} initialYear={year} />;
}
