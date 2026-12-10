import { useLocalSearchParams } from 'expo-router';
import { parseRetrospectiveYear } from '@clube-do-jogo/domain';
import { RetrospectiveEntry } from '@/areas/retrospective/RetrospectiveRoutes';

export default function RetrospectivaYearRoute() {
  const { year } = useLocalSearchParams<{ year: string }>();
  const parsed = parseRetrospectiveYear(year);
  return <RetrospectiveEntry key={parsed} year={parsed} />;
}
