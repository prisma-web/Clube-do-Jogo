"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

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
  summary: React.ReactNode;
  meta?: React.ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  triggerClassName?: string;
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
  const reduced = prefersReducedMotion();
  const transition = reduced ? { duration: 0 } : open ? motionTokens.disclose : motionTokens.discloseOut;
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
        <span className="min-w-0 flex-1 whitespace-normal">{summary}</span>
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
            exit={{ height: 0, opacity: 0, transition: reduced ? { duration: 0 } : motionTokens.discloseOut }}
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
