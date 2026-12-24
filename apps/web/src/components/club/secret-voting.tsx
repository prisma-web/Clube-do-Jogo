"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { DataError } from "@clube-do-jogo/data";
import { secretVotingLabels, type VotePrivacy } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { UserFacingError } from "@/lib/user-errors";

export function readableDataError(error: unknown) {
  return error instanceof DataError ? new UserFacingError(error.message) : error;
}

export function SecretVotingBanner({
  state,
  onChanged,
}: {
  state: VotePrivacy["state"];
  onChanged: (next: VotePrivacy) => void;
}) {
  const { dataClient, isAdmin, showError } = useAppPick("dataClient", "isAdmin", "showError");
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (state === "open") return null;
  const hidden = state === "hidden";

  async function apply() {
    setBusy(true);
    try {
      onChanged(await dataClient.setVotesRevealed(hidden));
      toast.show({ message: hidden ? secretVotingLabels.revealed : secretVotingLabels.hidden });
    } catch (error) {
      showError(readableDataError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Notice
        compact={isAdmin}
        icon={hidden ? EyeOff : Eye}
        title={hidden ? secretVotingLabels.hiddenTitle : secretVotingLabels.revealedTitle}
        action={
          isAdmin ? (
            <Button size="sm" variant="tinted" className="shrink-0" loading={busy} onClick={() => setAsking(true)}>
              {hidden ? secretVotingLabels.reveal : secretVotingLabels.hide}
            </Button>
          ) : undefined
        }
      >
        {!isAdmin && <p className="text-footnote">{hidden ? secretVotingLabels.hiddenMessage : secretVotingLabels.revealedMessage}</p>}
      </Notice>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={hidden ? secretVotingLabels.revealConfirmTitle : secretVotingLabels.hideConfirmTitle}
        message={hidden ? secretVotingLabels.revealConfirmMessage : secretVotingLabels.hideConfirmMessage}
        confirmLabel={hidden ? "Revelar" : "Esconder"}
        busy={busy}
        onConfirm={apply}
      />
    </>
  );
}
