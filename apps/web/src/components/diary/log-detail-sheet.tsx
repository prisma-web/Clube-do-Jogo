"use client";

import { useEffect, useState } from "react";
import { Gamepad2 } from "lucide-react";
import { GAME_STATUS_LABELS, profileLabels, recordTitle, registroDateLabel, todayISO } from "@clube-do-jogo/domain";
import { useGameActions } from "@/components/registros/use-game-actions";
import { ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { replaceUrlParams, useUrlDialog } from "@/hooks/use-url-state";
import type { DiaryEntry } from "@clube-do-jogo/data";
import { gameHref } from "@/lib/sections";
import { ReviewText } from "./parts";
import { useProfileAudience } from "./profile-audience";
import { personal, useDiary } from "./scope";
import { Stars } from "./stars";

export function useLogDetailUrl(entries: readonly DiaryEntry[] | undefined) {
  const { userId } = useDiary();
  const audience = useProfileAudience();
  const { edit } = useGameActions();
  const dialog = useUrlDialog("registro");
  const id = dialog.open ? dialog.getParam("item") : null;
  const entry = (id && entries?.find((candidate) => candidate.id === id)) || null;
  const missing = Boolean(id && entries && !entry);
  useEffect(() => {
    if (missing) replaceUrlParams({ modal: null, item: null });
  }, [missing]);
  return {
    entry,
    show: (next: DiaryEntry) => (!audience && next.user_id === userId ? void edit(next.game, next) : dialog.show({ item: next.id })),
    close: dialog.close,
  };
}

export const LogDetailSheet = personal(function LogDetailSheet({
  entry,
  onClose,
  author,
}: {
  entry: DiaryEntry | null;
  onClose: () => void;
  author?: string | null;
}) {
  const { dismiss } = useToast();
  const openId = entry?.id;
  useEffect(() => {
    if (openId) dismiss();
  }, [dismiss, openId]);
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const shown = entry || last;

  return (
    <Sheet open={Boolean(entry)} onOpenChange={(open) => !open && onClose()} title={recordTitle(author)}>
      {shown && (
        <div className="space-y-5">
          <div className="flex min-w-0 gap-4">
            <Poster src={shown.game.image_url} title={shown.game.title} gameId={shown.game.id} className="w-24" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <h3 className="font-display text-title3 text-label [overflow-wrap:anywhere]">{shown.game.title}</h3>
              <p className="text-subhead text-label-2">{registroDateLabel(shown, todayISO())}</p>
              <Stars rating={shown.rating} />
              <p className="text-footnote text-label-2">
                {[shown.status_after && GAME_STATUS_LABELS[shown.status_after], shown.platform].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          {shown.review && <ReviewText key={shown.id} text={shown.review} masked={shown.spoiler} />}
          <ButtonLink href={gameHref(shown.game.id)} variant="gray" block>
            <Gamepad2 aria-hidden />
            {profileLabels.seeGame}
          </ButtonLink>
        </div>
      )}
    </Sheet>
  );
});
