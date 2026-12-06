"use client";

import { createContext, useContext, useRef, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import Link from "@/components/app-link";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { holdPageScroll } from "@/lib/scroll-restoration";
import { cn } from "@/lib/utils";
import { PressShield } from "./press-shield";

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

const ToggleMenuContext = createContext<() => void>(() => {});

export function Menu(props: React.ComponentProps<typeof DropdownMenu.Root>) {
  const state = useDismissableOpen(props);
  return (
    <ToggleMenuContext.Provider value={() => state.onOpenChange(!state.open)}>
      <DropdownMenu.Root {...props} {...state} />
      <PressShield open={state.open} onPress={() => state.onOpenChange(false)} />
    </ToggleMenuContext.Provider>
  );
}

export function MenuTrigger({ onPointerDown, onClick, ...props }: React.ComponentProps<typeof DropdownMenu.Trigger>) {
  const toggle = useContext(ToggleMenuContext);
  const openedOnPress = useRef(false);
  return (
    <DropdownMenu.Trigger
      {...props}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        openedOnPress.current = event.pointerType === "mouse";
        if (!openedOnPress.current) event.preventDefault();
      }}
      onClick={(event) => {
        onClick?.(event);
        if (!openedOnPress.current && !event.defaultPrevented) toggle();
        openedOnPress.current = false;
      }}
    />
  );
}

export function MenuContent({
  className,
  children,
  align = "end",
  sideOffset = 6,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        onCloseAutoFocus={(event) => {
          holdPageScroll();
          onCloseAutoFocus?.(event);
        }}
        className={cn(
          "ui-pop glass-strong z-[410] max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-56 max-w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-[calc(var(--r-control)+4px)] p-1 text-label outline-none",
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
