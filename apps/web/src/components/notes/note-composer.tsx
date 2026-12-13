"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ImagePlus, Pencil, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { NOTE_BODY_COUNTER_FROM, NOTE_BODY_MAX_LENGTH, noteImageLabels, noteImageSource, noteSceneReference } from "@clube-do-jogo/domain";
import { useWebNoteImageUrls } from "@/lib/note-images";
import type { LocalNote } from "@/lib/types";
import { cn } from "@/lib/utils";
import { readDraftImage, writeDraftImage } from "./draft-image";
import {
  ACCEPTED_NOTE_IMAGE_TYPES,
  MAX_IMAGE_DATA_URL_LENGTH,
  noteImageProblem,
  pastedImageFile,
  prepareNoteImage,
  prepareNoteImageFromUrl,
} from "./note-image";
import { clearNoteStart, peekNoteStart, type NoteStart } from "./note-start";

const COUNTER_FROM = NOTE_BODY_COUNTER_FROM;
const FOLD_DELAY_MS = 350;

export interface NoteDraft {
  body: string;
  imageDataUrl?: string;
  imageKey?: string;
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
  }
}

function keepFocus(event: { preventDefault: () => void }) {
  event.preventDefault();
}

function sceneReference(start: NoteStart) {
  return noteSceneReference(start.scene);
}

export function NoteComposer({
  gameId,
  draftKey,
  disabled,
  editing,
  onCancelEdit,
  onSubmit,
}: {
  gameId: string;
  draftKey: string;
  disabled?: boolean;
  editing: LocalNote | null;
  onCancelEdit: () => void;
  onSubmit: (draft: NoteDraft, editing: LocalNote | null) => Promise<boolean>;
}) {
  const toast = useToast();
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [body, setBody] = useState("");
  const [draftImage, setDraftImage] = useState<string>();
  const [editImage, setEditImage] = useState<string>();
  const [editImageKey, setEditImageKey] = useState<string>();
  const [draftImageLoaded, setDraftImageLoaded] = useState(false);
  const [start] = useState(() => peekNoteStart(gameId));
  const [scene, setScene] = useState<NoteStart | null>(start);
  const [imageError, setImageError] = useState("");
  const [preparingImage, setPreparingImage] = useState(Boolean(start));
  const [focused, setFocused] = useState(false);
  const fold = useRef<number | undefined>(undefined);
  const imagePick = useRef(0);
  const imageDataUrl = editing ? editImage : draftImage;
  const setImageDataUrl = editing ? setEditImage : setDraftImage;
  const imageKey = editing ? editImageKey : undefined;
  const keyedImage = useWebNoteImageUrls(imageKey ? [{ imageKey }] : []);
  const attached = Boolean(imageDataUrl || imageKey);
  const current = useRef({ body, attached });
  useEffect(() => {
    current.current = { body, attached };
  });
  useEffect(() => () => window.clearTimeout(fold.current), []);

  const imageDraftKey = `${draftKey}:image`;
  useEffect(() => {
    const draft = readDraft(draftKey);
    if (draft) void Promise.resolve().then(() => setBody((value) => value || draft));
    let live = true;
    void readDraftImage(imageDraftKey).then((stored) => {
      if (!live) return;
      if (stored) setDraftImage((value) => value ?? stored);
      setDraftImageLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [draftKey, imageDraftKey]);

  useEffect(() => {
    if (draftImageLoaded) void writeDraftImage(imageDraftKey, draftImage);
  }, [draftImage, draftImageLoaded, imageDraftKey]);

  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setPreparingImage(false);
    setImageError("");
    setScene(null);
    setBody(editing ? editing.body : readDraft(draftKey));
    setEditImage(editing?.imageDataUrl);
    setEditImageKey(editing?.imageKey);
  }

  const pickedFor = useRef(editingId);
  useEffect(() => {
    if (pickedFor.current === editingId) return;
    pickedFor.current = editingId;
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

  useEffect(() => {
    if (!start) return;
    clearNoteStart(gameId);
    const pick = ++imagePick.current;
    window.setTimeout(() => field.current?.focus({ preventScroll: true }), 50);
    prepareNoteImageFromUrl(start.imageUrl)
      .then((dataUrl) => {
        if (pick === imagePick.current) setDraftImage(dataUrl);
      })
      .catch(() => {
        if (pick !== imagePick.current) return;
        setImageError("Não deu para anexar esta imagem; a anotação cita a cena.");
        setBody((value) => (value.startsWith(sceneReference(start)) ? value : sceneReference(start) + value));
      })
      .finally(() => {
        if (pick !== imagePick.current) return;
        setPreparingImage(false);
        setScene(null);
      });
  }, [gameId, start]);

  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, Math.max(148, window.innerHeight * 0.34))}px`;
  }, [body, focused]);

  async function pickImage(file?: File) {
    if (!file) return;
    const problem = noteImageProblem(file);
    if (problem) {
      setImageError(problem);
      return;
    }
    const pick = ++imagePick.current;
    const apply = setImageDataUrl;
    setImageError("");
    setScene(null);
    setPreparingImage(true);
    try {
      const dataUrl = await prepareNoteImage(file);
      if (pick !== imagePick.current) return;
      if (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
        setImageError(noteImageLabels.tooLarge);
        return;
      }
      apply(dataUrl);
      setEditImageKey(undefined);
    } catch {
      if (pick === imagePick.current) setImageError(noteImageLabels.unreadable);
    } finally {
      if (pick === imagePick.current) setPreparingImage(false);
    }
  }

  const trimmed = body.trim();
  const canSave = Boolean(trimmed || attached) && !preparingImage && !disabled;
  const open = focused || Boolean(body || attached || preparingImage || imageError || editing);

  async function submit() {
    if (!canSave) return;
    if (trimmed.length > NOTE_BODY_MAX_LENGTH) {
      toast.show({ message: "A anotação pode ter até 10.000 caracteres.", tone: "error" });
      return;
    }
    const sent = { body: trimmed, imageDataUrl, imageKey };
    const sentEditing = editing;
    const previousBody = body;
    setBody("");
    setImageDataUrl(undefined);
    setEditImageKey(undefined);
    setImageError("");
    if (sentEditing) onCancelEdit();
    const saved = await onSubmit(sent, sentEditing);
    if (!saved && !current.current.body && !current.current.attached) {
      setBody(previousBody);
      if (sentEditing) {
        setEditImage(sent.imageDataUrl);
        setEditImageKey(sent.imageKey);
      } else setDraftImage(sent.imageDataUrl);
    }
  }

  const attachLabel = attached ? "Trocar imagem" : "Anexar imagem";
  const attach = (
    <button
      type="button"
      aria-label={attachLabel}
      title={attachLabel}
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
      onClick={() => picker.current?.click()}
      className="hit grid size-11 shrink-0 place-items-center rounded-button text-label-2 transition-colors hover:bg-fill-4 hover:text-label"
    >
      <ImagePlus aria-hidden className="size-5" />
    </button>
  );
  const preview = noteImageSource({ imageDataUrl, imageKey }, keyedImage) || (preparingImage ? scene?.imageUrl : undefined);

  return (
    <div className="glass-strong rounded-[calc(min(var(--r-field),22px)+6px)] p-1.5 text-label">
      <input
        ref={picker}
        type="file"
        hidden
        accept={ACCEPTED_NOTE_IMAGE_TYPES.join(",")}
        onChange={(event) => {
          void pickImage(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {editing && (
        <div className="mb-1.5 flex min-h-11 items-center gap-2.5 rounded-[min(var(--r-field),16px)] bg-fill-4 py-1 pl-3 pr-1">
          <Pencil aria-hidden className="size-4 shrink-0 text-accent-text" />
          <span className="min-w-0 flex-1 truncate text-footnote font-medium text-accent-text">Editando anotação</span>
          <IconButton label="Cancelar edição" size="sm" variant="plain" onClick={onCancelEdit}>
            <X />
          </IconButton>
        </div>
      )}
      {(preview || preparingImage || imageError) && (
        <div className="flex items-center gap-3 px-1.5 pb-1.5 pt-2">
          {preview && (
            <div className="relative shrink-0">
              <img
                src={preview}
                alt={attached ? "Imagem anexada" : "Cena da galeria"}
                className={cn("h-16 max-w-32 rounded-[10px] bg-fill-4 object-cover", !attached && "opacity-70")}
              />
              {attached && (
                <button
                  type="button"
                  aria-label="Remover imagem"
                  onPointerDown={keepFocus}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setImageDataUrl(undefined);
                    setEditImageKey(undefined);
                  }}
                  className="hit glass absolute -right-2 -top-2 grid size-6 place-items-center rounded-full text-label"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          )}
          {preparingImage && <span className="text-caption font-medium text-label-2">Preparando imagem…</span>}
          {imageError && <span className="text-caption font-medium tone-negative tone-text">{imageError}</span>}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        {!open && attach}
        <textarea
          ref={field}
          rows={1}
          value={body}
          maxLength={NOTE_BODY_MAX_LENGTH}
          placeholder={preview ? "Escreva sobre isto…" : "Escreva uma anotação…"}
          aria-label={editing ? "Editar anotação" : "Nova anotação"}
          enterKeyHint="enter"
          className={cn(
            "min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-body text-label outline-none placeholder:text-label-3",
            open ? "min-h-[5.25rem] px-2.5" : "px-1",
          )}
          onChange={(event) => setBody(event.target.value)}
          onFocus={() => {
            window.clearTimeout(fold.current);
            setFocused(true);
          }}
          onBlur={() => {
            window.clearTimeout(fold.current);
            fold.current = window.setTimeout(() => setFocused(false), FOLD_DELAY_MS);
          }}
          onPaste={(event) => {
            const file = pastedImageFile(event.clipboardData);
            if (!file) return;
            event.preventDefault();
            void pickImage(file);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              if (editing) onCancelEdit();
              else event.currentTarget.blur();
              return;
            }
            if (
              event.key === "Enter" &&
              (event.metaKey ||
                event.ctrlKey ||
                (!event.shiftKey && !window.matchMedia("(pointer: coarse)").matches))
            ) {
              event.preventDefault();
              void submit();
            }
          }}
        />
      </div>
      {open && (
        <div className="flex items-center gap-2 pt-0.5">
          {attach}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-right text-caption tabular",
              body.length >= NOTE_BODY_MAX_LENGTH ? "tone-negative tone-text" : "text-label-2",
            )}
          >
            {body.length >= COUNTER_FROM &&
              `${body.length.toLocaleString("pt-BR")} de ${NOTE_BODY_MAX_LENGTH.toLocaleString("pt-BR")}`}
          </span>
          <Button disabled={!canSave} onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={() => void submit()}>
            {editing ? "Salvar" : "Adicionar"}
          </Button>
        </div>
      )}
    </div>
  );
}
