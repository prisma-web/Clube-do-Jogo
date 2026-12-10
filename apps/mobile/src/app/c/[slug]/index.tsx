import { useLocalSearchParams } from 'expo-router';
import { ClubPage } from '@/areas/club/ClubPage';

export default function ClubRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubPage slug={slug} back />;
}
