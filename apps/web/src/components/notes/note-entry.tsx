"use client";

import { memo, useState, useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { Clock3, CloudOff, Ellipsis, Images, Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { LocalNote } from "@/lib/types";
import { formatClock } from "@/lib/when";
import { cn } from "@/lib/utils";
import { hasNoteImage, NOTE_THUMB_FALLBACK_RATIO, noteImageSource, notesJournalLabels, noteThumbRatio } from "@clube-do-jogo/domain";

const thumbLooks = new Map<string, { ratio: number; color?: string }>();

function averageColor(image: HTMLImageElement) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.drawImage(image, 0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${r} ${g} ${b})`;
  } catch {
    return undefined;
  }
}

function NoteThumb({ note, src, onOpen }: { note: LocalNote; src: string; onOpen?: (note: LocalNote) => void }) {
  const key = `${note.id}:${note.updatedAt}`;
  const [look, setLook] = useState(() => thumbLooks.get(key));
  return (
    <button
      type="button"
      onClick={() => onOpen?.(note)}
      aria-label="Abrir imagem da anotação"
      className="group relative mt-3 block h-44 max-w-full cursor-zoom-in overflow-hidden rounded-[min(var(--r-card),14px)] bg-fill-4 focus-visible:outline-offset-[-3px] sm:h-56"
      style={{ aspectRatio: look?.ratio ?? NOTE_THUMB_FALLBACK_RATIO, backgroundColor: look?.color }}
    >
      <img
        src={src}
        alt=""
        decoding="async"
        onLoad={(event) => {
          if (thumbLooks.has(key)) return;
          const image = event.currentTarget;
          const next = { ratio: noteThumbRatio(image.naturalWidth, image.naturalHeight), color: averageColor(image) };
          thumbLooks.set(key, next);
          setLook(next);
        }}
        className="block size-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
      />
    </button>
  );
}

const subscribeOnline = (listener: () => void) => onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

function MissingNoteThumb() {
  const online = useSyncExternalStore(subscribeOnline, isOnline, () => true);
  return (
    <div
      role="img"
      aria-label={online ? notesJournalLabels.imageLoading : notesJournalLabels.imageOffline}
      className="mt-3 flex h-44 max-w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[min(var(--r-card),14px)] bg-fill-4 px-4 text-label-3 sm:h-56"
      style={{ aspectRatio: NOTE_THUMB_FALLBACK_RATIO }}
    >
      {online ? <Images className="size-5" aria-hidden /> : <CloudOff className="size-5" aria-hidden />}
      {!online && <span className="text-center text-footnote text-label-2">{notesJournalLabels.imageOffline}</span>}
    </div>
  );
}

export const NoteEntry = memo(function NoteEntry({
  note,
  pending,
  editing,
  highlighted,
  imageUrls,
  onOpenImage,
  onEdit,
  onDelete,
}: {
  note: LocalNote;
  pending?: boolean;
  editing?: boolean;
  highlighted?: boolean;
  imageUrls?: ReadonlyMap<string, string>;
  onOpenImage?: (note: LocalNote) => void;
  onEdit?: (note: LocalNote) => void;
  onDelete?: (note: LocalNote) => void;
}) {
  const edited = note.updatedAt !== note.createdAt;
  const image = noteImageSource(note, imageUrls);
  return (
    <article
      id={`note-${note.id}`}
      aria-label={`Anotação das ${formatClock(note.createdAt)}`}
      className={cn(
        "card relative scroll-mt-24 px-4 pb-4 pt-2.5",
        editing && "outline-2 outline-offset-[-2px] outline-accent",
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] bg-accent-soft transition-opacity duration-700"
        style={{ opacity: highlighted ? 1 : 0 }}
      />
      <header className="relative flex min-h-8 items-center gap-1.5 text-footnote text-label-3">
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
        <p className="relative mt-1 whitespace-pre-wrap break-words text-body leading-relaxed text-label [overflow-wrap:anywhere]">
          {note.body}
        </p>
      )}
      {image ? <NoteThumb key={note.updatedAt} note={note} src={image} onOpen={onOpenImage} /> : hasNoteImage(note) && <MissingNoteThumb />}
    </article>
  );
});
