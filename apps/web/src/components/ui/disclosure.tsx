"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Disclosure (acordeão): um cabeçalho que abre e fecha uma seção, como o `DisclosureGroup` do SwiftUI e as linhas
 * expansíveis do Ajustes do iOS. A seção cresce em altura com esmaecimento e o chevron gira, com a mola
 * `motionTokens.disclosure` (~300 ms, sem bounce); com movimento reduzido abre e fecha na hora.
 *
 * O botão leva `aria-expanded` e `aria-controls`; fechada, a seção sai do DOM (nada focável escondido).
 * Controlado (`open` + `onOpenChange`) ou não (`defaultOpen`).
 */
export function Disclosure({
  summary,
  meta,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  className,
  triggerClassName,
  contentClassName,
  chevronClassName,
  children,
}: {
  /** O título do cabeçalho. */
  summary: React.ReactNode;
  /** Texto curto antes do chevron ("2 de 5", "Opcional"). */
  meta?: React.ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  triggerClassName?: string;
  /** Padding e layout do conteúdo (dentro da parte que anima, para a altura não pular). */
  contentClassName?: string;
  chevronClassName?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const [inner, setInner] = useState(defaultOpen);
  const open = openProp ?? inner;
  const toggle = () => {
    if (openProp === undefined) setInner(!open);
    onOpenChange?.(!open);
  };
  const transition = prefersReducedMotion() ? { duration: 0 } : motionTokens.disclosure;
  return (
    <div className={className}>
      <button
        type="button"
        id={`${id}-trigger`}
        aria-expanded={open}
        aria-controls={`${id}-content`}
        onClick={toggle}
        className={cn("flex w-full items-center gap-3 text-left", triggerClassName)}
      >
        <span className="min-w-0 flex-1">{summary}</span>
        {meta !== undefined && <span className="shrink-0 text-subhead text-label-2">{meta}</span>}
        <motion.span
          aria-hidden
          className={cn("grid shrink-0 place-items-center text-label-3", chevronClassName)}
          initial={false}
          animate={{ rotate: open ? 180 : 0 }}
          transition={transition}
        >
          <ChevronDown className="size-[1.15em]" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="content"
            id={`${id}-content`}
            role="region"
            aria-labelledby={`${id}-trigger`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={transition}
            className="overflow-hidden"
          >
            <div className={contentClassName}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
