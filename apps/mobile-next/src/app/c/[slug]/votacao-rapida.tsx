import { Stack } from 'expo-router';
import { QuickVotingDeck } from '@/areas/voting/deck/QuickVotingDeck';

export default function QuickVotingRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'fade', gestureEnabled: false }} />
      <QuickVotingDeck />
    </>
  );
}
