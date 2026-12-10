"use client";

import { useRef, useState } from "react";
import { EmojiPicker as Picker, type Emoji, type EmojiPickerListComponents } from "frimousse";
import { Apple, Flag, Lightbulb, PawPrint, Plane, Search, Shapes, Smile, UserRound, Volleyball } from "lucide-react";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { label: "Sorrisos e emoção", icon: Smile },
  { label: "Pessoas e corpo", icon: UserRound },
  { label: "Animais e natureza", icon: PawPrint },
  { label: "Comida e bebida", icon: Apple },
  { label: "Viagens e lugares", icon: Plane },
  { label: "Atividades", icon: Volleyball },
  { label: "Objetos", icon: Lightbulb },
  { label: "Símbolos", icon: Shapes },
  { label: "Bandeiras", icon: Flag },
];

const MISTRANSLATED: Record<string, string> = { Comutadores: "Bandeiras" };

const RECENT_KEY = "clube-do-jogo:emoji-recentes";
const RECENT_LIMIT = 16;

function readRecent(): Emoji[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored
      .filter((item): item is Emoji => typeof item?.emoji === "string" && typeof item?.label === "string")
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function saveRecent(picked: Emoji, recent: Emoji[]) {
  const next = [picked, ...recent.filter((item) => item.emoji !== picked.emoji)].slice(0, RECENT_LIMIT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

const EMOJI_CLASS = "grid h-11 shrink-0 place-items-center rounded-field text-[1.75rem] leading-none transition-colors";

const parts: EmojiPickerListComponents = {
  CategoryHeader: ({ category, ...props }) => (
    <div {...props} className="bg-bg px-1 pb-1.5 pt-3 text-footnote font-semibold text-label-2">
      {MISTRANSLATED[category.label] ?? category.label}
    </div>
  ),
  Row: ({ children, ...props }) => (
    <div {...props} className="scroll-my-1 px-0.5">
      {children}
    </div>
  ),
  Emoji: ({ emoji, ...props }) => (
    <button
      {...props}
      type="button"
      className={cn(EMOJI_CLASS, "w-[calc(100%/var(--frimousse-list-columns))] data-[active]:bg-fill-3")}
    >
      {emoji.emoji}
    </button>
  ),
};

function categorySections(viewport: HTMLElement) {
  return viewport.querySelectorAll<HTMLElement>("[frimousse-list-sizer] > [frimousse-category]");
}

export default function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [columns] = useState(() => (window.matchMedia("(min-width: 640px)").matches ? 11 : 8));
  const [autoFocus] = useState(() => !lastPointerWasTouch());
  const [recent] = useState(readRecent);
  const [search, setSearch] = useState("");
  const [current, setCurrent] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const searching = search.trim() !== "";

  const pick = (picked: Emoji) => {
    saveRecent(picked, recent);
    onSelect(picked.emoji);
  };

  const jump = (index: number) => {
    const list = viewport.current;
    const section = list && categorySections(list)[index];
    if (!section) return;
    list.scrollTop = section.offsetTop;
    setCurrent(index);
  };

  const followScroll = (list: HTMLElement) => {
    let index = 0;
    categorySections(list).forEach((section, position) => {
      if (section.offsetTop <= list.scrollTop + 1) index = position;
    });
    setCurrent(index);
  };

  return (
    <Picker.Root
      locale="pt"
      emojibaseUrl="/emojibase"
      columns={columns}
      onEmojiSelect={pick}
      className="flex h-[420px] w-full min-w-0 flex-col gap-1 text-label"
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 z-10 size-[1.125rem] -translate-y-1/2 text-label-3" />
          <Picker.Search
            autoFocus={autoFocus}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrent(0);
              if (viewport.current) viewport.current.scrollTop = 0;
            }}
            enterKeyHint="search"
            aria-label="Buscar emoji"
            placeholder="Buscar emoji"
            className="h-11 w-full appearance-none rounded-field bg-fill-3 pl-10 pr-3 text-body text-label outline-none transition-shadow placeholder:text-label-3 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        <Picker.SkinToneSelector
          aria-label="Mudar tom de pele"
          className="grid size-11 shrink-0 place-items-center rounded-field bg-fill-3 text-[1.375rem] leading-none transition-colors hover:bg-fill-2"
        />
      </div>
      {!searching && (
        <div role="toolbar" aria-label="Categorias de emoji" className="flex shrink-0 gap-0.5 pt-1">
          {CATEGORIES.map(({ label, icon: Icon }, index) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              aria-current={current === index || undefined}
              onClick={() => jump(index)}
              className="grid h-9 min-w-0 flex-1 place-items-center rounded-field text-label-2 transition-colors hover:text-label aria-[current]:bg-accent-soft aria-[current]:text-accent-text"
            >
              <Icon aria-hidden className="size-[1.125rem]" />
            </button>
          ))}
        </div>
      )}
      {!searching && recent.length > 0 && (
        <section aria-label="Recentes" className="shrink-0">
          <h3 className="px-1 pb-0.5 pt-2 text-footnote font-semibold text-label-2">Recentes</h3>
          <div className="flex overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
            {recent.map((item) => (
              <button
                key={item.emoji}
                type="button"
                aria-label={item.label}
                onClick={() => pick(item)}
                className={cn(EMOJI_CLASS, "w-11 font-[family-name:var(--frimousse-emoji-font)] hover:bg-fill-3 focus-visible:bg-fill-3")}
              >
                {item.emoji}
              </button>
            ))}
          </div>
        </section>
      )}
      <Picker.Viewport
        ref={viewport}
        onScroll={(event) => followScroll(event.currentTarget)}
        className="relative min-h-0 flex-1 overscroll-contain outline-none"
      >
        <Picker.Loading className="absolute inset-0 grid place-items-center text-subhead text-label-2">
          Carregando…
        </Picker.Loading>
        <Picker.Empty className="absolute inset-0 grid place-items-center text-subhead text-label-2">
          Nenhum emoji encontrado
        </Picker.Empty>
        <Picker.List aria-label="Emojis" className="select-none pb-1" components={parts} />
      </Picker.Viewport>
    </Picker.Root>
  );
}
