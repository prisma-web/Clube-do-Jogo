import { useLocalSearchParams } from 'expo-router';
import { ProfileDiaryScreen } from '@/areas/profile';

export default function PerfilIdDiarioRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfileDiaryScreen profileId={id} />;
}
