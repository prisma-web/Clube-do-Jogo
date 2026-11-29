import type { Metadata } from 'next';
import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';
import { RetrospectiveExperience } from '@/components/retrospective/retrospective-experience';

function parseYear(value: string): number {
  const year = Number(value);
  return /^\d{4}$/.test(value) && Number.isInteger(year) ? year : DEMO_RETROSPECTIVE_YEAR;
}

export async function generateMetadata({ params }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  const { year } = await params;
  return {
    title: `Retrospectiva ${parseYear(year)}`,
    description: 'O Mapa-Múndi do Clube do Jogo: a jornada do clube e de cada membro, ciclo a ciclo.',
  };
}

export default async function RetrospectiveYearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  return <RetrospectiveExperience key={year} initialYear={parseYear(year)} />;
}
