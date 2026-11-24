"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NotesConflictResolution } from "@/lib/notes-sync";
import type { LocalNote } from "@/lib/types";
import { formatDate, formatTime } from "@/lib/utils";
import type { GameNotesSync } from "./use-game-notes";

function resolutionLabel(resolution: NotesConflictResolution): string {
  switch (resolution) {
    case "use-local":
      return "Manter minha versão";
    case "use-remote":
      return "Usar versão do servidor";
    case "restore-local":
      return "Restaurar minha versão";
    case "accept-remote-deletion":
      return "Aceitar exclusão";
    default:
      return resolution;
  }
}

function Version({ title, note }: { title: string; note: LocalNote | undefined }) {
  return (
    <div className="rounded-control bg-fill-4 p-3">
      <p className="text-caption font-semibold text-label-2">{title}</p>
      {note ? (
        <>
          {note.imageDataUrl && (
            <img src={note.imageDataUrl} alt="" className="mt-2 h-20 w-full rounded-[8px] object-cover" />
          )}
          <p className="mt-1 whitespace-pre-wrap break-words text-footnote text-label">{note.body || "(sem texto)"}</p>
          <p className="mt-1 text-caption text-label-3">
            {formatDate(note.updatedAt)} · {formatTime(note.updatedAt)}
          </p>
        </>
      ) : (
        <p className="mt-1 text-footnote text-label-2">Removida no servidor.</p>
      )}
    </div>
  );
}

/**
 * Says something only when there is something to say: notes waiting to be sent, a failed sync, or
 * versions that changed on two devices and need a choice. A healthy journal shows nothing here.
 */
export function NotesSyncPanel({ sync }: { sync: GameNotesSync }) {
  const { conflicts, failed, pendingCount, message } = sync;
  const remoteUnreachable = Boolean(sync.result?.remoteReadError);
  if (!conflicts.length && !failed && !pendingCount && !remoteUnreachable) return null;
  return (
    <section
      aria-label="Sincronização das anotações"
      className="space-y-3"
      data-note-sync-conflicts={conflicts.length}
      data-note-sync-errors={(sync.result?.summary.errors || 0) + Number(sync.localCacheError)}
    >
      {(failed || pendingCount > 0 || remoteUnreachable) && (
        <div className="card flex items-start gap-3 p-3.5">
          <span className={failed ? "tone-negative tone-text" : "tone-warning tone-text"}>
            <CloudOff aria-hidden className="mt-0.5 size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-subhead font-semibold text-label">
              {failed
                ? `Falha ao sincronizar${sync.retryCount > 0 ? ` · tentativa ${sync.retryCount}` : ""}`
                : pendingCount === 1
                  ? "1 anotação neste aparelho"
                  : `${pendingCount} anotações neste aparelho`}
            </p>
            <p className="mt-0.5 text-footnote text-label-2">
              {message || "Elas ficam guardadas aqui e são enviadas assim que a conexão voltar."}
            </p>
          </div>
          <Button size="sm" variant="gray" onClick={sync.manualResync} loading={sync.syncing} className="shrink-0">
            <RefreshCw aria-hidden className="size-4" />
            Sincronizar
          </Button>
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="card space-y-3 p-3.5">
          <p className="text-subhead font-semibold tone-warning tone-text">
            {conflicts.length === 1 ? "1 anotação precisa de revisão" : `${conflicts.length} anotações precisam de revisão`}
          </p>
          {conflicts.map((conflict, index) => (
            <div key={conflict.noteId} className={index ? "space-y-2 pt-3 hairline-t" : "space-y-2"}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Version title="Sua versão" note={conflict.local} />
                <Version title="Versão do servidor" note={conflict.remote} />
              </div>
              <div className="flex flex-wrap gap-2">
                {conflict.resolutions.map((resolution) => (
                  <Button
                    key={resolution}
                    size="sm"
                    variant="gray"
                    disabled={sync.resolvingId === conflict.noteId}
                    onClick={() => void sync.resolveConflict(conflict, resolution)}
                  >
                    {sync.resolvingId === conflict.noteId ? "Aplicando…" : resolutionLabel(resolution)}
                  </Button>
                ))}
              </div>
              {sync.conflictErrors[conflict.noteId] && (
                <p className="text-caption font-medium tone-negative tone-text">{sync.conflictErrors[conflict.noteId]}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
