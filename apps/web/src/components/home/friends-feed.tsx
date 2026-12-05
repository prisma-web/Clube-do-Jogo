"use client";

import { UserRoundPlus, UsersRound } from "lucide-react";
import { GAME_STATUS_LABELS, type PlayingNow } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import type { GameEntry } from "@/components/game/game-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { ActivityCard } from "./activity-card";
import { GameShelf, HomeSection, ListShelf, SectionsSkeleton } from "./sections";
import { useExploreFriends } from "./use-explore";

function playingEntries(playing: readonly PlayingNow[]): GameEntry[] {
  const games = new Map<string, { game: PlayingNow["game"]; names: string[] }>();
  for (const { game, user } of playing) {
    const group = games.get(game.id) ?? { game, names: [] };
    group.names.push(user.name?.split(" ")[0] || "Alguém");
    games.set(game.id, group);
  }
  return [...games.values()].map(({ game, names }) => ({
    game,
    hideYear: true,
    meta: <span className="truncate">{names.join(", ")}</span>,
  }));
}

export function FriendsFeed() {
  const { user } = useApp();
  const query = useExploreFriends();
  return (
    <QueryState query={query} skeleton={<SectionsSkeleton />}>
      {({ friends, playing, activity, lists }) =>
        playing.length || activity.length || lists.length ? (
          <div className="space-y-5">
            {playing.length > 0 && (
              <HomeSection title={GAME_STATUS_LABELS.playing}>
                <GameShelf label={GAME_STATUS_LABELS.playing} entries={playingEntries(playing)} />
              </HomeSection>
            )}
            {activity.length > 0 && (
              <HomeSection title="Notas e resenhas">
                <ul className="card divide-y divide-separator overflow-hidden">
                  {activity.map((item) => (
                    <ActivityCard key={item.id} item={item} viewerId={user?.id ?? null} />
                  ))}
                </ul>
              </HomeSection>
            )}
            {lists.length > 0 && (
              <HomeSection title="Listas novas" href="/jogos?em=listas">
                <ListShelf label="Listas novas" lists={lists} />
              </HomeSection>
            )}
          </div>
        ) : (
          <EmptyState
            icon={friends ? <UsersRound /> : <UserRoundPlus />}
            title={friends ? "Nada novo por enquanto" : "Siga pessoas para ver o que elas jogam"}
            message="Jogos, notas, resenhas e listas de quem você segue e dos seus clubes aparecem aqui."
            action={<ButtonLink href="/jogos?em=pessoas">Encontrar pessoas</ButtonLink>}
          />
        )
      }
    </QueryState>
  );
}
