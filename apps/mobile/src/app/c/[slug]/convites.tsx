import { useLocalSearchParams } from 'expo-router';
import { InvitesPage } from '@/areas/club-admin/InvitesPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugConvitesRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <InvitesPage key={club.id} club={club} />}</ClubRoute>;
}
