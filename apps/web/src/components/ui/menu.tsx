"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/utils";

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

/** Menu de contexto (vidro, itens de 44 pt). Cresce a partir do botão que o abriu e some mais rápido. */
export function MenuContent({
  className,
  children,
  align = "end",
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        className={cn(
          "ui-pop glass-strong z-[220] min-w-56 max-w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-[calc(var(--r-control)+4px)] p-1 text-label outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

const itemClass =
  "flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-control px-3 text-body outline-none data-[disabled]:cursor-default data-[disabled]:text-label-3 data-[highlighted]:bg-fill-3 [&_svg]:size-[1.15em] [&_svg]:shrink-0";

export function MenuItem({
  className,
  destructive,
  icon,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenu.Item> & { destructive?: boolean; icon?: React.ReactNode }) {
  return (
    <DropdownMenu.Item className={cn(itemClass, destructive && "text-sys-red", className)} {...props}>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {icon && <span className={cn("shrink-0", destructive ? "text-sys-red" : "text-label-2")}>{icon}</span>}
    </DropdownMenu.Item>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <DropdownMenu.Label className="px-3 pb-1 pt-2 text-footnote text-label-2">{children}</DropdownMenu.Label>;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-1 my-1 h-px bg-separator" />;
}
