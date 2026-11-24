"use client";

import { useId, useRef, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverAnchor, PopoverContent } from "./popover";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectCoreProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  disabled?: boolean;
  /** Shown when `value` matches no option. */
  placeholder?: string;
}

/** Lowercase without accents, for type-ahead ("ja" finds "Jogando", "nao" finds "Não alterar"). */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Scrolls only the list (never the page or the sheet behind it) so the option is visible. */
function scrollOption(list: HTMLElement | null, index: number, block: "nearest" | "center") {
  const box = list?.parentElement;
  const node = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!box || !node) return;
  const top = node.offsetTop - list.offsetTop;
  if (block === "center") box.scrollTop = top - (box.clientHeight - node.offsetHeight) / 2;
  else if (top < box.scrollTop) box.scrollTop = top;
  else if (top + node.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + node.offsetHeight - box.clientHeight;
}

/**
 * The select-only combobox of the WAI-ARIA APG: focus stays on the trigger, the open list is pointed at with
 * `aria-activedescendant`. ↑ ↓ Home End PageUp PageDown move, Enter/Space pick, Esc/Back/tap outside close, Tab
 * closes and moves on; typing jumps to the first option that starts with the typed letters (repeating one letter
 * cycles through the options that start with it). Typing on the closed trigger opens the list at the match.
 */
function useSelect<T extends string>({ value, onValueChange, options, disabled }: SelectCoreProps<T>) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef({ text: "", at: 0 });
  const listRef = useRef<HTMLDivElement>(null);
  const selectedIndex = options.findIndex((option) => option.value === value);

  const enabled = (index: number) => index >= 0 && index < options.length && !options[index].disabled;
  const step = (from: number, delta: number) => {
    let index = from;
    for (let tries = 0; tries < options.length; tries++) {
      const next = Math.min(options.length - 1, Math.max(0, index + delta));
      if (next === index) break;
      index = next;
      if (enabled(index)) return index;
    }
    return enabled(from) ? from : -1;
  };
  const first = () => step(-1, 1);
  const last = () => step(options.length, -1);

  const reveal = (index: number) => requestAnimationFrame(() => scrollOption(listRef.current, index, "nearest"));
  const moveTo = (index: number) => {
    if (index < 0) return;
    setActive(index);
    reveal(index);
  };
  const show = (index: number) => {
    setActive(index);
    setOpen(true);
  };
  const choose = (index: number) => {
    if (!enabled(index)) return;
    setOpen(false);
    if (options[index].value !== value) onValueChange(options[index].value);
  };

  const typeAhead = (key: string, from: number) => {
    const now = Date.now();
    const text = now - typed.current.at < 700 ? typed.current.text + key : key;
    typed.current = { text, at: now };
    const query = fold(text);
    const repeated = query.length > 1 && [...query].every((char) => char === query[0]);
    const needle = repeated ? query[0] : query;
    // A new search (or a repeated letter) starts after the current option; a longer prefix stays on it.
    const start = text.length === 1 || repeated ? from + 1 : Math.max(from, 0);
    for (let offset = 0; offset < options.length; offset++) {
      const index = (start + offset) % options.length;
      if (enabled(index) && fold(options[index].label).startsWith(needle)) return index;
    }
    return -1;
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    const { key } = event;
    const printable = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show(enabled(selectedIndex) ? selectedIndex : key === "ArrowUp" ? last() : first());
      } else if (printable) {
        const match = typeAhead(key, selectedIndex);
        if (match >= 0) {
          event.preventDefault();
          show(match);
        }
      }
      return;
    }
    const page = 8;
    const moves: Record<string, () => number> = {
      ArrowDown: () => step(active, 1),
      ArrowUp: () => step(active, -1),
      Home: first,
      End: last,
      PageDown: () => step(Math.min(options.length, active + page) - 1, 1),
      PageUp: () => step(Math.max(-1, active - page) + 1, -1),
    };
    if (moves[key]) {
      event.preventDefault();
      moveTo(moves[key]());
    } else if (key === "Enter" || (key === " " && !(Date.now() - typed.current.at < 700))) {
      event.preventDefault();
      choose(active);
    } else if (key === "Tab") {
      setOpen(false);
    } else if (printable) {
      event.preventDefault();
      moveTo(typeAhead(key, active));
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;
  return {
    open,
    setOpen: (next: boolean) => (next ? show(enabled(selectedIndex) ? selectedIndex : first()) : setOpen(false)),
    triggerProps: {
      type: "button" as const,
      role: "combobox",
      "aria-haspopup": "listbox" as const,
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open && active >= 0 ? optionId(active) : undefined,
      disabled,
      onKeyDown,
      onClick: () => (open ? setOpen(false) : show(enabled(selectedIndex) ? selectedIndex : first())),
    },
    list: (
      <div ref={listRef} id={listId} role="listbox" className="p-1">
        {options.map((option, index) => {
          const selected = index === selectedIndex;
          return (
            <div
              key={option.value}
              id={optionId(index)}
              data-index={index}
              role="option"
              aria-selected={selected}
              aria-disabled={option.disabled || undefined}
              data-highlighted={index === active ? "" : undefined}
              onPointerMove={() => enabled(index) && index !== active && setActive(index)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
              className={cn(
                "flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-control pl-2 pr-3 text-body outline-none",
                "data-[highlighted]:bg-fill-3 aria-disabled:cursor-default aria-disabled:text-label-3",
                selected && "font-medium",
              )}
            >
              <span aria-hidden className="grid w-5 shrink-0 place-items-center text-accent-text">
                {selected && <Check className="size-4" strokeWidth={2.6} />}
              </span>
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
            </div>
          );
        })}
      </div>
    ),
    onOpenAutoFocus: (event: Event) => {
      // Focus stays on the trigger (aria-activedescendant); bring the selected option into view.
      event.preventDefault();
      scrollOption(listRef.current, active, "center");
    },
    label: options[selectedIndex]?.label,
  };
}

function SelectPopup({
  state,
  align,
  className,
}: {
  state: ReturnType<typeof useSelect>;
  align: "start" | "end";
  className?: string;
}) {
  return (
    <PopoverContent
      align={align}
      onOpenAutoFocus={state.onOpenAutoFocus}
      // The trigger toggles on its own; a tap on it is not an "outside" tap.
      onInteractOutside={(event) => {
        const target = event.target as Element | null;
        if (target?.closest?.("[data-select-trigger]")) event.preventDefault();
      }}
      className={cn(
        "max-h-[min(22rem,var(--radix-popover-content-available-height))] min-w-[max(12rem,var(--radix-popover-trigger-width))] max-w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain",
        className,
      )}
    >
      {state.list}
    </PopoverContent>
  );
}

/**
 * Seletor com rótulo persistente e a aparência dos campos (fill, 44 pt). A lista abre ancorada ao campo, no
 * celular e no desktop (pop-up button do iOS), com ✓ na opção escolhida. Em linhas de lista use `RowSelect`.
 */
export function Select<T extends string>({
  label,
  hint,
  className,
  containerClassName,
  id,
  placeholder = "Escolher",
  ...core
}: SelectCoreProps<T> & { label: string; hint?: React.ReactNode; className?: string; containerClassName?: string; id?: string }) {
  const autoId = useId();
  const triggerId = id || autoId;
  const state = useSelect(core);
  return (
    <div className={cn("min-w-0", containerClassName)}>
      <label id={`${triggerId}-label`} htmlFor={triggerId} className="mb-1.5 block px-4 text-footnote font-medium text-label-2">
        {label}
      </label>
      <Popover open={state.open} onOpenChange={state.setOpen}>
        <PopoverAnchor asChild>
          <button
            id={triggerId}
            data-select-trigger=""
            aria-labelledby={`${triggerId}-label`}
            aria-describedby={hint ? `${triggerId}-hint` : undefined}
            {...state.triggerProps}
            className={cn(
              "relative flex h-11 w-full items-center rounded-field bg-fill-3 pl-4 pr-10 text-left text-body text-label outline-none transition-[box-shadow,background-color] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] disabled:opacity-50 aria-expanded:bg-fill-2",
              className,
            )}
          >
            <span className={cn("min-w-0 flex-1 truncate", !state.label && "text-label-3")}>{state.label ?? placeholder}</span>
            <ChevronsUpDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-label-3" />
          </button>
        </PopoverAnchor>
        <SelectPopup state={state} align="start" />
      </Popover>
      {hint && (
        <p id={`${triggerId}-hint`} className="mt-1.5 px-4 text-footnote text-label-3">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Seletor compacto para o lado direito de uma `ListRow` (valor em rótulo secundário + setas). */
export function RowSelect<T extends string>({
  label,
  className,
  placeholder = "Escolher",
  ...core
}: SelectCoreProps<T> & { label: string; className?: string }) {
  const state = useSelect(core);
  return (
    <Popover open={state.open} onOpenChange={state.setOpen}>
      <PopoverAnchor asChild>
        <button
          data-select-trigger=""
          aria-label={label}
          {...state.triggerProps}
          className={cn(
            "inline-flex h-11 max-w-[55vw] min-w-0 items-center gap-1 rounded-control pl-2 pr-0.5 text-right text-body text-label-2 outline-none transition-colors hover:text-label focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] disabled:opacity-50 aria-expanded:text-label sm:max-w-64",
            className,
          )}
        >
          <span className="min-w-0 truncate">{state.label ?? placeholder}</span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-label-3" />
        </button>
      </PopoverAnchor>
      <SelectPopup state={state} align="end" />
    </Popover>
  );
}
