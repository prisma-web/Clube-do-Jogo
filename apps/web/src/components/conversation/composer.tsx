"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, Check, CornerUpLeft, Pencil, TriangleAlert, X } from "lucide-react";
import {
  composeBody,
  decomposeBody,
  previewText,
  SPOILER_HINT_MAX_LENGTH,
  spoilerLabels,
  type MentionPerson,
  type MessageSpoiler,
  type ThreadMessage,
} from "@clube-do-jogo/domain";
import {
  MESSAGE_MAX_LENGTH,
  filterMentionCandidates,
  mentionName,
  mentionQueryAt,
} from "@clube-do-jogo/domain/mentions";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { useTabSlideActive } from "@/components/ui/tab-swipe";
import { useToast } from "@/components/ui/toast";
import type { AvatarCrop } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface MentionCandidate {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_crop?: AvatarCrop | null;
}

const drafts = new Map<string, { text: string; picked: MentionPerson[] }>();

export function ComposerDock({
  anchor,
  onHeight,
  children,
}: {
  anchor: HTMLElement | null;
  onHeight: (height: number) => void;
  children: React.ReactNode;
}) {
  const dock = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const report = useRef(onHeight);
  useEffect(() => {
    report.current = onHeight;
  });

  useLayoutEffect(() => {
    if (!anchor) return;
    const measure = () => {
      const rect = anchor.getBoundingClientRect();
      setBox((current) =>
        current && Math.abs(current.left - rect.left) < 0.5 && Math.abs(current.width - rect.width) < 0.5
          ? current
          : { left: rect.left, width: rect.width },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    observer.observe(document.documentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [anchor]);

  const shown = useTabSlideActive();
  const mounted = Boolean(box) && shown;
  useLayoutEffect(() => {
    const element = dock.current;
    if (!element) return;
    const root = document.documentElement;
    const notify = () => {
      root.style.setProperty("--dock-h", `${element.offsetHeight}px`);
      report.current(element.offsetHeight);
    };
    notify();
    const observer = new ResizeObserver(notify);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--dock-h");
    };
  }, [mounted]);

  if (!box || !shown) return null;
  return createPortal(
    <div
      ref={dock}
      data-composer-dock
      style={{ left: box.left, width: box.width }}
      className="fixed z-[45] text-label"
    >
      {children}
    </div>,
    document.body,
  );
}

export function Composer({
  draftKey,
  members,
  myId,
  replyTo,
  editing,
  onCancelReply,
  onCancelEdit,
  onSend,
  onEdit,
  placeholder = "Mensagem",
  focusSignal,
}: {
  draftKey: string;
  members: readonly MentionCandidate[];
  myId: string;
  replyTo: ThreadMessage | null;
  editing: ThreadMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSend: (text: string, picked: MentionPerson[], spoiler: MessageSpoiler | null) => Promise<boolean>;
  onEdit: (message: ThreadMessage, text: string, picked: MentionPerson[], spoiler: MessageSpoiler | null) => Promise<boolean>;
  placeholder?: string;
  focusSignal: number;
}) {
  const toast = useToast();
  const listId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(draftKey)?.text || "");
  const [picked, setPicked] = useState<MentionPerson[]>(() => drafts.get(draftKey)?.picked || []);
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [spoiler, setSpoiler] = useState(false);
  const [spoilerHint, setSpoilerHint] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    if (editing) {
      const loaded = decomposeBody(editing.body, editing.mentioned_user_ids);
      setText(loaded.text);
      setPicked(loaded.picked);
      setSpoiler(Boolean(editing.spoiler));
      setSpoilerHint(editing.spoiler_hint || "");
    } else {
      setSpoiler(false);
      setSpoilerHint("");
      setText(drafts.get(draftKey)?.text || "");
      setPicked(drafts.get(draftKey)?.picked || []);
    }
  }

  useEffect(() => {
    if (editingId) return;
    if (text) drafts.set(draftKey, { text, picked });
    else drafts.delete(draftKey);
  }, [draftKey, editingId, picked, text]);

  useEffect(() => {
    if (!focusSignal) return;
    const element = field.current;
    if (!element) return;
    element.focus({ preventScroll: true });
    element.setSelectionRange(element.value.length, element.value.length);
  }, [focusSignal]);

  const pendingCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    if (pendingCaret.current !== null) {
      element.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 148)}px`;
  }, [text]);

  const query = useMemo(() => mentionQueryAt(text, caret), [caret, text]);
  const candidates = useMemo(
    () =>
      query && query.start !== dismissed
        ? filterMentionCandidates(
            members.filter((member) => member.id !== myId),
            query.query,
            6,
          )
        : [],
    [dismissed, members, myId, query],
  );
  const pickerOpen = candidates.length > 0;
  const active = Math.min(activeIndex, Math.max(0, candidates.length - 1));

  function pick(person: MentionCandidate) {
    if (!query) return;
    const insert = `@${mentionName(person.name)} `;
    const next = text.slice(0, query.start) + insert + text.slice(caret);
    const position = query.start + insert.length;
    setText(next);
    setPicked((current) =>
      current.some((item) => item.id === person.id) ? current : [...current, { id: person.id, name: person.name }],
    );
    setCaret(position);
    setActiveIndex(0);
    pendingCaret.current = position;
    field.current?.focus({ preventScroll: true });
  }

  const trimmed = text.trim();
  const tooLong = composeBody(text, picked).body.length > MESSAGE_MAX_LENGTH;

  async function submit() {
    if (!trimmed || busy) return;
    if (tooLong) {
      toast.show({ message: "A mensagem aceita até 4.000 caracteres.", tone: "error" });
      return;
    }
    const sentText = text;
    const sentPicked = picked;
    const sentSpoiler = spoiler ? { hint: spoilerHint.trim() || null } : null;
    if (editing) {
      setBusy(true);
      const saved = await onEdit(editing, sentText, sentPicked, sentSpoiler);
      setBusy(false);
      if (saved) onCancelEdit();
      return;
    }
    setText("");
    setPicked([]);
    setCaret(0);
    setSpoiler(false);
    setSpoilerHint("");
    drafts.delete(draftKey);
    const sent = await onSend(sentText, sentPicked, sentSpoiler);
    if (!sent) {
      setText((current) => current || sentText);
      setPicked((current) => (current.length ? current : sentPicked));
      setSpoiler(Boolean(sentSpoiler));
      setSpoilerHint(sentSpoiler?.hint || "");
    }
  }

  const chip = editing
    ? {
        icon: <Pencil aria-hidden />,
        title: "Editando mensagem",
        text: previewText(editing.body, 90),
        close: onCancelEdit,
        label: "Cancelar edição",
      }
    : replyTo
      ? {
          icon: <CornerUpLeft aria-hidden />,
          title: `Respondendo a ${replyTo.user_id === myId ? "você" : replyTo.author.name}`,
          text: previewText(replyTo.body, 90),
          close: onCancelReply,
          label: "Cancelar resposta",
        }
      : null;

  return (
    <div className="relative">
      {pickerOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Mencionar um membro"
          className="glass-strong absolute inset-x-0 bottom-full z-10 mb-2 max-h-64 overflow-y-auto overscroll-contain rounded-[calc(var(--r-control)+4px)] p-1"
        >
          {candidates.map((person, index) => (
            <li key={person.id} role="presentation">
              <button
                type="button"
                role="option"
                id={`${listId}-${index}`}
                aria-selected={index === active}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pick(person)}
                onMouseEnter={() => setActiveIndex(index)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-control px-2.5 text-left text-body text-label",
                  index === active && "bg-fill-3",
                )}
              >
                <Avatar
                  src={person.avatar_url}
                  crop={person.avatar_crop}
                  name={person.name}
                  className="size-7 text-[10px]"
                />
                <span className="min-w-0 flex-1 truncate">{person.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="glass-strong rounded-[calc(min(var(--r-field),22px)+6px)] p-1.5">
        {chip && (
          <div className="mb-1.5 flex min-h-11 items-center gap-2.5 rounded-[min(var(--r-field),16px)] bg-fill-4 py-1 pl-3 pr-1">
            <span className="shrink-0 text-accent-text [&_svg]:size-4">{chip.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-footnote font-medium text-accent-text">{chip.title}</span>
              <span className="block truncate text-footnote text-label-2">{chip.text}</span>
            </span>
            <IconButton label={chip.label} size="sm" variant="plain" onClick={chip.close}>
              <X />
            </IconButton>
          </div>
        )}
        <div className="flex items-end gap-1.5">
          <textarea
            ref={field}
            rows={1}
            value={text}
            placeholder={placeholder}
            aria-label={editing ? "Editar mensagem" : "Escrever mensagem"}
            aria-autocomplete="list"
            aria-controls={pickerOpen ? listId : undefined}
            aria-activedescendant={pickerOpen ? `${listId}-${active}` : undefined}
            enterKeyHint="enter"
            className="min-h-11 flex-1 resize-none bg-transparent py-2.5 pl-3 pr-1 text-body text-label outline-none placeholder:text-label-3"
            onChange={(event) => {
              setText(event.target.value);
              setCaret(event.target.selectionStart);
              setActiveIndex(0);
              if (
                dismissed !== null &&
                mentionQueryAt(event.target.value, event.target.selectionStart)?.start !== dismissed
              )
                setDismissed(null);
            }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (pickerOpen) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  setActiveIndex((active + step + candidates.length) % candidates.length);
                  return;
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  event.preventDefault();
                  pick(candidates[active]);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setDismissed(query?.start ?? null);
                  return;
                }
              }
              if (event.key === "Escape" && (editing || replyTo)) {
                event.preventDefault();
                if (editing) onCancelEdit();
                else onCancelReply();
                return;
              }
              if (event.key === "Enter" && !event.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <IconButton
            label={spoilerLabels.toggle}
            variant={spoiler ? "tinted" : "plain"}
            aria-pressed={spoiler}
            data-testid="composer-spoiler"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setSpoiler((value) => !value)}
          >
            <TriangleAlert />
          </IconButton>
          <IconButton
            label={editing ? "Salvar edição" : "Enviar mensagem"}
            variant="filled"
            disabled={!trimmed || busy}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void submit()}
          >
            {editing ? <Check /> : <ArrowUp strokeWidth={2.6} />}
          </IconButton>
        </div>
        {spoiler && (
          <label className="flex min-h-11 items-center gap-2 px-3 pb-1 text-footnote text-label-2">
            <span className="shrink-0 font-semibold text-accent-text">{spoilerLabels.toggle}</span>
            <input
              value={spoilerHint}
              maxLength={SPOILER_HINT_MAX_LENGTH}
              placeholder={spoilerLabels.hintPlaceholder}
              aria-label="Aviso de spoiler"
              onChange={(event) => setSpoilerHint(event.target.value)}
              className="min-w-0 flex-1 bg-transparent py-1 text-footnote text-label outline-none placeholder:text-label-3"
            />
          </label>
        )}
        {text.length > MESSAGE_MAX_LENGTH - 400 && (
          <p className={cn("px-3 pb-1 text-caption tabular", tooLong ? "text-sys-red" : "text-label-2")}>
            {text.length.toLocaleString("pt-BR")} de {MESSAGE_MAX_LENGTH.toLocaleString("pt-BR")} caracteres
          </p>
        )}
      </div>
    </div>
  );
}
