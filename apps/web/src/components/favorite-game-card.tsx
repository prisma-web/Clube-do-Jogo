import type { Game } from "@/lib/types";
import { PosterCard } from "./ui/poster-card";

export function FavoriteGameCard({ game }: { game: Game }) {
  return <PosterCard href={`/jogos/${game.id}`} title={game.title} src={game.image_url} meta={game.release_year} />;
}
