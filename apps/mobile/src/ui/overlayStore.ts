import { useSyncExternalStore, type ReactNode } from 'react';
import { Keyboard } from 'react-native';
import { ACHIEVEMENT_TOAST_MS } from '@clube-do-jogo/domain';
import type { IconName } from './icons.gen';

export function box<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (f: () => void) => {
    listeners.add(f);
    return () => void listeners.delete(f);
  };
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const f of listeners) f();
    },
    subscribe,
    useValue: () => useSyncExternalStore(subscribe, () => value),
  };
}

export const sheetsShown = box(0);

export interface MenuItem {
  title: string;
  icon?: IconName;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
  hint?: string;
}
export type MenuEntry = MenuItem | '-' | { label: string } | false | null | undefined;
export type MenuItems = readonly MenuEntry[];

export interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const menuBox = box<{ id: number; anchor: Anchor; items: MenuItems; open: boolean } | null>(null);

let ids = 0;
export function openMenu(anchor: Anchor, items: MenuItems): number | null {
  if (!items.some(Boolean)) return null;
  const id = ++ids;
  menuBox.set({ id, anchor, items, open: true });
  return id;
}
export function closeMenu() {
  const m = menuBox.get();
  if (m?.open) menuBox.set({ ...m, open: false });
}

export interface PopoverSpec {
  anchor: Anchor;
  content: ReactNode;
  align: 'start' | 'end' | 'center';
  label?: string;
  minWidth?: number;
  onClose: () => void;
}
export const popoverBox = box<(PopoverSpec & { id: number; open: boolean }) | null>(null);

export function showPopover(spec: PopoverSpec): number {
  const id = ++ids;
  closeMenu();
  popoverBox.set({ ...spec, id, open: true });
  return id;
}
export function updatePopover(id: number, spec: Partial<PopoverSpec>) {
  const p = popoverBox.get();
  if (p?.id === id && p.open) popoverBox.set({ ...p, ...spec });
}
export function closePopover(id?: number) {
  const p = popoverBox.get();
  if (p?.open && (id === undefined || p.id === id)) popoverBox.set({ ...p, open: false });
}

export interface AlertOptions {
  title: string;
  message?: string;
  confirm?: string;
  cancel?: string | null;
  destructive?: boolean;
  choices?: readonly { label: string; destructive?: boolean; onSelect: () => void }[];
}
export const alertBox = box<(AlertOptions & { id: number; open: boolean; done: (yes: boolean) => void }) | null>(null);

export function confirm(options: AlertOptions): Promise<boolean> {
  Keyboard.dismiss();
  alertBox.get()?.done(false);
  return new Promise((resolve) => {
    const id = ++ids;
    alertBox.set({
      ...options,
      id,
      open: true,
      done: (yes) => {
        const a = alertBox.get();
        if (a?.id === id && a.open) alertBox.set({ ...a, open: false });
        resolve(yes);
      },
    });
  });
}

export const choose = (options: Pick<AlertOptions, 'title' | 'message' | 'choices'>) => confirm(options);

export interface ToastOptions {
  message: string;
  undo?: () => void;
  action?: { label: string; onAction: () => void };
  duration?: number;
  tone?: 'default' | 'error';
  achievement?: { game: string; image: string | null };
}
export const toastBox = box<(ToastOptions & { id: number; open: boolean }) | null>(null);

let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(options: ToastOptions): number {
  const id = ++ids;
  if (timer) clearTimeout(timer);
  toastBox.set({ ...options, id, open: true });
  const duration = options.duration ?? (options.achievement ? ACHIEVEMENT_TOAST_MS : options.undo || options.action ? 6000 : 4000);
  timer = setTimeout(() => dismissToast(id), duration);
  return id;
}

export function dismissToast(id?: number) {
  const t = toastBox.get();
  if (!t?.open || (id !== undefined && t.id !== id)) return;
  toastBox.set({ ...t, open: false });
}

export function toastUndo(message: string, undo: () => void) {
  return toast({ message, undo });
}
