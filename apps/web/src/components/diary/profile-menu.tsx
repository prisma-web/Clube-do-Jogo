"use client";

import { useState } from "react";
import { Ban, Ellipsis, Flag, Share2, UserMinus } from "lucide-react";
import { useClientSession, useFollowGraph, useProfileBlocked, useProfileModeration, useSharedClubs } from "@clube-do-jogo/client";
import { blockQuestion, followRequestLabels, profileLabels, REPORT_REASON_MAX, REPORT_REASON_MIN, reportIntro, reportTitle } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-context";
import { overMediaButton } from "@/components/game-hero";
import { Button, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { personal } from "./scope";

export const ProfileMenu = personal(function ProfileMenu({ profileId, name, onShare }: { profileId: string; name: string; onShare?: () => void }) {
  const { userId, isDemo } = useClientSession();
  const { clubs } = useClub();
  const [blocking, setBlocking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [club, setClub] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = Boolean(userId) && !isDemo;
  const graph = useFollowGraph();
  const blocked = useProfileBlocked(profileId);
  const memberships = useSharedClubs(profileId, clubs.length > 0);
  const moderation = useProfileModeration(profileId, name);
  const together = clubs.filter((entry) => memberships.data?.includes(entry.id));
  const clubId = club || together[0]?.id;
  const dismissFollower = () => moderation.dismissFollower();
  const setBlocked = (next: boolean) => moderation.setBlocked(next);

  async function report(event: React.FormEvent) {
    event.preventDefault();
    if (!clubId) return;
    setBusy(true);
    const sent = await moderation.report(clubId, reason).finally(() => setBusy(false));
    if (!sent) return;
    setReporting(false);
    setReason("");
  }

  const moderates = (enabled && blocked.data !== undefined) || together.length > 0;
  if (!onShare && !moderates) return null;

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          {onShare ? (
            <button type="button" aria-label={profileLabels.moreOptions} className={cn("hit", overMediaButton)}>
              <Ellipsis aria-hidden />
            </button>
          ) : (
            <IconButton label={profileLabels.moreOptions}>
              <Ellipsis aria-hidden />
            </IconButton>
          )}
        </MenuTrigger>
        <MenuContent align="end">
          {onShare && (
            <MenuItem icon={<Share2 />} onSelect={onShare}>
              {profileLabels.share}
            </MenuItem>
          )}
          {enabled && blocked.data !== undefined && (
            <>
              {onShare && <MenuSeparator />}
              {graph.data?.followers.includes(profileId) && (
                <MenuItem icon={<UserMinus />} destructive onSelect={() => void dismissFollower()}>
                  {followRequestLabels.remove}
                </MenuItem>
              )}
              <MenuItem icon={<Ban />} destructive={!blocked.data} onSelect={() => (blocked.data ? void setBlocked(false) : setBlocking(true))}>
                {blocked.data ? profileLabels.unblock : profileLabels.block}
              </MenuItem>
            </>
          )}
          {together.length > 0 && (
            <MenuItem icon={<Flag />} destructive onSelect={() => setReporting(true)}>
              {profileLabels.report}
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      <Confirm
        open={blocking}
        onOpenChange={setBlocking}
        title={blockQuestion(name)}
        message={profileLabels.blockMessage}
        confirmLabel={profileLabels.block}
        destructive
        onConfirm={() => setBlocked(true)}
      />
      <Sheet open={reporting} onOpenChange={(open) => !busy && setReporting(open)} title={reportTitle(name)} dirty={Boolean(reason.trim())}>
        <form onSubmit={(event) => void report(event)} className="space-y-4 pt-1">
          <p className="text-subhead text-label-2">{reportIntro(together.map((entry) => entry.name))}</p>
          {together.length > 1 && (
            <Select
              label={profileLabels.reportClub}
              value={clubId ?? ""}
              onValueChange={setClub}
              options={together.map((entry) => ({ value: entry.id, label: entry.name }))}
            />
          )}
          <TextArea
            label={profileLabels.reportReason}
            required
            minLength={REPORT_REASON_MIN}
            maxLength={REPORT_REASON_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Button type="submit" block loading={busy} disabled={reason.trim().length < REPORT_REASON_MIN}>
            {profileLabels.reportSend}
          </Button>
        </form>
      </Sheet>
    </>
  );
});
