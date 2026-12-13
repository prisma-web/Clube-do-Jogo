"use client";

import { useEffect, useId, useRef } from "react";
import { usePathname } from "next/navigation";
import { GAME_STATUS_LABELS, canWant } from "@clube-do-jogo/domain";
import { GamePicker } from "@/components/diary/game-picker";
import { personal } from "@/components/diary/scope";
import { useFavoriteActions, useGameRegistros, useRegistroActions } from "@clube-do-jogo/client";
import { Button } from "@/components/ui/button";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import type { DiaryGame } from "@clube-do-jogo/data";
import { RegistroActions } from "./registro-actions";
import { RegistroFormFields } from "./registro-form";
import { RegistroRow } from "./registro-row";
import { closeRegistroSheet, openRegistroSheet, useRegistroSheet } from "./registro-store";
import { useGameActions } from "./use-game-actions";

function GameMoment({ game }: { game: DiaryGame }) {
  const registros = useGameRegistros(game.id);
  const { want, edit } = useGameActions();
  const status = registros.data?.status ?? null;
  const latest = registros.data?.registros[0];
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center gap-3">
        <Poster src={game.image_url} title={game.title} thumb className="w-12" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">{game.title}</p>
          <p className="min-h-[1.125rem] text-footnote text-label-2">{status ? GAME_STATUS_LABELS[status] : game.release_year}</p>
        </div>
        <Button variant="plain" size="sm" onClick={() => openRegistroSheet({ kind: "pick" })}>
          Trocar
        </Button>
      </div>
      <div className="min-h-11">
        {registros.data && (
          <RegistroActions game={game} registros={registros.data} onRun={(action) => !action.opensForm && closeRegistroSheet()} />
        )}
      </div>
      {registros.data && canWant(status) && (
        <Button
          variant={status ? "tinted" : "gray"}
          block
          onClick={() => {
            closeRegistroSheet();
            void want(game, !status);
          }}
        >
          {status ? `Tirar de ${GAME_STATUS_LABELS.want}` : GAME_STATUS_LABELS.want}
        </Button>
      )}
      {latest && (
        <ul className="card overflow-hidden">
          <RegistroRow registro={latest} onOpen={() => void edit(game, latest)} />
        </ul>
      )}
    </div>
  );
}

export const RegistroSheet = personal(function RegistroSheet() {
  const { open, step, seq } = useRegistroSheet();
  const formId = useId();
  const pathname = usePathname();
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    closeRegistroSheet();
  }, [pathname]);
  const { saveForm, remove } = useRegistroActions();
  const { setFavorite } = useFavoriteActions();

  const form = step.kind === "form" ? step : null;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && closeRegistroSheet()}
      title={form?.title ?? "Registrar um jogo"}
      cancel={Boolean(form)}
      trailing={
        form && (
          <Button type="submit" form={formId} size="sm">
            Salvar
          </Button>
        )
      }
    >
      {form ? (
        <RegistroFormFields
          key={seq}
          formId={formId}
          draft={form}
          onSave={(next, favorite) => {
            closeRegistroSheet();
            saveForm(form.game, next, form.before, {
              onFail: (error) => openRegistroSheet({ ...form, form: next, favorite, error }),
            });
            if (favorite !== undefined) void setFavorite(form.game, favorite, { quiet: true });
          }}
          onRemove={(registro) => {
            closeRegistroSheet();
            remove(form.game, registro, form.before);
          }}
        />
      ) : step.kind === "moment" ? (
        <GameMoment key={step.game.id} game={step.game} />
      ) : (
        <GamePicker onPick={(game) => openRegistroSheet({ kind: "moment", game })} />
      )}
    </Sheet>
  );
});
