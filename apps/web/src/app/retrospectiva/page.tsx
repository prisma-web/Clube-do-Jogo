import type { Metadata } from 'next';
import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';
import { RetrospectiveEntry } from './retrospective-entry';
import { retrospectiveMetadata } from './retrospective-metadata';

export const metadata: Metadata = retrospectiveMetadata(DEMO_RETROSPECTIVE_YEAR);

export default function RetrospectivePage() {
  return <RetrospectiveEntry year={DEMO_RETROSPECTIVE_YEAR} />;
}
