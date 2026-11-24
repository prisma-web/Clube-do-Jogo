"use client";

import { Ellipsis, Star, Users } from "lucide-react";
import { GAME_STATUS_LABELS } from "@clube-do-jogo/domain";
import type { DiscoverItem } from "@/lib/types";
import Link from "@/components/app-link";
import { ratingForScale, useRatingScale } from "@/hooks/use-rating-scale";
import { cn } from "@/lib/utils";
import { statusIcons } from "./diary/game-status-menu";
import { useDiary } from "./diary/scope";
import { useGameWheel } from "./game/game-wheel";
import { holdTriggerClass } from "./ui/hold-press";
import { Poster } from "./ui/poster";

/**
 * Jogo no Explorar: a capa como um objeto e, logo abaixo, o título em até duas linhas e uma linha de apoio
 * (ano · nota · quem do clube jogou) sem espaço morto entre eles.
 * Segurar a capa (toque) abre a Roda do jogo: Registrar, Status, Favorito, Lista e Votação. O botão direito, a
 * tecla de menu e o "…" discreto no fim da linha abrem as mesmas ações em lista (no mouse o "…" só aparece no
 * hover/foco).
 * Quando o jogo tem um status no diário da pessoa, a capa leva o ícone dele no canto.
 * `DiscoverGameRow` é o mesmo jogo na vista em lista (escolhida no Explorar, `useExploreView`).
 */
/** What the card and the row share: the wheel (hold, right-click, menu key, "…"), the status mark and the meta line. */
function useDiscoverGame(item: DiscoverItem) {
  const { game } = item;
  const [scale] = useRatingScale();
  const diaryGame = {
    id: game.id,
    title: game.title,
    image_url: game.image_url ?? null,
    release_year: game.release_year ?? null,
    platforms: game.platforms ?? null,
  };
  const wheel = useGameWheel(diaryGame);
  // Signed out (a public Explorar) there is nothing to do from a card: no wheel, no "…"; the game page
  // offers "Entrar para registrar".
  const signedIn = Boolean(useDiary().userId);
  const trigger = signedIn ? { ...wheel.trigger, "aria-keyshortcuts": "Shift+F10" } : {};
  const status = wheel.status;
  const StatusIcon = status ? statusIcons[status] : null;
  const rating =
    game.average_rating != null
      ? ratingForScale(game.average_rating / 10, scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : null;
  const statusMark = (size: "sm" | "md") =>
    StatusIcon &&
    status && (
      <span
        role="img"
        aria-label={`Status: ${GAME_STATUS_LABELS[status]}`}
        className={cn("glass grid place-items-center rounded-full text-label", size === "md" ? "size-6" : "size-5")}
      >
        <StatusIcon aria-hidden className={size === "md" ? "size-3.5" : "size-3"} strokeWidth={2.4} />
      </span>
    );
  const meta = (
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
  );
  const more = (className: string) =>
    signedIn && (
      <button
        type="button"
        aria-label={`Ações rápidas de ${game.title}`}
        aria-haspopup="menu"
        onClick={(event) => wheel.openFrom(event.currentTarget)}
        className={cn(
          "grid place-items-center rounded-full text-label-3 outline-none transition-[color,background-color,opacity] duration-150 hover:bg-fill-3 hover:text-label focus-visible:bg-fill-3 focus-visible:text-label focus-visible:opacity-100 press:scale-90 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100",
          className,
        )}
      >
        <Ellipsis aria-hidden className="size-4" />
      </button>
    );
  return { game, trigger, statusMark, meta, more };
}

const coverRadius = "rounded-[clamp(0px,calc(var(--r-card)-6px),12px)]";

/**
 * The Explorar grid card: the cover as an object lifted off the page (theme radius, a soft shadow
 * under it), and right under it the title in up to two lines followed at once by the meta line, so a
 * one-line title leaves no gap; rows simply take the height of their longest caption. The "…" sits
 * at the caption's top right (placed from the card's width, a container query, so it lines up in
 * every row whatever the title length).
 */
export function DiscoverGameCard({ item }: { item: DiscoverItem }) {
  const { game, trigger, statusMark, meta, more } = useDiscoverGame(item);
  const badge = statusMark("md");
  return (
    <li className="@container group relative min-w-0">
      <Link
        href={`/jogos/${game.id}`}
        draggable={false}
        {...trigger}
        className={cn(holdTriggerClass, "block outline-offset-4", coverRadius)}
      >
        <Poster
          src={game.image_url}
          title={game.title}
          className={cn(
            "aspect-[264/374] w-full shadow-[0_10px_22px_-12px_rgb(0_0_0/0.7),inset_0_0_0_0.5px_var(--separator)] transition-transform duration-200 press:scale-[0.97] [@media(hover:hover)]:motion-safe:group-hover:-translate-y-0.5",
            coverRadius,
          )}
        />
        <span className="block pr-7 pt-2">
          <span className="line-clamp-2 text-footnote font-semibold leading-tight text-label [overflow-wrap:anywhere]">
            {game.title}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-caption text-label-2">{meta}</span>
        </span>
      </Link>
      <span className="absolute right-0 top-[calc(141.667cqw+0.375rem)]">{more("hit size-6")}</span>
      {badge && <div className="pointer-events-none absolute right-1.5 top-1.5">{badge}</div>}
    </li>
  );
}

/**
 * Vista em lista do Explorar: capa pequena (48 px), título em até duas linhas e a mesma linha de apoio; segurar a
 * linha abre a Roda, o "…" (alvo de 44 pt) abre a lista de ações. Todas as linhas têm a mesma altura, então a
 * posição de rolagem volta exata.
 */
export function DiscoverGameRow({ item }: { item: DiscoverItem }) {
  const { game, trigger, statusMark, meta, more } = useDiscoverGame(item);
  const mark = statusMark("sm");
  return (
    <li className="group relative flex items-center">
      <Link
        href={`/jogos/${game.id}`}
        draggable={false}
        {...trigger}
        className={cn(
          holdTriggerClass,
          "flex h-[5.25rem] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-12 outline-offset-[-2px] transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3",
        )}
      >
        <span className="relative shrink-0">
          <Poster src={game.image_url} title={game.title} thumb className="w-12" />
          {mark && <span className="pointer-events-none absolute -right-1.5 -top-1.5">{mark}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-body font-medium leading-snug text-label [overflow-wrap:anywhere]">
            {game.title}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-footnote text-label-2">{meta}</span>
        </span>
      </Link>
      {more("absolute right-1 top-1/2 size-11 -translate-y-1/2")}
    </li>
  );
}
