"use client";

import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import {
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { useOverlayScroll } from "@/hooks/use-overlay-scroll";
import { TEXT_FIELD_SELECTOR, lastPointerWasTouch } from "@/lib/keyboard";
import { holdPageScroll } from "@/lib/scroll-restoration";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "./button";
import { Confirm } from "./confirm";
import { keepOpenOnToast } from "./toast-swipe";

let openSheets = 0;
const sheetListeners = new Set<() => void>();
const subscribeSheets = (listener: () => void) => {
  sheetListeners.add(listener);
  return () => void sheetListeners.delete(listener);
};

export function useSheetOpen() {
  return useSyncExternalStore(
    subscribeSheets,
    () => openSheets > 0,
    () => false,
  );
}

export function useOpenSheetCount(open: boolean) {
  useEffect(() => {
    if (!open) return;
    openSheets += 1;
    sheetListeners.forEach((listener) => listener());
    return () => {
      openSheets -= 1;
      sheetListeners.forEach((listener) => listener());
    };
  }, [open]);
}

const DirtyContext = createContext<((key: object, dirty: boolean) => void) | null>(null);

export function useDiscardGuard(value: unknown) {
  const report = useContext(DirtyContext);
  const current = JSON.stringify(value) ?? "";
  const [opening] = useState(current);
  const [key] = useState(() => ({}));
  const dirty = current !== opening;
  useEffect(() => {
    report?.(key, dirty);
  }, [dirty, key, report]);
  useEffect(() => () => report?.(key, false), [key, report]);
  return dirty;
}

const BOTTOM_SHEET = "(width < 40rem)";

function subscribeWidth(listener: () => void) {
  const query = window.matchMedia(BOTTOM_SHEET);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function useBottomSheet() {
  return useSyncExternalStore(
    subscribeWidth,
    () => window.matchMedia(BOTTOM_SHEET).matches,
    () => false,
  );
}

export function SheetHandle() {
  return (
    <div aria-hidden className="flex shrink-0 cursor-grab justify-center pt-2 active:cursor-grabbing sm:hidden">
      <div className="h-1.5 w-9 rounded-full bg-fill" />
    </div>
  );
}

export function SheetClose({ asChild, children }: { asChild?: boolean; children: React.ReactNode }) {
  if (asChild && isValidElement(children)) return <Drawer.Close render={children as ReactElement<Record<string, unknown>>} />;
  return <Drawer.Close>{children}</Drawer.Close>;
}

export const SheetTitle = Drawer.Title;
export const SheetDescription = Drawer.Description;

const SAME_CLOSE_MS = 300;

const Host = createContext<HTMLElement | null>(null);

export function SheetHost({ value, children }: { value: HTMLElement | null; children: React.ReactNode }) {
  return <Host.Provider value={value}>{children}</Host.Provider>;
}

export function SheetFrame({
  open,
  onClose,
  onClosed,
  backDismiss = true,
  layer = 201,
  className,
  trigger,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  backDismiss?: boolean;
  layer?: number;
  className?: string;
  trigger?: React.ReactNode;
  children: React.ReactNode;
}) {
  const bottomSheet = useBottomSheet();
  const host = useContext(Host);
  const popup = useRef<HTMLDivElement>(null);
  const lastClose = useRef(0);
  const close = useCallback(() => {
    const now = performance.now();
    if (now - lastClose.current < SAME_CLOSE_MS) return;
    lastClose.current = now;
    onClose();
  }, [onClose]);
  const onTop = useBackDismiss(open && backDismiss, close);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !onTop()) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onTop, close]);
  return (
    <Drawer.Root
      open={open}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed?.();
      }}
      onOpenChange={(next, details) => {
        if (next) return;
        if (details.reason === "escape-key") return details.cancel();
        if (details.reason === "outside-press") keepOpenOnToast({ target: details.event?.target ?? null, preventDefault: details.cancel });
        if (!details.isCanceled) close();
      }}
    >
      {isValidElement(trigger) && <Drawer.Trigger render={trigger as ReactElement<Record<string, unknown>>} />}
      <Drawer.Portal container={host ?? undefined}>
        <Drawer.Backdrop style={{ zIndex: layer }} className="ui-scrim fixed inset-0 bg-[var(--scrim)]" />
        <Drawer.Viewport style={{ zIndex: layer }} className="fixed inset-0">
          <Drawer.Popup
            ref={popup}
            {...(bottomSheet ? {} : { "data-base-ui-swipe-ignore": "" })}
            initialFocus={() => {
              if (!lastPointerWasTouch()) return true;
              const focused = document.activeElement;
              if (focused instanceof HTMLElement && popup.current?.contains(focused) && focused.matches(TEXT_FIELD_SELECTOR)) focused.blur();
              return popup.current;
            }}
            finalFocus={() => {
              holdPageScroll();
              return true;
            }}
            className={cn("ui-sheet fixed text-label shadow-[var(--glass-shadow-lg)] outline-none", className)}
          >
            {children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function DiscardGuard({ value }: { value: unknown }) {
  useDiscardGuard(value);
  return null;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  hideTitle,
  trailing,
  footer,
  dirty,
  cancel,
  children,
  className,
  trigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  hideTitle?: boolean;
  trailing?: React.ReactNode;
  footer?: React.ReactNode;
  dirty?: boolean;
  cancel?: boolean;
  children: React.ReactNode;
  className?: string;
  trigger?: React.ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const dirtyParts = useRef(new Set<object>());
  const dirtyProp = useRef(dirty);
  useEffect(() => {
    dirtyProp.current = dirty;
  });
  const report = useCallback((key: object, isDirty: boolean) => {
    if (isDirty) dirtyParts.current.add(key);
    else dirtyParts.current.delete(key);
  }, []);
  const requestClose = useCallback(() => {
    if (dirtyProp.current || dirtyParts.current.size > 0) setAsking(true);
    else onOpenChange(false);
  }, [onOpenChange]);
  const content = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  useOverlayScroll(open, body, title);
  const keyboard = usePutKeyboardAway(content);
  useOpenSheetCount(open);
  return (
    <>
      <SheetFrame
        open={open}
        onClose={requestClose}
        backDismiss={!asking}
        trigger={trigger}
        className={cn(
          "inset-x-0 bottom-0 flex max-h-[min(calc(var(--app-h,100dvh)*0.92),calc(var(--vvh,var(--app-h,100dvh))-0.5rem))] flex-col overflow-hidden rounded-t-sheet bg-bg",
          "pb-[env(safe-area-inset-bottom)]",
          "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(86dvh,760px)] sm:w-[min(560px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:pb-0",
          className,
        )}
      >
        <SheetHandle />
        <Drawer.Content ref={content} tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
          <header className={cn("flex min-h-14 shrink-0 items-center gap-3 px-4", hideTitle && "sr-only")}>
            {cancel && (
              <div className="flex flex-1 justify-start">
                <Drawer.Close render={<Button variant="plain" size="sm" className="-ml-3" />}>Cancelar</Drawer.Close>
              </div>
            )}
            <div className={cn("min-w-0", !cancel && "flex-1")}>
              <Drawer.Title className="truncate text-headline text-label">{title}</Drawer.Title>
              {description && <Drawer.Description className="truncate text-footnote text-label-2">{description}</Drawer.Description>}
            </div>
            {cancel ? <div className="flex flex-1 justify-end">{trailing}</div> : trailing}
            {!cancel && (
              <Drawer.Close
                render={
                  <IconButton label="Fechar" size="sm">
                    <X />
                  </IconButton>
                }
              />
            )}
          </header>
          <div
            ref={setBody}
            data-kb-pad=""
            data-sheet-body=""
            {...keyboard}
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4", !footer && "pb-5")}
          >
            <DirtyContext.Provider value={report}>{children}</DirtyContext.Provider>
            <KeyboardRoom />
          </div>
          {footer && (
            <div data-kb-ride="" className="kb-ride relative z-10 shrink-0 bg-bg px-4 pb-4 pt-3">
              {footer}
            </div>
          )}
        </Drawer.Content>
      </SheetFrame>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Descartar alterações?"
        message="O que você mudou não será salvo."
        confirmLabel="Descartar"
        cancelLabel="Continuar"
        destructive
        onConfirm={() => {
          dirtyParts.current.clear();
          onOpenChange(false);
        }}
      />
    </>
  );
}

const DRAG_SLOP = 10;

function usePutKeyboardAway(surface: React.RefObject<HTMLDivElement | null>) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const focusedField = () => {
    const field = document.activeElement;
    return field instanceof HTMLElement && field.matches(TEXT_FIELD_SELECTOR) && surface.current?.contains(field) ? field : null;
  };
  const putAway = () => surface.current?.focus({ preventScroll: true });
  return {
    onKeyUp(event: React.KeyboardEvent) {
      if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target === focusedField() && lastPointerWasTouch()) putAway();
    },
    onTouchStart(event: React.TouchEvent) {
      const field = focusedField();
      const target = event.target as Node;
      const scrolls = field && event.touches.length === 1 && event.currentTarget.contains(target) && !field.contains(target);
      start.current = scrolls ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    },
    onTouchMove(event: React.TouchEvent) {
      if (!start.current) return;
      const across = Math.abs(event.touches[0].clientX - start.current.x);
      const along = Math.abs(event.touches[0].clientY - start.current.y);
      if (Math.max(across, along) < DRAG_SLOP) return;
      start.current = null;
      if (along > across) putAway();
    },
  };
}

function KeyboardRoom() {
  return (
    <div aria-hidden className="relative h-0">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[max(0px,calc(var(--kb-pad,0px)-var(--sheet-lift,0px)))]" />
    </div>
  );
}
