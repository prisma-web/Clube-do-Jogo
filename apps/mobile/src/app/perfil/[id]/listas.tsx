import { useLocalSearchParams } from 'expo-router';
import { ProfileListsScreen } from '@/areas/profile';

export default function PerfilIdListasRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfileListsScreen profileId={id} />;
}
