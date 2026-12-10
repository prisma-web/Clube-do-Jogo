import { useLocalSearchParams } from 'expo-router';
import { ProfilePeopleScreen } from '@/areas/profile';

export default function PerfilIdSeguidoresRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfilePeopleScreen profileId={id} direction="followers" />;
}
