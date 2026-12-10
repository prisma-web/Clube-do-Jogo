"use client";

import type { Game, GameCardData } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import type { GameEntry } from "@/components/game/game-card";
import { CommunityPeople } from "@/components/search/community-results";
import { QueryState } from "@/components/ui/query-state";
import { formatShortDay } from "@clube-do-jogo/domain";
import { ActivityCard } from "./activity-card";
import { GotyCard } from "./goty-card";
import { GameShelf, HomeSection, ListShelf, SectionsSkeleton, StaffPosts } from "./sections";
import { useExploreHome } from "./use-explore";

const REVIEWS = 4;
const PEOPLE = 5;

const entry = (game: GameCardData | Game): GameEntry => ({
  game: { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year },
});

function datedEntry(game: Game): GameEntry {
  const date = game.release_date;
  if (date?.length !== 10) return entry(game);
  return { ...entry(game), hideYear: true, meta: <span className="truncate">{formatShortDay(date)}</span> };
}

const peopleCount = (people: number) => `${people} ${people === 1 ? "pessoa" : "pessoas"}`;

export function EveryoneFeed() {
  const { user } = useApp();
  const home = useExploreHome();
  return (
    <div className="space-y-5">
      <GotyCard />
      <QueryState query={home} skeleton={<SectionsSkeleton />}>
        {({ posts, recent, trending, reviews, lists, upcoming, people }) => (
          <div className="space-y-5">
            {posts.length > 0 && <StaffPosts posts={posts} />}
            {recent.length > 0 && (
              <HomeSection title="Lançamentos" href="/jogos">
                <GameShelf label="Lançamentos" entries={recent.map(datedEntry)} />
              </HomeSection>
            )}
            {trending.length > 0 && (
              <HomeSection title="Em alta">
                <GameShelf
                  label="Em alta"
                  entries={trending.map(({ game, people: playing }) =>
                    playing ? { ...entry(game), hideYear: true, meta: <span className="truncate">{peopleCount(playing)}</span> } : entry(game),
                  )}
                />
              </HomeSection>
            )}
            {reviews.length > 0 && (
              <HomeSection title="Resenhas">
                <ul className="card divide-y divide-separator overflow-hidden">
                  {reviews.slice(0, REVIEWS).map((item) => (
                    <ActivityCard key={item.id} item={item} viewerId={user?.id ?? null} />
                  ))}
                </ul>
              </HomeSection>
            )}
            {lists.length > 0 && (
              <HomeSection title="Listas" href="/jogos?em=listas">
                <ListShelf label="Listas" lists={lists} />
              </HomeSection>
            )}
            {upcoming.length > 0 && (
              <HomeSection title="Vêm aí" href="/jogos?ordem=anticipated">
                <GameShelf label="Vêm aí" entries={upcoming.map(datedEntry)} />
              </HomeSection>
            )}
            {user && people.length > 0 && (
              <HomeSection title="Pessoas para seguir" href="/jogos?em=pessoas">
                <CommunityPeople people={people.slice(0, PEOPLE)} />
              </HomeSection>
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
