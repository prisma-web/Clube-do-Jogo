"use client";

import { UserRoundPlus, UsersRound } from "lucide-react";
import { useExploreFriends, useExploreHome } from "@clube-do-jogo/client";
import {
  countGames,
  friendMoments,
  friendPeriods,
  friendsEmptyState,
  homeSectionLinks,
  homeSectionTitles,
  HOME_PEOPLE,
  personDetail,
  playingPeople,
  type CommunityPerson,
  type ExploreFriends,
  type FriendMoment,
  type PlayingNow,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { FollowButton } from "@/components/diary/follow-button";
import { profileHref } from "@/components/diary/parts";
import { Stars } from "@/components/diary/stars";
import { GameLink } from "@/components/game/game-link";
import { usePersonWarmup } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/ui/query-state";
import { CoverTiles, type Tile } from "./cover-tile";
import { DesktopSection, ListTiles, ReviewCards, SectionTitle, ShelfSkeleton, type ReviewItem } from "./shelves";

export function momentTile({ key, game, user, action, rating, more }: FriendMoment): Tile {
  return {
    key,
    game,
    meta: <span className="truncate">{action}</span>,
    extra: more ? (
      <Link href={`${profileHref(user.id)}/diario`} className="relative z-[1] text-footnote text-label-2 underline-offset-2 hover:text-label hover:underline">
        e mais {countGames(more)}
      </Link>
    ) : (
      rating && <Stars rating={rating} size="sm" />
    ),
    badge: (
      <Avatar
        src={user.avatar_url}
        crop={user.avatar_crop}
        name={user.name}
        className="absolute bottom-2 left-2 z-[1] size-[2.125rem] bg-bg-3 text-[11px] shadow-[0_0_0_3px_rgb(10_10_14/0.92)] transition-opacity duration-150 group-hover:opacity-0"
      />
    ),
  };
}

const momentReview = ({ key, user, game, at, rating, review, spoiler }: FriendMoment): ReviewItem => ({
  id: key,
  user,
  game,
  created_at: at,
  rating,
  review: review ?? "",
  spoiler,
});

function PlayingList({ playing }: { playing: readonly PlayingNow[] }) {
  const warm = usePersonWarmup();
  return (
    <section aria-label={homeSectionTitles.playingNow}>
      <SectionTitle title={homeSectionTitles.playingNow} className="mb-2" />
      <ul>
        {playingPeople(playing).map(({ user, game, more }) => (
          <li key={user.id} className="flex items-center gap-3 py-2">
            <Link href={profileHref(user.id)} onPointerDown={() => warm(user)} aria-hidden tabIndex={-1} className="shrink-0">
              <Avatar src={user.avatar_url} crop={user.avatar_crop} name={user.name} className="size-9" />
            </Link>
            <span className="min-w-0">
              <Link href={profileHref(user.id)} onPointerDown={() => warm(user)} className="block truncate text-subhead font-semibold text-label hover:underline">
                {user.name}
              </Link>
              <span className="flex min-w-0 gap-1 text-footnote text-label-2">
                <GameLink game={game} className="truncate hover:text-label">
                  {game.title}
                </GameLink>
                {more > 0 && <span className="shrink-0">e mais {more}</span>}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PeopleColumn({ people }: { people: readonly CommunityPerson[] }) {
  return (
    <section aria-label={homeSectionTitles.people}>
      <SectionTitle title={homeSectionTitles.people} href={homeSectionLinks.people} more="Ver todas" className="mb-2" />
      <ul>
        {people.map((person) => (
          <PersonLine key={person.id} person={person} />
        ))}
      </ul>
    </section>
  );
}

export function PeopleGrid({ people }: { people: readonly CommunityPerson[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-x-10 gap-y-1">
      {people.map((person) => (
        <PersonLine key={person.id} person={person} />
      ))}
    </ul>
  );
}

function PersonLine({ person }: { person: CommunityPerson }) {
  const { user } = useAppPick("user");
  const warm = usePersonWarmup();
  const detail = personDetail(person);
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <Link href={profileHref(person.id)} onPointerDown={() => warm(person)} className="group flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="size-10" />
        <span className="min-w-0">
          <span className="block truncate text-subhead font-semibold text-label group-hover:underline">{person.name}</span>
          {detail && <span className="block truncate text-footnote text-label-2">{detail}</span>}
        </span>
      </Link>
      {user && <FollowButton userId={person.id} name={person.name} locked={person.profile_locked} size="sm" className="bg-fill-3 text-label shadow-none hover:bg-fill-2" />}
    </li>
  );
}

function FriendsBody({ data }: { data: ExploreFriends }) {
  const { user } = useAppPick("user");
  const people = useExploreHome().data?.people.slice(0, HOME_PEOPLE) ?? [];
  const periods = friendPeriods(friendMoments(data.activity));
  const empty = friendsEmptyState(Boolean(data.friends));
  const quiet = !periods.length && !data.playing.length && !data.lists.length;
  const side = data.playing.length > 0 || people.length > 0;
  return (
    <div className={side ? "grid grid-cols-[minmax(0,1fr)_17rem] gap-10 min-[1360px]:grid-cols-[minmax(0,1fr)_21.25rem]" : undefined}>
      <div className="min-w-0 space-y-12">
        {quiet && (
          <EmptyState
            icon={data.friends ? <UsersRound /> : <UserRoundPlus />}
            title={empty.title}
            message={empty.message}
            action={<ButtonLink href={empty.href}>{empty.action}</ButtonLink>}
          />
        )}
        {periods.map(({ key, title, reviews, games }) => (
          <DesktopSection key={key} title={title}>
            <div className="space-y-6">
              {reviews.length > 0 && <ReviewCards items={reviews.map(momentReview)} viewerId={user?.id ?? null} />}
              {games.length > 0 && (
                <div className="dh-grid">
                  <CoverTiles tiles={games.map(momentTile)} />
                </div>
              )}
            </div>
          </DesktopSection>
        ))}
        {data.lists.length > 0 && (
          <DesktopSection title={homeSectionTitles.friendLists} href={homeSectionLinks.lists} more="Ver todas">
            <ListTiles lists={data.lists} />
          </DesktopSection>
        )}
      </div>
      {side && (
        <aside className="min-w-0 space-y-9">
          {data.playing.length > 0 && <PlayingList playing={data.playing} />}
          {people.length > 0 && <PeopleColumn people={people} />}
        </aside>
      )}
    </div>
  );
}

export function DesktopFriends() {
  return (
    <QueryState
      query={useExploreFriends()}
      skeleton={
        <div className="space-y-12">
          <ShelfSkeleton />
          <ShelfSkeleton />
        </div>
      }
    >
      {(data) => <FriendsBody data={data} />}
    </QueryState>
  );
}
