"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createTabPress, type TabPress } from "@clube-do-jogo/domain";

export const WEB_TAB_SETTLE_MS = 250;
const COMMIT_FALLBACK_MS = 2_000;

export function useTabPress<K extends string>({ current, prefetch }: { current: K | null; prefetch: (key: K) => void }) {
  const [lit, setLit] = useState<K | null>(null);
  const [going, setGoing] = useState<K | null>(null);
  if (going !== null && going === current) setGoing(null);
  if (lit !== null && going === null && lit === current) setLit(null);
  const actions = {
    prepare(key: K) {
      setLit(key);
      prefetch(key);
    },
    commit(key: K) {
      setGoing(key === current ? null : key);
      setLit(key === current ? null : key);
    },
    cancel() {
      setLit(null);
    },
  };
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });
  const machine = useRef<TabPress<K> | null>(null);
  const press = (): TabPress<K> =>
    (machine.current ??= createTabPress<K>(
      { prepare: (key) => latest.current.prepare(key), commit: (key) => latest.current.commit(key), cancel: () => latest.current.cancel() },
      (run, ms) => {
        const timer = window.setTimeout(run, Math.max(ms, WEB_TAB_SETTLE_MS));
        return () => window.clearTimeout(timer);
      },
    ));
  useEffect(() => {
    if (going === null) return;
    const timer = window.setTimeout(() => {
      setGoing(null);
      setLit(null);
    }, COMMIT_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [going]);
  useEffect(() => () => machine.current?.abort(), []);
  const primary = (event: PointerEvent<HTMLElement>) => event.isPrimary && event.button === 0;
  const pointer = (key: K) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (primary(event)) press().pressIn(key);
    },
    onPointerUp: () => press().pressOut(key),
    onPointerCancel: () => press().pressOut(key),
    onPointerLeave: () => press().pressOut(key),
  });
  return { lit: lit ?? going, pointer, commit: (key: K) => press().press(key) };
}
