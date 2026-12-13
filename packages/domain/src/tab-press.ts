export const TAB_PRESS_SETTLE_MS = 48;

export interface TabPressHandlers<K extends string> {
  prepare: (key: K) => void;
  commit: (key: K) => void;
  cancel: (key: K) => void;
}

export type Later = (run: () => void, ms: number) => () => void;

export interface TabPress<K extends string> {
  pressIn: (key: K) => void;
  pressOut: (key: K) => void;
  press: (key: K) => void;
  abort: () => void;
  held: () => K | null;
}

export function createTabPress<K extends string>(handlers: TabPressHandlers<K>, later: Later): TabPress<K> {
  let held: K | null = null;
  let stop: (() => void) | null = null;
  const settle = () => {
    stop?.();
    stop = null;
  };
  const drop = () => {
    settle();
    const key = held;
    held = null;
    if (key !== null) handlers.cancel(key);
  };
  return {
    pressIn(key) {
      settle();
      if (held === key) return;
      if (held !== null) handlers.cancel(held);
      held = key;
      handlers.prepare(key);
    },
    pressOut(key) {
      if (held !== key) return;
      settle();
      stop = later(drop, TAB_PRESS_SETTLE_MS);
    },
    press(key) {
      settle();
      if (held !== null && held !== key) handlers.cancel(held);
      held = null;
      handlers.commit(key);
    },
    abort: drop,
    held: () => held,
  };
}
