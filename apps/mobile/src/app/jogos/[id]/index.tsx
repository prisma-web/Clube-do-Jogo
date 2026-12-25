import { GamePage } from '@/areas/games/GamePage';
import { WithRouteLink } from '@/components/route-link';

export default function GameRoute() {
  return <WithRouteLink kind="jogo">{(id, target) => <GamePage key={id} id={id} target={target} />}</WithRouteLink>;
}
