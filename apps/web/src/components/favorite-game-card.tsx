import type { Game } from "@/lib/types";
import { PosterCard } from "./ui/poster-card";

/** Um favorito no perfil: só o pôster, o título e o ano. */
export function FavoriteGameCard({ game }: { game: Game }) {
  return <PosterCard href={`/jogos/${game.id}`} title={game.title} src={game.image_url} meta={game.release_year} />;
}
