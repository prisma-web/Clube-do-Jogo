"use client";

import { memo } from "react";
import { Clock3, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { LocalNote } from "@/lib/types";
import { formatClock } from "@/lib/when";
import { cn } from "@/lib/utils";

/**
 * One entry of the journal: time, text and the attached image, on its own card. Read-only entries
 * (cycle snapshots) have no menu.
 */
export const NoteEntry = memo(function NoteEntry({
  note,
  pending,
  editing,
  onOpenImage,
  onEdit,
  onDelete,
}: {
  note: LocalNote;
  /** Saved on this device, not on the server yet. */
  pending?: boolean;
  /** Loaded in the composer. */
  editing?: boolean;
  onOpenImage?: (note: LocalNote) => void;
  onEdit?: (note: LocalNote) => void;
  onDelete?: (note: LocalNote) => void;
}) {
  const edited = note.updatedAt !== note.createdAt;
  return (
    <article
      id={`note-${note.id}`}
      aria-label={`Anotação das ${formatClock(note.createdAt)}`}
      className={cn(
        "card relative scroll-mt-24 px-4 pb-4 pt-2.5",
        // An outline: themed cards already use their box-shadow.
        editing && "outline-2 outline-offset-2 outline-accent",
      )}
    >
      <header className="flex min-h-8 items-center gap-1.5 text-footnote text-label-3">
        <time dateTime={note.createdAt} className="tabular">
          {formatClock(note.createdAt)}
        </time>
        {edited && <span>· editada</span>}
        {pending && (
          <span className="inline-flex items-center gap-1 tone-warning tone-text">
            · <Clock3 aria-hidden className="size-3.5" />
            Aguardando envio
          </span>
        )}
        {editing && <span className="font-medium text-accent-text">· editando</span>}
        {onEdit && onDelete && (
          <Menu>
            <MenuTrigger asChild>
              <IconButton label="Opções da anotação" size="sm" variant="plain" className="-mr-2 ml-auto">
                <Ellipsis />
              </IconButton>
            </MenuTrigger>
            {/* The focus goes to the composer (edit) or to the alert (delete), not back to this button. */}
            <MenuContent className="min-w-48" onCloseAutoFocus={(event) => event.preventDefault()}>
              <MenuItem icon={<Pencil />} onSelect={() => onEdit(note)}>
                Editar
              </MenuItem>
              <MenuItem destructive icon={<Trash2 />} onSelect={() => onDelete(note)}>
                Excluir
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
      </header>
      {note.body && (
        <p className="mt-1 whitespace-pre-wrap break-words text-body leading-relaxed text-label [overflow-wrap:anywhere]">
          {note.body}
        </p>
      )}
      {note.imageDataUrl && (
        <button
          type="button"
          onClick={() => onOpenImage?.(note)}
          aria-label="Abrir imagem da anotação"
          className="group mt-3 block w-full cursor-zoom-in overflow-hidden rounded-[min(var(--r-card),14px)] bg-fill-4"
        >
          <img
            src={note.imageDataUrl}
            alt=""
            decoding="async"
            className="block aspect-[4/3] max-h-[26rem] w-full object-cover transition-transform duration-300 group-hover:scale-[1.015] sm:aspect-video"
          />
        </button>
      )}
    </article>
  );
});
