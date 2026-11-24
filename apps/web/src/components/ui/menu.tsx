"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import Link from "@/components/app-link";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { cn } from "@/lib/utils";

/**
 * Open state of a Radix root, controlled or not, that also closes on the phone's Back (and Esc): every menu built
 * from these closes with Back instead of navigating (hooks/use-back-dismiss.ts).
 */
export function useDismissableOpen(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [inner, setInner] = useState(props.defaultOpen ?? false);
  const open = props.open ?? inner;
  const onOpenChange = (next: boolean) => {
    if (props.open === undefined) setInner(next);
    props.onOpenChange?.(next);
  };
  useBackDismiss(open, () => onOpenChange(false));
  return { open, onOpenChange };
}

export function Menu(props: React.ComponentProps<typeof DropdownMenu.Root>) {
  return <DropdownMenu.Root {...props} {...useDismissableOpen(props)} />;
}
export const MenuTrigger = DropdownMenu.Trigger;

/**
 * Menu de contexto (vidro, itens de 44 pt). Cresce a partir do botão que o abriu e some mais rápido. Fica sempre
 * inteiro na tela: vira de lado, anda para dentro e, se ainda não couber (celular pequeno, botão no meio da tela),
 * a altura para no espaço disponível e o menu rola por dentro.
 */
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
          "ui-pop glass-strong z-[220] max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-56 max-w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-[calc(var(--r-control)+4px)] p-1 text-label outline-none",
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

/** Item de menu. Com `href` é um link (navegação); senão, uma ação (`onSelect`). */
export function MenuItem({
  className,
  destructive,
  icon,
  href,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenu.Item> & { destructive?: boolean; icon?: React.ReactNode; href?: string }) {
  const content = (
    <>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {icon && <span className={cn("shrink-0", !destructive && "text-label-2")}>{icon}</span>}
    </>
  );
  const classes = cn(itemClass, destructive && "tone-negative tone-text", className);
  if (href)
    return (
      <DropdownMenu.Item asChild {...props}>
        <Link href={href} scroll={false} className={classes}>
          {content}
        </Link>
      </DropdownMenu.Item>
    );
  return (
    <DropdownMenu.Item className={classes} {...props}>
      {content}
    </DropdownMenu.Item>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <DropdownMenu.Label className="px-3 pb-1 pt-2 text-footnote text-label-2">{children}</DropdownMenu.Label>;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="mx-1 my-1 h-px bg-separator" />;
}
