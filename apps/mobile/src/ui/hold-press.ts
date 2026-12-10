import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePanGesture } from 'react-native-gesture-handler';
import type { IconName } from './icons.gen';

export interface QuickItem {
  key: string;
  label: string;
  short?: string;
  hint?: string;
  icon: IconName;
  fill?: boolean;
  active?: boolean;
}

export interface QuickMenu {
  title: string;
  items: QuickItem[];
  hub?: ReactNode;
  shape?: 'half' | 'full';
  onPick: (key: string, next: (menu: QuickMenu) => void) => void;
}

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HoldHandlers {
  open: (at: { x: number; y: number; frame: Frame | null }) => boolean;
  drag: (x: number, y: number, slid: boolean) => void;
  release: (slid: boolean) => void;
  cancel: () => void;
}

export const HOLD_MS = 350;
export const SLIDE_PX = 14;

export function pickItem(menu: QuickMenu, key: string, later: (menu: QuickMenu) => void): QuickMenu | null {
  const picked: { next: QuickMenu | null; sync: boolean } = { next: null, sync: true };
  menu.onPick(key, (next) => {
    if (!next.items.length) return;
    if (picked.sync) picked.next = next;
    else later(next);
  });
  picked.sync = false;
  return picked.next;
}

export function useHoldGesture(handlers: HoldHandlers, measure?: () => Frame | null, enabled = true) {
  const live = useRef({ open: false, slid: false, x: 0, y: 0 });
  const latest = useRef({ handlers, measure });
  useLayoutEffect(() => {
    latest.current = { handlers, measure };
  });
  return usePanGesture({
    enabled,
    runOnJS: true,
    activateAfterLongPress: HOLD_MS,
    onActivate: (e) => {
      const s = live.current;
      s.open = latest.current.handlers.open({ x: e.absoluteX, y: e.absoluteY, frame: latest.current.measure?.() ?? null });
      s.slid = false;
      s.x = e.absoluteX;
      s.y = e.absoluteY;
    },
    onUpdate: (e) => {
      const s = live.current;
      if (!s.open) return;
      if (!s.slid && Math.hypot(e.absoluteX - s.x, e.absoluteY - s.y) >= SLIDE_PX) s.slid = true;
      latest.current.handlers.drag(e.absoluteX, e.absoluteY, s.slid);
    },
    onFinalize: (e) => {
      const s = live.current;
      if (!s.open) return;
      s.open = false;
      if (e.canceled) latest.current.handlers.cancel();
      else latest.current.handlers.release(s.slid);
    },
  });
}
