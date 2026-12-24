"use client";

import { Link2, MessageCircle, Settings } from "lucide-react";
import { canCreateInvite } from "@clube-do-jogo/domain/club-admin";
import { CLUB_DESKTOP_TABS, clubDesktopLabels, clubRoleLabels, clubTabLabels } from "@clube-do-jogo/domain";
import { useMemberInvitesSetting } from "@clube-do-jogo/client";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { useClubPicture } from "@/components/club/club-art";
import { ClubChat, useClubChat } from "@/components/club/club-chat";
import { ClubMark } from "@/components/club/club-mark";
import { ClubSettingsLink } from "@/components/club/club-settings-link";
import { MeetingsTab } from "@/components/club/meetings-tab";
import { CyclesGate } from "@/components/club/cycles-gate";
import { MembersTab } from "@/components/club/members-tab";
import { NowDesk } from "@/components/club/now-desk";
import { QuietTabs } from "@/components/club/quiet-tabs";
import { ShelfTab } from "@/components/club/shelf-tab";
import { useClubTab } from "@/components/club/use-club-tab";
import { VotingTab } from "@/components/club/voting-tab";
import { Button, ButtonLink } from "@/components/ui/button";
import { TabPanel } from "@/components/ui/tab-swipe";
import { ZoomableImage } from "@/components/zoomable-image";

const options = CLUB_DESKTOP_TABS.map((value) => ({ value, label: clubTabLabels[value] }));

export function ClubDesk() {
  const { club, clubId } = useClub();
  const { activeCycle, isAdmin } = useAppPick("activeCycle", "isAdmin");
  const [tab, setTab] = useClubTab(CLUB_DESKTOP_TABS);
  const chat = useClubChat();
  const picture = useClubPicture(club);
  const inviteSetting = useMemberInvitesSetting(clubId, !isAdmin);
  const canInvite = canCreateInvite(isAdmin, inviteSetting.data?.member_invites);

  return (
    <div className="club-desk" data-chat={chat.shown || undefined}>
      <div className="page-wide">
        <header className="flex min-h-11 items-center gap-2">
          <ZoomableImage
            source="club-picture"
            src={picture?.url}
            label={`Ampliar foto de ${club!.name}`}
            title={`foto de ${club!.name}`}
            className="mr-1.5 flex shrink-0 rounded-[30%]"
          >
            <ClubMark club={club!} className="size-12 text-title3" />
          </ZoomableImage>
          <div className="min-w-0 flex-1">
            <h1 className="font-display truncate text-[1.875rem] font-bold leading-tight tracking-[-0.01em] text-label">{club!.name}</h1>
            <p className="text-subhead text-label-2">{clubRoleLabels[club!.role]}</p>
          </div>
          {chat.threadId && !chat.fits && (
            <ButtonLink href={`/c/${club!.slug}/conversa`} variant="gray" size="sm" className="h-9 px-4 font-semibold">
              <MessageCircle aria-hidden />
              {clubDesktopLabels.conversation}
            </ButtonLink>
          )}
          {canInvite && (
            <ButtonLink href={`/c/${club!.slug}/convites`} variant="gray" size="sm" className="h-9 px-4 font-semibold">
              <Link2 aria-hidden />
              {clubDesktopLabels.invite}
            </ButtonLink>
          )}
          <ClubSettingsLink slug={club!.slug} icon={Settings} />
          {chat.threadId && chat.fits && !chat.shown && (
            <Button variant="gray" size="sm" onClick={() => chat.setOpen(true)} aria-label={clubDesktopLabels.showConversation} className="h-9 px-4 font-semibold">
              <MessageCircle aria-hidden />
              {clubDesktopLabels.conversation}
            </Button>
          )}
        </header>
        <QuietTabs id="clube" label="Seções do clube" value={tab} onChange={setTab} options={options} className="mb-5 mt-4" />
        <TabPanel id="clube" tabs={CLUB_DESKTOP_TABS} value={tab} onChange={setTab} className="club-desk-panel min-h-[70svh]">
          {(shown) =>
            shown === "agora" ? (
              <NowDesk onOpen={setTab} showConversation={!chat.fits} />
            ) : shown === "votacao" ? (
              <CyclesGate><VotingTab /></CyclesGate>
            ) : shown === "encontros" ? (
              <MeetingsTab />
            ) : shown === "membros" ? (
              <MembersTab gameId={activeCycle?.game?.id} wide inviteElsewhere={canInvite} />
            ) : (
              <ShelfTab wide />
            )
          }
        </TabPanel>
      </div>
      {chat.shown && chat.threadId && <ClubChat threadId={chat.threadId} onHide={() => chat.setOpen(false)} />}
    </div>
  );
}
