"use client";

import { useState } from "react";
import { EmojiPicker as Picker, type EmojiPickerListComponents } from "frimousse";
import { Search } from "lucide-react";
import { lastPointerWasTouch } from "@/lib/keyboard";

const parts: EmojiPickerListComponents = {
  CategoryHeader: ({ category, ...props }) => (
    <div {...props} className="bg-bg px-1 pb-1.5 pt-3 text-footnote font-semibold text-label-2">
      {category.label}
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
      className="grid h-11 w-[calc(100%/var(--frimousse-list-columns))] shrink-0 place-items-center rounded-field text-[1.75rem] leading-none transition-colors data-[active]:bg-fill-3"
    >
      {emoji.emoji}
    </button>
  ),
};

export default function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [columns] = useState(() => (window.matchMedia("(min-width: 640px)").matches ? 11 : 8));
  const [autoFocus] = useState(() => !lastPointerWasTouch());
  return (
    <Picker.Root
      locale="pt"
      emojibaseUrl="/emojibase"
      columns={columns}
      onEmojiSelect={({ emoji }) => onSelect(emoji)}
      className="flex h-[380px] w-full min-w-0 flex-col gap-1 text-label"
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 z-10 size-[1.125rem] -translate-y-1/2 text-label-3" />
          <Picker.Search
            autoFocus={autoFocus}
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
      <Picker.Viewport className="relative min-h-0 flex-1 overscroll-contain outline-none">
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
