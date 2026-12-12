import { RouteSkeleton } from "@/components/ui/skeleton";
import { GameSkeleton } from "./skeleton";

export default function Loading() {
  return (
    <RouteSkeleton>
      <GameSkeleton />
    </RouteSkeleton>
  );
}
