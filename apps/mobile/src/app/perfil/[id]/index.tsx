import { useLocalSearchParams } from 'expo-router';
import { useApp } from '@/boot/app-provider';
import { ProfileScreen } from '@/areas/profile';

export default function PerfilIdIndexRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useApp();
  return <ProfileScreen profileId={id} own={id === userId} preview={null} />;
}
