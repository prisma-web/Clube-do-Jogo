import { Stack, useLocalSearchParams } from 'expo-router';
import { GameImagesPage, type ImageSource } from '@/areas/games/GameImagesPage';

const SOURCES: readonly ImageSource[] = ['midia', 'capa', 'personagens', 'anotacoes'];

export default function GameImagesRoute() {
  const { id, fonte, imagem } = useLocalSearchParams<{ id: string; fonte?: string; imagem?: string }>();
  const source = SOURCES.find((s) => s === fonte) ?? 'midia';
  const index = Number(imagem);
  return (
    <>
      <Stack.Screen options={{ animation: 'fade', contentStyle: { backgroundColor: '#000000' } }} />
      <GameImagesPage gameId={id} source={source} initial={Number.isInteger(index) && index >= 0 ? index : 0} />
    </>
  );
}
