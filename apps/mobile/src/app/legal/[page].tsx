import { useLocalSearchParams } from 'expo-router';
import { LegalScreen } from '@/areas/auth/LegalScreen';

export default function LegalPageRoute() {
  const { page } = useLocalSearchParams<{ page: string }>();
  return <LegalScreen key={page} page={page} />;
}
