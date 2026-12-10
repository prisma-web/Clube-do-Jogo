import { useLocalSearchParams } from 'expo-router';
import { GameRegistrosPage } from '@/areas/games/GameRegistrosPage';

export default function GameRegistrosRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GameRegistrosPage gameId={id} />;
}
