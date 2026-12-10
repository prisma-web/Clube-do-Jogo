import { useLocalSearchParams } from 'expo-router';
import { ClubSettingsPage } from '@/areas/club-admin/ClubSettingsPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugConfiguracoesRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <ClubSettingsPage key={club.id} club={club} />}</ClubRoute>;
}
