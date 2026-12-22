"use client";

import { clubDesktopLabels, monthClosingLabels } from "@clube-do-jogo/domain";
import { SectionAction } from "@/components/club/section-action";
import { useShelfGames } from "@/components/club/use-shelf-games";
import { GameCollection } from "@/components/game/game-card";
import { SectionHeader } from "@/components/ui/page";

export function ShelfPeek({ onOpen }: { onOpen: () => void }) {
  const { games } = useShelfGames();
  if (!games.length) return null;
  return (
    <section aria-label={monthClosingLabels.shelf} className="pt-3">
      <SectionHeader title={monthClosingLabels.shelf} action={<SectionAction onClick={onOpen}>{clubDesktopLabels.shelfAll}</SectionAction>} />
      <GameCollection view="grid" entries={games} showStatus={false} className="shelf-peek mt-3" />
    </section>
  );
}
