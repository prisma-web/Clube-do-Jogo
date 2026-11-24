"use client";

import { useRef } from "react";
import { Ellipsis, Star, Users } from "lucide-react";
import { GAME_STATUS_LABELS } from "@clube-do-jogo/domain";
import type { DiscoverItem } from "@/lib/types";
import { ratingForScale, useRatingScale } from "@/hooks/use-rating-scale";
import { statusIcons } from "./diary/game-status-menu";
import { useGameWheel } from "./game/game-wheel";
import { PosterCard } from "./ui/poster-card";

/**
 * Jogo no Explorar: pôster, título em até duas linhas e uma linha de apoio (ano · nota · quem do clube jogou).
 * Segurar a capa (ou o botão direito, ou a tecla de menu) abre a Roda do jogo: Registrar, Status, Favorito,
 * Lista e Votação. O "…" discreto no fim da linha abre a mesma Roda (no mouse ele só aparece no hover/foco).
 * Quando o jogo tem um status no diário da pessoa, a capa leva o ícone dele no canto.
 */
export function DiscoverGameCard({ item }: { item: DiscoverItem }) {
  const { game } = item;
  const [scale] = useRatingScale();
  const cover = useRef<HTMLAnchorElement | null>(null);
  const diaryGame = {
    id: game.id,
    title: game.title,
    image_url: game.image_url ?? null,
    release_year: game.release_year ?? null,
    platforms: game.platforms ?? null,
  };
  const wheel = useGameWheel(diaryGame);
  const status = wheel.status;
  const StatusIcon = status ? statusIcons[status] : null;
  const rating =
    game.average_rating != null
      ? ratingForScale(game.average_rating / 10, scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : null;
  const { ref: triggerRef, ...trigger } = wheel.trigger;
  return (
    <PosterCard
      href={`/jogos/${game.id}`}
      title={game.title}
      src={game.image_url}
      titleLines={2}
      linkProps={{
        ...trigger,
        ref: (el: HTMLAnchorElement | null) => {
          cover.current = el;
          triggerRef(el);
        },
        "aria-keyshortcuts": "Shift+F10",
      }}
      badge={
        StatusIcon &&
        status && (
          <span
            role="img"
            aria-label={`Status: ${GAME_STATUS_LABELS[status]}`}
            className="glass grid size-6 place-items-center rounded-full text-label"
          >
            <StatusIcon aria-hidden className="size-3.5" strokeWidth={2.4} />
          </span>
        )
      }
      meta={
        <>
          {game.release_year && <span className="tabular">{game.release_year}</span>}
          {rating && (
            <span className="inline-flex items-center gap-0.5" aria-label={`Nota ${rating} de ${scale}`}>
              {game.release_year && <span aria-hidden>·</span>}
              <Star aria-hidden className="rating-star size-3 fill-current" />
              <span className="tabular">{rating}</span>
            </span>
          )}
          {!!item.activityCount && (
            <span
              className="inline-flex min-w-0 items-center gap-0.5"
              title={item.people?.join(", ")}
              aria-label={`${item.activityCount} ${item.activityCount === 1 ? "pessoa" : "pessoas"} do clube`}
            >
              <span aria-hidden>·</span>
              <Users aria-hidden className="size-3" />
              <span className="tabular">{item.activityCount}</span>
            </span>
          )}
        </>
      }
      trailing={
        <button
          type="button"
          aria-label={`Ações rápidas de ${game.title}`}
          aria-haspopup="menu"
          onClick={(event) => wheel.openFrom(event.currentTarget, cover.current)}
          className="hit -mr-1 grid size-6 place-items-center rounded-full text-label-3 outline-none transition-[color,background-color,opacity] duration-150 hover:bg-fill-3 hover:text-label focus-visible:bg-fill-3 focus-visible:text-label focus-visible:opacity-100 press:scale-90 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
        >
          <Ellipsis aria-hidden className="size-4" />
        </button>
      }
    />
  );
}
