"use client";

import { useEffect, useState } from "react";
import { Gamepad2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { GAME_STATUS_LABELS, formatStarsNumber } from "@clube-do-jogo/domain";
import { Button, ButtonLink } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { replaceUrlParams, useUrlDialog } from "@/hooks/use-url-state";
import { formatDay, type DiaryEntry } from "@/lib/diary";
import { LogGameSheet } from "./log-game-sheet";
import { ReviewText, VisibilityTag, gameHref } from "./parts";
import { useProfileAudience } from "./profile-audience";
import { personal, useDiary } from "./scope";
import { LikedMark, Stars } from "./stars";
import { useDiaryActions } from "./use-diary-actions";

/**
 * The entry sheet as URL state (`?modal=registro&item=<entry id>`), so Back from "Ver o jogo"
 * reopens it. The entry is looked up in `entries` (the cached diary); once they are loaded, an id
 * that is not there (deleted, or on a page not loaded since a reload) closes the sheet quietly.
 */
export function useLogDetailUrl(entries: readonly DiaryEntry[] | undefined) {
  const dialog = useUrlDialog("registro");
  const id = dialog.open ? dialog.getParam("item") : null;
  const entry = (id && entries?.find((candidate) => candidate.id === id)) || null;
  const missing = Boolean(id && entries && !entry);
  useEffect(() => {
    if (missing) replaceUrlParams({ modal: null, item: null });
  }, [missing]);
  return { entry, show: (next: DiaryEntry) => dialog.show({ item: next.id }), close: dialog.close };
}

/**
 * One diary entry in full: the session's date, rating, ♥, status, platform and review. Your own entry
 * can be edited or deleted (the toast offers "Desfazer"); someone else's review marked as spoiler
 * stays masked until you ask.
 */
export const LogDetailSheet = personal(function LogDetailSheet({
  entry,
  onClose,
  author,
}: {
  /** The entry to show; `null` closes the sheet. */
  entry: DiaryEntry | null;
  onClose: () => void;
  /** Name of the author, for someone else's entry. */
  author?: string | null;
}) {
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const { dismiss } = useToast();
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  // A toast still on screen (e.g. "Registrado · Desfazer") would sit over this sheet's actions on the phone.
  const openId = entry?.id;
  useEffect(() => {
    if (openId) dismiss();
  }, [dismiss, openId]);
  // Keeps the last entry on screen while the sheet animates out.
  const [last, setLast] = useState(entry);
  if (entry && entry !== last) setLast(entry);
  const shown = entry || last;
  // In "Ver como os outros veem" your own entry reads as a visitor's: no edit, spoilers masked.
  const own = !useProfileAudience() && shown?.user_id === userId;

  return (
    <>
      <Sheet open={Boolean(entry)} onOpenChange={(open) => !open && onClose()} title={!own && author ? `Registro de ${author}` : "Registro"}>
        {shown && (
          <div className="space-y-5">
            <div className="flex min-w-0 gap-4">
              <Poster src={shown.game.image_url} title={shown.game.title} className="w-24" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <h3 className="font-display text-title3 text-label [overflow-wrap:anywhere]">{shown.game.title}</h3>
                <p className="text-subhead text-label-2">{formatDay(shown.played_on)}</p>
                <div className="flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1">
                  {shown.rating ? (
                    <>
                      <Stars rating={shown.rating} />
                      <span className="tabular text-subhead text-label-2">{formatStarsNumber(shown.rating)}</span>
                    </>
                  ) : (
                    <span className="text-subhead text-label-2">Sem nota</span>
                  )}
                  {shown.liked && (
                    <span className="inline-flex items-center gap-1 text-subhead text-label-2">
                      <LikedMark />
                      Curtiu
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote text-label-2">
                  {shown.status_after && <span>{GAME_STATUS_LABELS[shown.status_after]}</span>}
                  {shown.replay && (
                    <span className="inline-flex items-center gap-1">
                      <RotateCcw aria-hidden className="size-3.5" />
                      Rejogando
                    </span>
                  )}
                  {shown.platform && <span className="truncate">{shown.platform}</span>}
                  {own && <VisibilityTag visibility={shown.visibility} />}
                </div>
              </div>
            </div>

            {shown.review ? (
              <ReviewText key={shown.id} text={shown.review} masked={shown.spoiler && !own} />
            ) : (
              own && <p className="text-subhead text-label-2">Sem resenha.</p>
            )}

            <div className="grid grid-cols-2 gap-2">
              {own ? (
                <>
                  <Button
                    variant="tinted"
                    onClick={() => {
                      setEditing(shown);
                      onClose();
                    }}
                  >
                    <Pencil aria-hidden />
                    Editar
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      onClose();
                      void actions.removeLog(shown);
                    }}
                  >
                    <Trash2 aria-hidden />
                    Excluir
                  </Button>
                </>
              ) : null}
              <ButtonLink href={gameHref(shown.game.id)} variant="gray" className="col-span-2">
                <Gamepad2 aria-hidden />
                Ver o jogo
              </ButtonLink>
            </div>
          </div>
        )}
      </Sheet>
      <LogGameSheet open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)} entry={editing} />
    </>
  );
});
