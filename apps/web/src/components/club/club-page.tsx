"use client";

import { useEffect } from "react";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { ClubDesk } from "@/components/club/club-desk";
import { CyclesGate } from "@/components/club/cycles-gate";
import { MembersTab } from "@/components/club/members-tab";
import { NowTab } from "@/components/club/now-tab";
import { ShelfTab } from "@/components/club/shelf-tab";
import { useClubTab } from "@/components/club/use-club-tab";
import { VotingTab } from "@/components/club/voting-tab";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useDesktop } from "@/hooks/use-desktop";
import { useNav } from "@/hooks/use-nav-target";
import { useUrlParams } from "@/hooks/use-url-state";
import { CLUB_TABS, clubMeetingsHref, clubTabLabels, type ClubDesktopTab } from "@clube-do-jogo/domain";

const options = CLUB_TABS.map((value) => ({ value, label: clubTabLabels[value] }));
const MEETINGS_TAB: ClubDesktopTab = "encontros";

function ClubPhone() {
  const { club } = useClub();
  const { activeCycle } = useAppPick("activeCycle");
  const [tab, setTab] = useClubTab(CLUB_TABS);
  const nav = useNav();
  const askedMeetings = useUrlParams().get("aba") === MEETINGS_TAB;
  const slug = club!.slug;
  useEffect(() => {
    if (askedMeetings) nav.replace(clubMeetingsHref(slug));
  }, [askedMeetings, nav, slug]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <h1 className="sr-only">{club!.name}</h1>
      <TabBar
        id="clube"
        label="Seções do clube"
        value={tab}
        onChange={setTab}
        options={options}
        className="flex w-full sm:max-w-md [&_button]:px-1"
      />
      <TabPanel id="clube" tabs={CLUB_TABS} value={tab} onChange={setTab} className="min-h-[70svh]">
        {(shown) =>
          shown === "agora" ? (
            <NowTab onOpenMembers={() => setTab("membros")} />
          ) : shown === "votacao" ? (
            <CyclesGate><VotingTab /></CyclesGate>
          ) : shown === "membros" ? (
            <MembersTab gameId={activeCycle?.game?.id} />
          ) : (
            <ShelfTab />
          )
        }
      </TabPanel>
    </div>
  );
}

export default function ClubPage() {
  return useDesktop() ? <ClubDesk /> : <ClubPhone />;
}
