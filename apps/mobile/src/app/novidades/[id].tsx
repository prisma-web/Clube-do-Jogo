import { useLocalSearchParams } from 'expo-router';
import { StaffPostPage } from '@/areas/home/StaffPostPage';

export default function NovidadesIdRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StaffPostPage id={id ?? ''} />;
}
