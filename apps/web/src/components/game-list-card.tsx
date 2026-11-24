import Link from "@/components/app-link";
import type { Game } from "@/lib/types";
import { RatingDisplay } from "./rating-slider";
import { Poster } from "./ui/poster";

/** Linha de jogo (listas da biblioteca e do perfil): miniatura, título, metadados e ações à direita/abaixo. */
export function GameListCard({
  game,
  action,
  badge,
}: {
  game: Game;
  action?: React.ReactNode;
  badge?: React.ReactNode;
}) {
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  return (
    <div className="game-list-card card relative flex min-w-0 gap-3 p-3">
      {badge}
      <Link href={`/jogos/${game.id}`} tabIndex={-1} aria-hidden className="shrink-0">
        <Poster thumb src={game.image_url} title={game.title} className="w-[4.25rem]" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div className="min-w-0">
          <Link href={`/jogos/${game.id}`} className="block truncate text-headline text-label">
            {game.title}
          </Link>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-footnote text-label-2">
            {facts.length > 0 && <span className="whitespace-nowrap">{facts.join(" · ")}</span>}
            {game.average_rating !== null && game.average_rating !== undefined && (
              <RatingDisplay value={game.average_rating / 10} />
            )}
          </div>
        </div>
        {action && <div className="mt-2 flex min-w-0 flex-wrap items-center justify-end gap-2">{action}</div>}
      </div>
    </div>
  );
}
