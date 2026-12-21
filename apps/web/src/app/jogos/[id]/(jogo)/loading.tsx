import { RouteSkeleton } from "@/components/ui/skeleton";
import { GameSkeleton } from "@/components/game/game-skeleton";

export default function Loading() {
  return (
    <RouteSkeleton>
      <GameSkeleton />
    </RouteSkeleton>
  );
}
