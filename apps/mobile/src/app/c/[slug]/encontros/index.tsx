import { useLocalSearchParams } from 'expo-router';
import { MeetingsPage } from '@/areas/club-admin/MeetingsPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugEncontrosIndexRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <MeetingsPage key={club.id} club={club} />}</ClubRoute>;
}
