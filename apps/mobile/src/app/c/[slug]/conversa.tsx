import { useLocalSearchParams } from 'expo-router';
import { ConversationPage } from '@/areas/club/ConversationPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function ConversaRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <ConversationPage key={club.id} />}</ClubRoute>;
}
