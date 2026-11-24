"use client";

import { Crown, History, ThumbsUp } from "lucide-react";
import { cycleGameName, cyclePeriod } from "@clube-do-jogo/domain";
import { ListRow, ListSection } from "@/components/ui/list";
import { parseDay, type GameClubRelation } from "@/lib/diary";

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric" });

/** "nov 2026" */
function shortMonth(month: string) {
  return monthFormat.format(parseDay(`${month}-01`)).replace(".", "").replace(" de ", " ");
}

/** Where a relation leads: the club's page, its vote, or the page of that past cycle. */
export function relationHref(relation: GameClubRelation) {
  const club = `/c/${encodeURIComponent(relation.club_slug)}`;
  if (relation.kind === "current") return club;
  if (relation.kind === "voting") return `${club}/ranking`;
  return `${club}/ciclos/${relation.month}`;
}

function describe(relation: GameClubRelation) {
  if (relation.kind === "current")
    return { title: cycleGameName(relation), detail: "Ciclo atual", Icon: Crown };
  if (relation.kind === "voting") {
    const count = relation.would_play || 0;
    return { title: "Na votação", detail: `${count} ${count === 1 ? "jogaria" : "jogariam"}`, Icon: ThumbsUp };
  }
  // A month-long cycle already says its month in the title; any other length gets it here.
  const monthly = cyclePeriod(relation.started_at, relation.ends_at) === "month";
  return { title: cycleGameName(relation, { withYear: true }), detail: monthly ? "Ciclo encerrado" : shortMonth(relation.month), Icon: History };
}

/**
 * "Nos seus clubes": one row per relation of the game with any club of the person (the active
 * club plays no part here), each leading to that club's screen. Nothing when there is none.
 */
export function ClubRelations({ relations }: { relations: readonly GameClubRelation[] }) {
  if (!relations.length) return null;
  return (
    <ListSection title="Nos seus clubes">
      {relations.map((relation) => {
        const { title, detail, Icon } = describe(relation);
        return (
          <ListRow
            key={`${relation.kind}:${relation.club_id}:${relation.month}`}
            href={relationHref(relation)}
            leading={
              <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-accent-text">
                <Icon aria-hidden className="size-4" />
              </span>
            }
            title={title}
            subtitle={
              <>
                {relation.club_name} · <span className="tabular">{detail}</span>
              </>
            }
          />
        );
      })}
    </ListSection>
  );
}
