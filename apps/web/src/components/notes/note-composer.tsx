"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Check, ImagePlus, Pencil, X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { NOTE_BODY_MAX_LENGTH } from "@/lib/notes-sync";
import type { LocalNote } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  ACCEPTED_NOTE_IMAGE_TYPES,
  MAX_IMAGE_DATA_URL_LENGTH,
  noteImageProblem,
  prepareNoteImage,
} from "./note-image";

const COUNTER_FROM = NOTE_BODY_MAX_LENGTH - 1000;

export interface NoteDraft {
  body: string;
  imageDataUrl?: string;
}

function readDraft(key: string) {
  try {
    return window.localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeDraft(key: string, text: string) {
  try {
    if (text) window.localStorage.setItem(key, text);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage blocked (private mode): the draft lives only while the page is open.
  }
}

/**
 * The field at the bottom of the journal: text that grows with what is written, an image to attach and
 * the edit chip when an entry is loaded into it. The unsent text survives leaving the page (stored on
 * this device). Enter saves with a keyboard; on touch screens Enter is a line break and the button saves.
 */
export function NoteComposer({
  draftKey,
  disabled,
  editing,
  onCancelEdit,
  onSubmit,
}: {
  draftKey: string;
  /** The notes are still loading: writing is allowed, saving waits. */
  disabled?: boolean;
  editing: LocalNote | null;
  onCancelEdit: () => void;
  /** False when the save was refused: the composer gives the text back. */
  onSubmit: (draft: NoteDraft, editing: LocalNote | null) => Promise<boolean>;
}) {
  const toast = useToast();
  const field = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string>();
  const [imageError, setImageError] = useState("");
  const [preparingImage, setPreparingImage] = useState(false);
  const imagePick = useRef(0);
  const current = useRef({ body, imageDataUrl });
  useEffect(() => {
    current.current = { body, imageDataUrl };
  });

  // The saved draft comes back after mount (localStorage is not there on the server render).
  useEffect(() => {
    const draft = readDraft(draftKey);
    if (draft) void Promise.resolve().then(() => setBody((value) => value || draft));
  }, [draftKey]);

  // Editing loads the entry into the field; leaving edit mode brings the draft back.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setPreparingImage(false);
    setImageError("");
    setBody(editing ? editing.body : readDraft(draftKey));
    setImageDataUrl(editing?.imageDataUrl);
  }

  // An image still being prepared belonged to the previous entry.
  useEffect(() => {
    imagePick.current += 1;
  }, [editingId]);

  useEffect(() => {
    if (!editingId) writeDraft(draftKey, body);
  }, [body, draftKey, editingId]);

  useEffect(() => {
    if (!editingId) return;
    const element = field.current;
    element?.focus({ preventScroll: true });
    element?.setSelectionRange(element.value.length, element.value.length);
  }, [editingId]);

  // Grows with the text, up to about a third of the screen.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, Math.max(148, window.innerHeight * 0.34))}px`;
  }, [body]);

  async function pickImage(file?: File) {
    if (!file) return;
    const problem = noteImageProblem(file);
    if (problem) {
      setImageError(problem);
      return;
    }
    const pick = ++imagePick.current;
    setImageError("");
    setPreparingImage(true);
    try {
      const dataUrl = await prepareNoteImage(file);
      if (pick !== imagePick.current) return;
      if (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
        setImageError("Esta imagem ficou grande demais. Escolha outra.");
        return;
      }
      setImageDataUrl(dataUrl);
    } catch {
      if (pick === imagePick.current) setImageError("Não foi possível ler a imagem. Escolha outra.");
    } finally {
      if (pick === imagePick.current) setPreparingImage(false);
    }
  }

  const trimmed = body.trim();
  const canSave = Boolean(trimmed || imageDataUrl) && !preparingImage && !disabled;

  async function submit() {
    if (!canSave) return;
    if (trimmed.length > NOTE_BODY_MAX_LENGTH) {
      toast.show({ message: "A anotação pode ter até 10.000 caracteres.", tone: "error" });
      return;
    }
    const sent = { body: trimmed, imageDataUrl };
    const sentEditing = editing;
    const previousBody = body;
    // The field empties at once (the entry is already on screen); a refusal gives it back.
    setBody("");
    setImageDataUrl(undefined);
    setImageError("");
    if (sentEditing) onCancelEdit();
    const saved = await onSubmit(sent, sentEditing);
    // Only into an empty field: the person may already be writing the next entry.
    if (!saved && !current.current.body && !current.current.imageDataUrl) {
      setBody(previousBody);
      setImageDataUrl(sent.imageDataUrl);
    }
  }

  return (
    <div className="glass-strong rounded-[calc(min(var(--r-field),22px)+6px)] p-1.5 text-label">
      {editing && (
        <div className="mb-1.5 flex min-h-11 items-center gap-2.5 rounded-[min(var(--r-field),16px)] bg-fill-4 py-1 pl-3 pr-1">
          <Pencil aria-hidden className="size-4 shrink-0 text-accent-text" />
          <span className="min-w-0 flex-1 truncate text-footnote font-medium text-accent-text">Editando anotação</span>
          <IconButton label="Cancelar edição" size="sm" variant="plain" onClick={onCancelEdit}>
            <X />
          </IconButton>
        </div>
      )}
      {(imageDataUrl || preparingImage || imageError) && (
        <div className="flex items-center gap-3 px-1.5 pb-1.5 pt-1">
          {imageDataUrl && (
            <div className="relative">
              <img src={imageDataUrl} alt="Imagem anexada" className="h-16 max-w-32 rounded-[10px] object-cover" />
              <button
                type="button"
                aria-label="Remover imagem"
                onClick={() => setImageDataUrl(undefined)}
                className="hit glass absolute -right-2 -top-2 grid size-6 place-items-center rounded-full text-label"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {preparingImage && <span className="text-caption font-medium text-label-2">Preparando imagem…</span>}
          {imageError && <span className="text-caption font-medium tone-negative tone-text">{imageError}</span>}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <label
          title={imageDataUrl ? "Trocar imagem" : "Anexar imagem"}
          className="hit grid size-11 shrink-0 cursor-pointer place-items-center rounded-button text-label-2 transition-colors hover:bg-fill-4 hover:text-label focus-within:shadow-[0_0_0_2px_var(--accent)]"
        >
          <ImagePlus aria-hidden className="size-5" />
          <input
            type="file"
            accept={ACCEPTED_NOTE_IMAGE_TYPES.join(",")}
            aria-label={imageDataUrl ? "Trocar imagem" : "Anexar imagem"}
            className="sr-only"
            onChange={(event) => {
              void pickImage(event.target.files?.[0]);
              // Allows picking the same file again after removing it or after an error.
              event.target.value = "";
            }}
          />
        </label>
        <textarea
          ref={field}
          rows={1}
          value={body}
          maxLength={NOTE_BODY_MAX_LENGTH}
          placeholder="Escreva uma anotação…"
          aria-label={editing ? "Editar anotação" : "Nova anotação"}
          enterKeyHint="enter"
          className="min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-body text-label outline-none placeholder:text-label-3"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && editing) {
              event.preventDefault();
              onCancelEdit();
              return;
            }
            if (event.key === "Enter" && !event.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <IconButton
          label={editing ? "Salvar edição" : "Salvar anotação"}
          variant="filled"
          disabled={!canSave}
          // The keyboard stays open after saving.
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => void submit()}
        >
          {editing ? <Check /> : <ArrowUp strokeWidth={2.6} />}
        </IconButton>
      </div>
      {body.length >= COUNTER_FROM && (
        <p
          className={cn(
            "px-3 pb-1 text-right text-caption tabular",
            body.length >= NOTE_BODY_MAX_LENGTH ? "tone-negative tone-text" : "text-label-2",
          )}
        >
          {body.length.toLocaleString("pt-BR")} de {NOTE_BODY_MAX_LENGTH.toLocaleString("pt-BR")} caracteres
        </p>
      )}
    </div>
  );
}
