import { useLocalSearchParams } from 'expo-router';
import { parseRetrospectiveYear } from '@clube-do-jogo/domain';
import { ClubRetrospective } from '@/areas/retrospective/RetrospectiveRoutes';

export default function CSlugRetrospectivaYearRoute() {
  const { slug, year } = useLocalSearchParams<{ slug: string; year: string }>();
  const parsed = parseRetrospectiveYear(year);
  return <ClubRetrospective key={parsed} slug={slug} year={parsed} />;
}
