import { GameRegistrosPage } from '@/areas/games/GameRegistrosPage';
import { WithRouteLink } from '@/components/route-link';

export default function GameRegistrosRoute() {
  return <WithRouteLink kind="jogo">{(id) => <GameRegistrosPage gameId={id} />}</WithRouteLink>;
}
