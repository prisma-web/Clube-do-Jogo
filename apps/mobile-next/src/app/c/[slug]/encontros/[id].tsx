import { useLocalSearchParams } from 'expo-router';
import { MeetingPage } from '@/areas/club-admin/MeetingPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugEncontrosIdRoute() {
  const { slug, id } = useLocalSearchParams<{ slug: string; id: string }>();
  return <ClubRoute slug={slug}>{(club) => <MeetingPage key={`${club.id}:${id}`} club={club} meetingId={id ?? ''} />}</ClubRoute>;
}
