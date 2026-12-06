"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useDismissableOpen } from "@/components/ui/menu";
import { PressShield } from "@/components/ui/press-shield";
import { holdPageScroll } from "@/lib/scroll-restoration";
import { cn } from "@/lib/utils";

export function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const state = useDismissableOpen(props);
  return (
    <>
      <PopoverPrimitive.Root {...props} {...state} />
      <PressShield open={state.open} onPress={() => state.onOpenChange(false)} />
    </>
  );
}
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        onCloseAutoFocus={(event) => {
          holdPageScroll();
          onCloseAutoFocus?.(event);
        }}
        className={cn(
          "ui-pop glass-strong z-[410] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain rounded-[calc(var(--r-control)+4px)] text-label outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
