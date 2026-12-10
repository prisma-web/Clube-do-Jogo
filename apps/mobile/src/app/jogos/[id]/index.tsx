import { useLocalSearchParams } from 'expo-router';
import { GamePage } from '@/areas/games/GamePage';

export default function GameRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GamePage key={id} id={id} />;
}
