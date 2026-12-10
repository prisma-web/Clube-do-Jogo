import { useLocalSearchParams } from 'expo-router';
import { ModerationPage } from '@/areas/club-admin/ModerationPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugModeracaoRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <ModerationPage key={club.id} club={club} />}</ClubRoute>;
}
