"use client";

import { useExploreFriends, useExploreHome } from "@clube-do-jogo/client";
import {
  announcedEntry,
  everyoneSections,
  friendShelf,
  HOME_RANKED,
  homeHighlight,
  homeSectionTitles,
  type ExploreHome,
  type HomeSection,
} from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { LandingPitch } from "@/components/landing/landing-pitch";
import { QueryState } from "@/components/ui/query-state";
import { TabBar } from "@/components/ui/segmented";
import { tabIds } from "@/components/ui/tab-swipe";
import { DesktopFriends, momentTile } from "./friends";
import { Highlight, HighlightSkeleton } from "./highlight";
import { MemberRow } from "./member-row";
import { ListTiles } from "./list-tiles";
import { NewsRow } from "./news-row";
import { PeopleGrid } from "./people-grid";
import { CoverShelf, DesktopSection, ReviewCards, reviewItems, SceneShelf, ShelfSkeleton } from "./shelves";
import { shelfTile } from "./shelf-tile";

type HomeTab = "todos" | "amigos";

const TAB_OPTIONS = [
  { value: "todos", label: "Tudo" },
  { value: "amigos", label: "Amigos" },
] as const;

const ORDER: ReadonlyArray<HomeSection["key"]> = ["trending", "recent", "upcoming", "announced", "reviews", "lists", "people"];

function FriendsShelf({ onAll }: { onAll: () => void }) {
  const friends = useExploreFriends().data;
  const moments = friends ? friendShelf(friends) : [];
  if (!moments.length) return null;
  return (
    <DesktopSection title={homeSectionTitles.friends} onMore={onAll} more="Ver tudo">
      <CoverShelf label={homeSectionTitles.friends} tiles={moments.map(momentTile)} />
    </DesktopSection>
  );
}

function Section({ section, home, viewerId }: { section: HomeSection; home: ExploreHome; viewerId: string | null }) {
  switch (section.kind) {
    case "games":
      return (
        <DesktopSection title={section.title} href={section.href}>
          {section.key === "upcoming" ? (
            <SceneShelf label={section.title} games={home.upcoming} entries={section.games} />
          ) : (
            <CoverShelf label={section.title} tiles={section.games.map(shelfTile)} />
          )}
        </DesktopSection>
      );
    case "logs":
      return (
        <DesktopSection title={section.title}>
          <ReviewCards items={reviewItems(section.items)} viewerId={viewerId} className="dh-row" />
        </DesktopSection>
      );
    case "lists":
      return (
        <DesktopSection title={section.title} href={section.href} more="Ver todas">
          <ListTiles lists={section.lists} />
        </DesktopSection>
      );
    case "people":
      return (
        <DesktopSection title={section.title} href={section.href} more="Ver todas">
          <PeopleGrid people={section.people} />
        </DesktopSection>
      );
    default:
      return null;
  }
}

function Everyone({ home, onFriends }: { home: ExploreHome; onFriends: () => void }) {
  const { user } = useAppPick("user");
  const highlight = homeHighlight(home);
  const aside = highlight.ranked.length ? [] : home.announced.slice(0, HOME_RANKED - 1);
  const shownTrending = highlight.ranked.length + (highlight.trending ? 1 : 0);
  const rest = everyoneSections(
    { ...home, trending: home.trending.slice(shownTrending), announced: home.announced.slice(aside.length) },
    Boolean(user),
  );
  const sections = ORDER.flatMap((key) => rest.filter((section) => section.key === key));
  return (
    <div className="space-y-12">
      <div className="space-y-7">
        <Highlight highlight={highlight} announced={aside.map((item) => announcedEntry(item))} />
        <div className="space-y-4">
          {user && <MemberRow />}
          <NewsRow posts={home.posts} />
        </div>
      </div>
      {user && <FriendsShelf onAll={onFriends} />}
      {sections.map((section) => (
        <Section key={section.key} section={section} home={home} viewerId={user?.id ?? null} />
      ))}
    </div>
  );
}

export function DesktopHome({ tab, onTab, seed }: { tab: HomeTab; onTab: (tab: HomeTab) => void; seed: ExploreHome | null }) {
  const { user } = useAppPick("user");
  const { data: live, error, refetch } = useExploreHome();
  const data = live ?? (user && error ? undefined : (seed ?? undefined));
  const shown = user ? tab : "todos";
  const ids = tabIds("inicio", shown);
  if (!user && error && data === undefined) return <LandingPitch />;
  const body =
    shown === "amigos" ? (
      <DesktopFriends />
    ) : (
      <QueryState
        query={{ data, error, refetch }}
        skeleton={
          <div className="space-y-12">
            <HighlightSkeleton />
            <ShelfSkeleton />
            <ShelfSkeleton />
          </div>
        }
      >
        {(home) => <Everyone home={home} onFriends={() => onTab("amigos")} />}
      </QueryState>
    );
  return (
    <div className="page-wide">
      <h1 className="sr-only">Início</h1>
      {user ? (
        <>
          <TabBar id="inicio" label="De quem" value={shown} onChange={onTab} options={TAB_OPTIONS} className="mb-[1.125rem] gap-1 bg-transparent p-0" />
          <div id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} className="min-h-[60svh]">
            {body}
          </div>
        </>
      ) : (
        body
      )}
    </div>
  );
}
