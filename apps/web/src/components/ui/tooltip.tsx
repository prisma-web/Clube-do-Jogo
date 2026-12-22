"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";

export const TooltipGroup = TooltipPrimitive.Provider;

export function SideTooltip({ label, detail, off, children }: { label: string; detail?: string | null; off?: boolean; children: React.ReactElement }) {
  if (off) return children;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="right"
          sideOffset={12}
          collisionPadding={12}
          className="ui-pop pointer-events-none z-[410] max-w-64 rounded-[12px] bg-bg-3 px-3.5 py-2 text-subhead font-semibold text-label shadow-[0_12px_30px_rgb(0_0_0/0.45),0_0_0_1px_var(--separator)]"
        >
          {label}
          {detail && <span className="block text-footnote font-normal text-label-2">{detail}</span>}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
