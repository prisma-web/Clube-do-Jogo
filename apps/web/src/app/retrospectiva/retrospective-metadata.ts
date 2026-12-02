import type { Metadata } from 'next';
import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';

export function retrospectiveYear(value: string | undefined): number {
  const year = Number(value);
  return value && /^\d{4}$/.test(value) && Number.isInteger(year) ? year : DEMO_RETROSPECTIVE_YEAR;
}

export function retrospectiveMetadata(year: number): Metadata {
  return {
    title: `Retrospectiva ${year}`,
    description: 'O Mapa-Múndi do Clube do Jogo: a jornada do clube e de cada membro, ciclo a ciclo.',
  };
}
