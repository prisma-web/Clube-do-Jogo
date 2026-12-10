"use client";

import { useState } from "react";
import { Ban, Ellipsis, Flag, Share2, UserMinus } from "lucide-react";
import { fetchIsBlocked, fetchSharedClubs, removeFollower, reportMember, saveBlock, queryKeys, queryInvalidations } from "@clube-do-jogo/data";
import { blockQuestion, blockResultLabel, followerRemovedLabel, followRequestLabels, profileLabels, REPORT_REASON_MAX, REPORT_REASON_MIN, reportIntro, reportTitle } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-context";
import { overMediaButton } from "@/components/game-hero";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { invalidateStaleQueries, useStaleQuery } from "@/hooks/use-stale-query";
import { cn } from "@/lib/utils";
import { useFollowGraph } from "./follow-button";
import { personal, useDiary } from "./scope";

export const ProfileMenu = personal(function ProfileMenu({ profileId, name, onShare }: { profileId: string; name: string; onShare: () => void }) {
  const { supabase, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const { show } = useToast();
  const [blocking, setBlocking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [club, setClub] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = Boolean(userId) && !isDemo;
  const graph = useFollowGraph();
  const blocked = useStaleQuery<boolean>(
    queryKeys.profileBlocked(profileId),
    () => fetchIsBlocked(supabase, userId!, profileId),
    enabled,
  );
  const memberships = useStaleQuery<string[]>(
    queryKeys.profileClubs(profileId),
    () => fetchSharedClubs(supabase, profileId),
    enabled && clubs.length > 0,
  );
  const together = clubs.filter((entry) => memberships.data?.includes(entry.id));
  const clubId = club || together[0]?.id;

  async function dismissFollower() {
    try {
      await removeFollower(supabase, profileId);
    } catch {
      show({ message: profileLabels.removeFailed, tone: "error" });
      return;
    }
    void graph.refresh();
    show({ message: followerRemovedLabel(name) });
  }

  async function setBlocked(next: boolean) {
    try {
      await saveBlock(supabase, userId!, profileId, next);
    } catch {
      show({ message: next ? profileLabels.blockFailed : profileLabels.unblockFailed, tone: "error" });
      return;
    }
    blocked.setData(next);
    queryInvalidations.afterBlockChanged().forEach(invalidateStaleQueries);
    void graph.refresh();
    show({ message: blockResultLabel(name, next) });
  }

  async function report(event: React.FormEvent) {
    event.preventDefault();
    if (!clubId) return;
    setBusy(true);
    try {
      await reportMember(supabase, { clubId, userId: userId!, profileId, reason: reason.trim() });
    } catch {
      show({ message: profileLabels.reportFailed, tone: "error" });
      return;
    } finally {
      setBusy(false);
    }
    setReporting(false);
    setReason("");
    show({ message: profileLabels.reportSent });
  }

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label={profileLabels.moreOptions} className={cn("hit", overMediaButton)}>
            <Ellipsis aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem icon={<Share2 />} onSelect={onShare}>
            {profileLabels.share}
          </MenuItem>
          {enabled && blocked.data !== undefined && (
            <>
              <MenuSeparator />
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
