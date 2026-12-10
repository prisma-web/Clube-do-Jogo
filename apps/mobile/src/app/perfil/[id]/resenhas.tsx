import { useLocalSearchParams } from 'expo-router';
import { ProfileReviewsScreen } from '@/areas/profile';

export default function PerfilIdResenhasRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfileReviewsScreen profileId={id} />;
}
