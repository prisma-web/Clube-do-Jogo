import { notFound } from "next/navigation";
import { REVEAL_PACK, revealCards } from "@clube-do-jogo/domain";
import { demoGames } from "@clube-do-jogo/domain/demo";
import { RevealPack } from "@/components/club/reveal-pack";

const cards = revealCards(demoGames.slice(0, REVEAL_PACK.cards).map((game, index) => ({ game, totalPoints: (index * 7) % 11, myChoice: "would_play" as const })));

export default function RevealPackPrototype() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto w-full max-w-md p-4">
      <RevealPack cards={cards} />
    </main>
  );
}
