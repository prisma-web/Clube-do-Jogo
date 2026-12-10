import type { Metadata } from 'next';
import { parseRetrospectiveYear } from '@clube-do-jogo/domain';

export const retrospectiveYear = parseRetrospectiveYear;

export function retrospectiveMetadata(year: number): Metadata {
  return {
    title: `Retrospectiva ${year}`,
    description: 'O Mapa-Múndi do Clube do Jogo: a jornada do clube e de cada membro, ciclo a ciclo.',
  };
}
