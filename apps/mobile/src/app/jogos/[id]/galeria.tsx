import { Stack, useLocalSearchParams } from 'expo-router';
import { GameImagesPage, type ImageSource } from '@/areas/games/GameImagesPage';
import { WithRouteLink } from '@/components/route-link';

const SOURCES: readonly ImageSource[] = ['midia', 'capa', 'personagens', 'anotacoes'];

export default function GameImagesRoute() {
  const { fonte, imagem } = useLocalSearchParams<{ fonte?: string; imagem?: string }>();
  const source = SOURCES.find((s) => s === fonte) ?? 'midia';
  const index = Number(imagem);
  return (
    <>
      <Stack.Screen options={{ animation: 'fade', contentStyle: { backgroundColor: '#000000' } }} />
      <WithRouteLink kind="jogo">{(id) => <GameImagesPage gameId={id} source={source} initial={Number.isInteger(index) && index >= 0 ? index : 0} />}</WithRouteLink>
    </>
  );
}
