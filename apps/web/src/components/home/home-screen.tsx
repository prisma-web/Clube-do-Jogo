"use client";

import { lazy, useDeferredValue } from "react";
import type { ExploreHome } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useDesktop } from "@/hooks/use-desktop";
import { DESKTOP_QUERY } from "@/lib/desktop-query";
import { keepLoading } from "@/lib/keep-loading";
import { ClubStrip } from "./club-strip";
import { EveryoneFeed } from "./everyone-feed";
import { FriendsFeed } from "./friends-feed";
import { MemberBoot } from "./member-boot";
import { PendingVotesCard } from "./pending-votes-card";

const loadDesktopHome = keepLoading(() => import("./desktop/desktop-home").then((module) => ({ default: module.DesktopHome })));
const DesktopHome = lazy(loadDesktopHome);
if (typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches) void loadDesktopHome();

const TABS = ["todos", "amigos"] as const;

export function HomeScreen({ seed }: { seed: ExploreHome | null }) {
  const { user, sessionKnown } = useAppPick("user", "sessionKnown");
  const [tab, setTab] = useTabParam("ver", TABS, "todos");
  const desktop = useDeferredValue(useDesktop());
  if (desktop) return <DesktopHome tab={tab} onTab={setTab} seed={seed} />;
  if (!user)
    return (
      <div className="min-[900px]:min-h-svh">
        <div className="mx-auto w-full max-w-5xl min-[900px]:hidden">
          <h1 className="sr-only">Início</h1>
          {!sessionKnown && <MemberBoot />}
          <EveryoneFeed seed={seed} />
        </div>
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <h1 className="sr-only">Início</h1>
      <TabBar
        id="inicio"
        label="De quem"
        value={tab}
        onChange={setTab}
        className="flex w-full sm:max-w-sm"
        options={[
          { value: "todos", label: "Todos" },
          { value: "amigos", label: "Amigos" },
        ]}
      />
      <TabPanel id="inicio" tabs={TABS} value={tab} onChange={setTab} className="min-h-[60svh]">
        {(shown) =>
          shown === "todos" ? (
            <div className="space-y-4">
              <ClubStrip />
              <PendingVotesCard />
              <EveryoneFeed seed={seed} />
            </div>
          ) : (
            <FriendsFeed />
          )
        }
      </TabPanel>
    </div>
  );
}
