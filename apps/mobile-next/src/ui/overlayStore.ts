import { useSyncExternalStore } from 'react';
import { Keyboard } from 'react-native';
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
export function openMenu(anchor: Anchor, items: MenuItems) {
  if (items.some(Boolean)) menuBox.set({ id: ++ids, anchor, items, open: true });
}
export function closeMenu() {
  const m = menuBox.get();
  if (m?.open) menuBox.set({ ...m, open: false });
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
}
export const toastBox = box<(ToastOptions & { id: number; open: boolean }) | null>(null);

let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(options: ToastOptions): number {
  const id = ++ids;
  if (timer) clearTimeout(timer);
  toastBox.set({ ...options, id, open: true });
  const duration = options.duration ?? (options.undo || options.action ? 6000 : 4000);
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
