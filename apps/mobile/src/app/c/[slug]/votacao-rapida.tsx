import { Stack, useLocalSearchParams } from 'expo-router';
import { QuickVotingScreen } from '@/areas/voting/deck/QuickVotingScreen';

export default function QuickVotingRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return (
    <>
      <Stack.Screen options={{ animation: 'fade', gestureEnabled: false }} />
      <QuickVotingScreen slug={slug} />
    </>
  );
}
