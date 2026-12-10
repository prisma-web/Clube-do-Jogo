import { useLocalSearchParams } from 'expo-router';
import { CyclePage } from '@/areas/club/CyclePage';

export default function CycleRoute() {
  const { month } = useLocalSearchParams<{ month: string }>();
  return <CyclePage key={month} month={month} />;
}
