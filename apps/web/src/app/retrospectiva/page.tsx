import type { Metadata } from 'next';
import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';
import { ClubRedirect } from '@/app/jogo-do-mes/club-redirect';
import { retrospectiveMetadata } from './retrospective-metadata';

export const metadata: Metadata = retrospectiveMetadata(DEMO_RETROSPECTIVE_YEAR);

export default function RetrospectivePage() {
  return <ClubRedirect to={`retrospectiva/${DEMO_RETROSPECTIVE_YEAR}`} />;
}
