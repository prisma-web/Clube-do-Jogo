import { useLocalSearchParams } from 'expo-router';
import { CyclePage } from '@/areas/club/CyclePage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CycleRoute() {
  const { slug, month } = useLocalSearchParams<{ slug: string; month: string }>();
  return <ClubRoute slug={slug}>{(club) => <CyclePage key={`${club.id}:${month}`} month={month} />}</ClubRoute>;
}
