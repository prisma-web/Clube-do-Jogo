import { GameCover } from "./game-cover";
import type { Game } from "@/lib/types";

/** O jogo de que a sheet trata: capa pequena, título e uma linha de contexto. */
export function GameDialogPreview({ game, message }: { game: Game; message?: string }) {
  return (
    <div className="card flex min-w-0 items-center gap-3 p-3">
      <GameCover
        src={game.image_url ?? undefined}
        alt={`Capa de ${game.title}`}
        className="aspect-[3/4] w-14 shrink-0 rounded-[calc(var(--r-card)-8px)] object-cover"
      />
      <div className="min-w-0 flex-1">
        <strong className="block truncate text-headline text-label">{game.title}</strong>
        {(game.release_year || game.duration_hours) && (
          <span className="mt-0.5 block text-footnote text-label-2">
            {[game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean).join(" · ")}
          </span>
        )}
        {message && <p className="mt-1 text-footnote text-label-2">{message}</p>}
      </div>
    </div>
  );
}
