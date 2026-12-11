import { GameSkeleton } from "./skeleton";

export default function Loading() {
  return <div aria-busy="true" aria-label="Carregando o jogo"><GameSkeleton /></div>;
}
