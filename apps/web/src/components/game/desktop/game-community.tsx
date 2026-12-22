"use client";

import { useState } from "react";
import { useClientSession, useGameLists, useGameReviews, useSimilarGames } from "@clube-do-jogo/client";
import { countGames, formatAgo, gamePageLabels, listPath, type CommunityList, type Game, type GameReview } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { ReviewText } from "@/components/diary/parts";
import { Stars } from "@/components/diary/stars";
import { GameLink } from "@/components/game/game-link";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Button } from "@/components/ui/button";
import { CoverRow, EdgeCover } from "@/components/ui/cover-card";
import { SectionHeader } from "@/components/ui/page";

const LONG_REVIEW = 240;

function MoreButton({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  if (!query.hasNextPage) return null;
  return (
    <Button variant="gray" size="sm" className="mt-4" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
      {gamePageLabels.more}
    </Button>
  );
}

function ReviewCard({ review, mine }: { review: GameReview; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const long = review.review.length > LONG_REVIEW || review.review.split("\n").length > 4;
  return (
    <li className="card flex min-w-0 flex-col p-4">
      <div className="mb-2.5 flex min-w-0 items-center gap-2.5">
        <PersonAvatar person={review.user} decorative avatarClassName="size-7" />
        <p className="flex min-w-0 flex-1 items-baseline gap-1.5 text-subhead text-label-2">
          <PersonLink person={review.user} className="truncate font-semibold text-label" />
          <time dateTime={review.created_at} className="tabular shrink-0 text-footnote">
            {formatAgo(review.created_at)}
          </time>
        </p>
        <Stars rating={review.rating} size="sm" />
      </div>
      <ReviewText plain text={review.review} masked={review.spoiler && !mine} clamp={long && !open} />
      {long && !review.spoiler && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="hit mt-1 self-start text-subhead font-medium text-accent-text">
          {open ? "menos" : "mais"}
        </button>
      )}
    </li>
  );
}

export function GameReviews({ gameId }: { gameId: string }) {
  const { userId } = useClientSession();
  const query = useGameReviews(gameId);
  if (!query.items?.length) return null;
  return (
    <section>
      <SectionHeader title={gamePageLabels.reviews} />
      <ul className="game-reviews">
        {query.items.map((review) => (
          <ReviewCard key={review.id} review={review} mine={review.user.id === userId} />
        ))}
      </ul>
      <MoreButton query={query} />
    </section>
  );
}

function ListCard({ item: { list, user } }: { item: CommunityList }) {
  return (
    <li className="min-w-0">
      <Link href={listPath(list.id)} className="group block rounded-card">
        <CoverRow covers={list.covers.map((cover) => ({ id: cover.game_id, title: cover.title, image_url: cover.image_url }))} />
        <span className="mt-2.5 block truncate text-callout font-semibold text-label">{list.title}</span>
        <span className="mt-0.5 block truncate text-footnote text-label-2">
          {user.name} · <span className="tabular">{countGames(list.item_count)}</span>
        </span>
      </Link>
    </li>
  );
}

export function GameLists({ gameId }: { gameId: string }) {
  const query = useGameLists(gameId);
  if (!query.items?.length) return null;
  return (
    <section>
      <SectionHeader title={gamePageLabels.lists} />
      <ul className="game-lists">
        {query.items.map((item) => (
          <ListCard key={item.id} item={item} />
        ))}
      </ul>
      <MoreButton query={query} />
    </section>
  );
}

export function SimilarGames({ game }: { game: Game }) {
  const { data, genre } = useSimilarGames(game);
  if (!data?.length) return null;
  return (
    <section>
      <SectionHeader
        title={gamePageLabels.similar}
        action={
          <Link href={`/jogos?genero=${genre}`} className="hit shrink-0 text-subhead font-medium text-accent-text">
            {gamePageLabels.allSimilar}
          </Link>
        }
      />
      <ul className="game-similar">
        {data.map((item) => (
          <li key={item.id} className="min-w-0">
            <GameLink game={item} className="group block rounded-card">
              <EdgeCover game={item} className="aspect-[2/3] w-full rounded-card transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5" />
              <span className="mt-2.5 line-clamp-2 text-subhead font-semibold text-label [overflow-wrap:anywhere]">{item.title}</span>
              {!!item.release_year && <span className="tabular mt-0.5 block text-footnote text-label-2">{item.release_year}</span>}
            </GameLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
