"use client";

import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useClubPicture } from "@/components/club/club-art";
import { ClubMark } from "@/components/club/club-mark";
import { ClubSettingsLink } from "@/components/club/club-settings-link";
import { MembersTab } from "@/components/club/members-tab";
import { NowTab } from "@/components/club/now-tab";
import { ShelfTab } from "@/components/club/shelf-tab";
import { useClubTab } from "@/components/club/use-club-tab";
import { VotingTab } from "@/components/club/voting-tab";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { ZoomableImage } from "@/components/zoomable-image";
import { CLUB_TABS, clubRoleLabels, clubTabLabels } from "@clube-do-jogo/domain";

const options = CLUB_TABS.map((value) => ({ value, label: clubTabLabels[value] }));

export default function ClubPage() {
  const { club } = useClub();
  const { activeCycle } = useAppPick("activeCycle");
  const [tab, setTab] = useClubTab();
  const picture = useClubPicture(club);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 min-[900px]:space-y-5">
      <h1 className="sr-only min-[900px]:hidden">{club!.name}</h1>
      <header className="hidden items-center gap-3.5 min-[900px]:flex">
        <ZoomableImage
          source="club-picture"
          src={picture?.url}
          label={`Ampliar foto de ${club!.name}`}
          title={`foto de ${club!.name}`}
          className="flex rounded-[30%]"
        >
          <ClubMark club={club!} className="size-14 text-title3" />
        </ZoomableImage>
        <div className="min-w-0 flex-1">
          <h1 className="font-display truncate text-large-title text-label">{club!.name}</h1>
          <p className="mt-1 text-subhead text-label-2">{clubRoleLabels[club!.role]}</p>
        </div>
        <ClubSettingsLink slug={club!.slug} />
      </header>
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
            <VotingTab />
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
