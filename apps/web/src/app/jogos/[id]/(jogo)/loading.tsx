import { GameSkeleton } from "./skeleton";

export default function Loading() {
  return (
    <div aria-busy="true">
      <GameSkeleton />
    </div>
  );
}
