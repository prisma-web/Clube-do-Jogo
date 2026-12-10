import { DEMO_RETROSPECTIVE_YEAR } from '@clube-do-jogo/domain';
import { RetrospectiveEntry } from '@/areas/retrospective/RetrospectiveRoutes';

export default function RetrospectivaIndexRoute() {
  return <RetrospectiveEntry year={DEMO_RETROSPECTIVE_YEAR} />;
}
