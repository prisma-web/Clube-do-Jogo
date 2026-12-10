import { useLocalSearchParams } from 'expo-router';
import { ShopPage } from '@/areas/club-admin/ShopPage';
import { ClubRoute } from '@/areas/club-admin/pieces';

export default function CSlugLojaRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <ClubRoute slug={slug}>{(club) => <ShopPage key={club.id} club={club} />}</ClubRoute>;
}
