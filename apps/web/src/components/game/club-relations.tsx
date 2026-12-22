"use client";

import { CircleCheck, Crown, History } from "lucide-react";
import { gameClubRelationsTitle, gameClubRelationView, type GameClubRelationSource } from "@clube-do-jogo/domain";
import { ListRow, ListSection } from "@/components/ui/list";

const ICONS = { current: Crown, voting: CircleCheck, past: History } as const;

export function ClubRelationRows({ relations }: { relations: readonly GameClubRelationSource[] }) {
  return relations.map((relation) => {
    const { key, kind, title, clubName, detail, href } = gameClubRelationView(relation);
    const Icon = ICONS[kind];
    return (
      <ListRow
        key={key}
        href={href}
        leading={<Icon aria-hidden className="size-5 text-accent-text" />}
        title={title}
        subtitle={
          <>
            {clubName} · <span className="tabular">{detail}</span>
          </>
        }
      />
    );
  });
}

export function ClubRelations({ relations }: { relations: readonly GameClubRelationSource[] }) {
  if (!relations.length) return null;
  return (
    <ListSection title={gameClubRelationsTitle}>
      <ClubRelationRows relations={relations} />
    </ListSection>
  );
}
