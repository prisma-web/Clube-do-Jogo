"use client";

import { groupActivityByDay, type CommunityLog, type HomeSection as HomeSectionData } from "@clube-do-jogo/domain";
import { shelfEntry } from "@/components/game/shelf-entry";
import { CommunityPeople } from "@/components/search/community-results";
import { ActivityCard } from "./activity-card";
import { PlayingShelf } from "./playing-shelf";
import { GameShelf, HomeSection, ListShelf, StaffPosts } from "./sections";

const FIRST_SHELVES = 2;
const COVERS_IN_VIEW = 4;

function ActivityDays({ items, viewerId }: { items: readonly CommunityLog[]; viewerId: string | null }) {
  return (
    <div>
      {groupActivityByDay(items).map((day) => (
        <section key={day.key} aria-label={day.title}>
          <h3 className="flex items-baseline gap-2 px-0.5 pb-2 pt-3 text-subhead">
            <span className="font-semibold text-label">{day.lead}</span>
            <span className="text-footnote text-label-2">{day.weekday}</span>
          </h3>
          <ul className="space-y-2">
            {day.items.map((item) => (
              <ActivityCard key={item.id} item={item} viewerId={viewerId} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FeedSection({ section, viewerId, eagerCovers }: { section: HomeSectionData; viewerId: string | null; eagerCovers: number }) {
  switch (section.kind) {
    case "posts":
      return <StaffPosts posts={section.posts} />;
    case "games":
      return (
        <HomeSection title={section.title} href={section.href ?? undefined}>
          <GameShelf label={section.title} entries={section.games.map(shelfEntry)} eagerCovers={eagerCovers} />
        </HomeSection>
      );
    case "logs":
      return (
        <HomeSection title={section.title}>
          <ActivityDays items={section.items} viewerId={viewerId} />
        </HomeSection>
      );
    case "playing":
      return (
        <HomeSection title={section.title}>
          <PlayingShelf label={section.title} groups={section.groups} />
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
  const first = sections.filter(({ kind }) => kind === "games").slice(0, FIRST_SHELVES);
  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <FeedSection key={section.key} section={section} viewerId={viewerId} eagerCovers={first.includes(section) ? COVERS_IN_VIEW : 0} />
      ))}
    </div>
  );
}
