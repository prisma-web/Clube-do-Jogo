"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, Check, CornerUpLeft, Pencil, X } from "lucide-react";
import {
  MESSAGE_MAX_LENGTH,
  filterMentionCandidates,
  mentionName,
  mentionQueryAt,
} from "@clube-do-jogo/domain/mentions";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { ClubMember } from "@/lib/club-members";
import { composeBody, decomposeBody, previewText, type MentionPerson, type ThreadMessage } from "@/lib/conversation";
import { cn } from "@/lib/utils";

type Candidate = Pick<ClubMember, "id" | "name" | "avatar_url" | "avatar_crop">;

/** Unsent text per conversation: leaving the screen and coming back keeps what was being typed. */
const drafts = new Map<string, { text: string; picked: MentionPerson[] }>();

/**
 * Height of the on-screen keyboard over the layout viewport, in px (0 when there is none, or when the
 * browser already shrinks the layout viewport). Lets a fixed bar sit right above the keyboard.
 */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const hidden = document.documentElement.clientHeight - (viewport.offsetTop + viewport.height);
      setInset(hidden > 80 ? Math.round(hidden) : 0);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * Pins its children to the bottom of the screen, above the tab bar on phones, aligned with `anchor` (the
 * conversation column). It is rendered in the body: inside the page it would sit under the tab bar's
 * scroll-edge fade and move with the page's push transition. Reports its height so the list can reserve
 * the same space at its end.
 */
export function ComposerDock({
  anchor,
  onHeight,
  children,
}: {
  /** The conversation column (null until it is in the page). */
  anchor: HTMLElement | null;
  onHeight: (height: number) => void;
  children: React.ReactNode;
}) {
  const dock = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const keyboard = useKeyboardInset();
  const report = useRef(onHeight);
  useEffect(() => {
    report.current = onHeight;
  });

  // Follows the column: measured before the first paint, then on every resize of the column or window.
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

  const mounted = Boolean(box);
  useLayoutEffect(() => {
    const element = dock.current;
    if (!element) return;
    const notify = () => report.current(element.offsetHeight);
    notify();
    const observer = new ResizeObserver(notify);
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted]);

  if (!box) return null;
  return createPortal(
    <div
      ref={dock}
      data-composer-dock
      style={{ left: box.left, width: box.width, ...(keyboard ? { bottom: keyboard + 8 } : null) }}
      className={cn(
        "fixed z-[45] text-label",
        // Phones: above the floating tab bar; with the keyboard up the tab bar hides, so the bar drops.
        "bottom-[calc(var(--tabbar-h)+max(0.75rem,env(safe-area-inset-bottom))+0.5rem)] coarse:focus-within:bottom-2",
        "min-[900px]:bottom-4",
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * The message field: grows with the text (up to six lines), shows the reply or edit chip above it and the
 * `@` member picker. Enter sends with a keyboard; on touch screens Enter is a line break and the button sends.
 */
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
  /** Identifies the conversation, for the unsent draft. */
  draftKey: string;
  members: readonly Candidate[];
  myId: string;
  replyTo: ThreadMessage | null;
  editing: ThreadMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSend: (text: string, picked: MentionPerson[]) => Promise<boolean>;
  onEdit: (message: ThreadMessage, text: string, picked: MentionPerson[]) => Promise<boolean>;
  placeholder?: string;
  /** Changes when the field should take the focus (reply or edit chosen). */
  focusSignal: number;
}) {
  const toast = useToast();
  const listId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(draftKey)?.text || "");
  const [picked, setPicked] = useState<MentionPerson[]>(() => drafts.get(draftKey)?.picked || []);
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  /** Start of an `@query` the person closed with Esc: stays closed until they type another one. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Editing loads the message into the field; leaving edit mode brings the draft back.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    if (editing) {
      const loaded = decomposeBody(editing.body, editing.mentioned_user_ids);
      setText(loaded.text);
      setPicked(loaded.picked);
    } else {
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

  /** Where the caret goes once the text of a picked mention is in the field. */
  const pendingCaret = useRef<number | null>(null);
  // Grow with the text, up to about six lines.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    if (pendingCaret.current !== null) {
      // Set in the same commit as the new text, so the next keystroke lands after the mention.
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

  function pick(person: Candidate) {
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
    if (editing) {
      setBusy(true);
      const saved = await onEdit(editing, sentText, sentPicked);
      setBusy(false);
      if (saved) onCancelEdit();
      return;
    }
    // The field empties at once (the bubble is already on screen); a failure gives the text back.
    setText("");
    setPicked([]);
    setCaret(0);
    drafts.delete(draftKey);
    const sent = await onSend(sentText, sentPicked);
    if (!sent) {
      setText((current) => current || sentText);
      setPicked((current) => (current.length ? current : sentPicked));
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
                // Keeps the focus (and the keyboard) on the field.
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
            label={editing ? "Salvar edição" : "Enviar mensagem"}
            variant="filled"
            disabled={!trimmed || busy}
            // The keyboard stays open after sending.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void submit()}
          >
            {editing ? <Check /> : <ArrowUp strokeWidth={2.6} />}
          </IconButton>
        </div>
        {text.length > MESSAGE_MAX_LENGTH - 400 && (
          <p className={cn("px-3 pb-1 text-caption tabular", tooLong ? "text-sys-red" : "text-label-2")}>
            {text.length.toLocaleString("pt-BR")} de {MESSAGE_MAX_LENGTH.toLocaleString("pt-BR")} caracteres
          </p>
        )}
      </div>
    </div>
  );
}
