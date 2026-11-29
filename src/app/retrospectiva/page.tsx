import type { Metadata } from 'next';
import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';
import { RetrospectiveExperience } from '@/components/retrospective/retrospective-experience';

export const metadata: Metadata = {
  title: 'Retrospectiva',
  description: 'O Mapa-Múndi do Clube do Jogo: a jornada do clube e de cada membro, ciclo a ciclo.',
};

export default function RetrospectivePage() {
  return <RetrospectiveExperience initialYear={DEMO_RETROSPECTIVE_YEAR} />;
}
