"use client";

import type { HomeSection as HomeSectionData, HomeShelfEntry } from "@clube-do-jogo/domain";
import type { GameEntry } from "@/components/game/game-card";
import { CommunityPeople } from "@/components/search/community-results";
import { ActivityCard } from "./activity-card";
import { GameShelf, HomeSection, ListShelf, StaffPosts } from "./sections";

function shelfEntry({ game, meta }: HomeShelfEntry): GameEntry {
  return meta ? { game, hideYear: true, meta: <span className="truncate">{meta}</span> } : { game };
}

function FeedSection({ section, viewerId }: { section: HomeSectionData; viewerId: string | null }) {
  switch (section.kind) {
    case "posts":
      return <StaffPosts posts={section.posts} />;
    case "games":
      return (
        <HomeSection title={section.title} href={section.href ?? undefined}>
          <GameShelf label={section.title} entries={section.games.map(shelfEntry)} />
        </HomeSection>
      );
    case "logs":
      return (
        <HomeSection title={section.title}>
          <ul className="card divide-y divide-separator overflow-hidden">
            {section.items.map((item) => (
              <ActivityCard key={item.id} item={item} viewerId={viewerId} />
            ))}
          </ul>
        </HomeSection>
      );
    case "lists":
      return (
        <HomeSection title={section.title} href={section.href}>
          <ListShelf label={section.title} lists={section.lists} />
        </HomeSection>
      );
    case "people":
      return (
        <HomeSection title={section.title} href={section.href}>
          <CommunityPeople people={section.people} />
        </HomeSection>
      );
  }
}

export function FeedSections({ sections, viewerId }: { sections: readonly HomeSectionData[]; viewerId: string | null }) {
  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <FeedSection key={section.key} section={section} viewerId={viewerId} />
      ))}
    </div>
  );
}
