"use client";

import { Check, Library, Plus, Star, Trophy, Users } from "lucide-react";
import type { DiscoverItem } from "@/lib/types";
import { ratingForScale, useRatingScale } from "@/hooks/use-rating-scale";
import { useClub } from "./club-provider";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "./ui/menu";
import { PosterCard } from "./ui/poster-card";

/**
 * Jogo no Explorar: pôster, título e uma linha de apoio. O botão no canto da capa adiciona à biblioteca ou ao
 * ranking do clube; vira um ✓ quando o jogo já está em um dos dois.
 */
export function DiscoverGameCard({
  item,
  inMyGames,
  inRanking,
  canVote,
  onAddToMyGames,
  onAddToRanking,
}: {
  item: DiscoverItem;
  inMyGames: boolean;
  inRanking: boolean;
  /** False when the club has no open cycle (or a past month is selected). */
  canVote: boolean;
  onAddToMyGames: () => void;
  onAddToRanking: () => void;
}) {
  const { game } = item;
  const { clubId } = useClub();
  const [scale] = useRatingScale();
  const added = inMyGames || inRanking;
  const rating =
    game.average_rating != null
      ? ratingForScale(game.average_rating / 10, scale).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : null;
  return (
    <PosterCard
      href={`/jogos/${game.id}`}
      title={game.title}
      src={game.image_url}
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
              className="ml-auto inline-flex min-w-0 items-center gap-0.5"
              title={item.people?.join(", ")}
              aria-label={`${item.activityCount} ${item.activityCount === 1 ? "pessoa" : "pessoas"} do clube`}
            >
              <Users aria-hidden className="size-3" />
              <span className="tabular">{item.activityCount}</span>
            </span>
          )}
        </>
      }
      overlay={
        <Menu>
          <MenuTrigger
            aria-label={`Opções de ${game.title}`}
            className="hit glass grid size-8 place-items-center rounded-full text-label outline-none transition-transform duration-150 press:scale-90 data-[state=open]:scale-95"
          >
            {added ? <Check aria-hidden className="size-4 text-accent-text" strokeWidth={2.6} /> : <Plus aria-hidden className="size-4" />}
          </MenuTrigger>
          <MenuContent>
            <MenuItem disabled={inMyGames} onSelect={onAddToMyGames} icon={inMyGames ? <Check /> : <Library />}>
              {inMyGames ? "Em Meus Jogos" : "Adicionar a Meus Jogos"}
            </MenuItem>
            {clubId && (
              <MenuItem
                disabled={inRanking || !canVote}
                onSelect={onAddToRanking}
                icon={inRanking ? <Check /> : <Trophy />}
              >
                {inRanking ? "No ranking deste ciclo" : canVote ? "Jogaria no ranking" : "Votação fechada"}
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
      }
    />
  );
}
