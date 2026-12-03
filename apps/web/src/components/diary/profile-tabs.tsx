"use client";

import { useMemo, useState } from "react";
import { Library, Lock } from "lucide-react";
import { PROFILE_SHELF_PREVIEW, PROFILE_TABS, profileTabs } from "@clube-do-jogo/domain";
import { GameCollection } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { PlatformCard } from "@/components/platform-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page";
import { TabBar } from "@/components/ui/segmented";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useUrlParams } from "@/hooks/use-url-state";
import type { Game, ProfileWithGames } from "@/lib/types";
import { useLists } from "./lists";
import { useLibraryAccess, useProfileAudience } from "./profile-audience";
import { ProfileDiary, ProfileLists, textAction, useProfileStats } from "./profile-diary-sections";
import { personal } from "./scope";

const PANEL = "min-h-[calc(100*var(--svh)-11rem)] pt-1";

export const ProfileTabs = personal(function ProfileTabs({
  profileId,
  mine,
  name,
  library,
}: {
  profileId: string;
  mine: boolean;
  name: string;
  library: Pick<ProfileWithGames, "backlog" | "completed" | "platforms">;
}) {
  const audience = useProfileAudience();
  const stats = useProfileStats(profileId);
  const lists = useLists(profileId);
  const access = useLibraryAccess(profileId);
  const oldListLink = useUrlParams().has("list");
  const [value, setValue] = useTabParam("aba", PROFILE_TABS, oldListLink ? "jogos" : "diario");

  const settled = (query: { data: unknown; status: string }) => query.data !== undefined || query.status === "error";
  if (!settled(stats) || (!mine && (!settled(lists) || access === undefined)))
    return (
      <div className={PANEL}>
        <DelayedSkeleton loading fallback={<Skeleton className="h-9 w-full rounded-button coarse:h-10" />} />
      </div>
    );

  const tabs = profileTabs({
    own: mine,
    diary: stats.data?.visible !== false,
    games: access !== false && Boolean(library.backlog.length || library.completed.length || library.platforms.length),
    lists: Boolean(lists.data?.length),
  });
  const values = tabs.map((tab) => tab.value);
  const active = values.includes(value) ? value : values[0];
  const closed = access === false && (
    <p className="text-balance px-4 text-center text-footnote text-label-2">
      <Lock aria-hidden className="mr-1.5 inline size-3.5 align-[-0.125em]" />
      {audience
        ? "Biblioteca privada: este visitante não vê seus jogos e consoles."
        : `Biblioteca privada: ${name} não compartilha jogos e consoles com você.`}
    </p>
  );
  const panel = (
    <>
      {active === "diario" && <ProfileDiary profileId={profileId} mine={mine} name={name} />}
      {active === "jogos" && <ProfileGames {...library} />}
      {active === "listas" && <ProfileLists profileId={profileId} mine={mine} />}
    </>
  );

  if (tabs.length < 2)
    return (
      <div className="space-y-8">
        {panel}
        {closed}
      </div>
    );
  return (
    <div className="space-y-4">
      <TabBar id="perfil" label="Seções do perfil" value={active} onChange={setValue} className="flex w-full" options={tabs} />
      <TabPanel id="perfil" tabs={values} value={active} className={PANEL}>
        <div className="space-y-8">
          {panel}
          {active === "diario" && closed}
        </div>
      </TabPanel>
    </div>
  );
});

function ProfileGames({ backlog, completed, platforms }: Pick<ProfileWithGames, "backlog" | "completed" | "platforms">) {
  if (!backlog.length && !completed.length && !platforms.length)
    return (
      <EmptyState
        compact
        icon={<Library />}
        title="Nenhum jogo na biblioteca"
        action={
          <ButtonLink href="/jogos" variant="tinted" size="sm">
            Explorar jogos
          </ButtonLink>
        }
      />
    );
  return (
    <div className="space-y-8">
      <Shelf title="Biblioteca" games={backlog} display />
      <Shelf title="Finalizados" games={completed} display={!backlog.length} />
      {platforms.length > 0 && (
        <section aria-label="Consoles">
          <SectionHeader title={<Counted title="Consoles" count={platforms.length} />} />
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {platforms.map((platform) => (
              <PlatformCard key={platform.igdb_platform_id} platform={platform} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Counted({ title, count }: { title: string; count: number }) {
  return (
    <>
      {title} <span className="tabular font-normal text-label-2">{count.toLocaleString("pt-BR")}</span>
    </>
  );
}

function Shelf({ title, games, display }: { title: string; games: readonly Game[]; display?: boolean }) {
  const [open, setOpen] = useState(false);
  const entries = useMemo(
    () => (open ? games : games.slice(0, PROFILE_SHELF_PREVIEW)).map((game) => ({ game: { ...game, image_url: game.image_url ?? null } })),
    [games, open],
  );
  if (!games.length) return null;
  return (
    <section aria-label={title}>
      <SectionHeader
        title={<Counted title={title} count={games.length} />}
        action={
          <span className="flex items-center gap-2">
            {games.length > PROFILE_SHELF_PREVIEW && (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={textAction}>
                {open ? "Ver menos" : "Ver todos"}
              </button>
            )}
            {display && <GameDisplayMenu />}
          </span>
        }
      />
      <GameCollection entries={entries} className="mt-2" />
    </section>
  );
}
