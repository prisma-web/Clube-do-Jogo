export type SheetScrollMemory = {
  initial(key: string): number;
  record(key: string, y: number): void;
  leave(key: string): void;
  hold(): void;
  settle(): void;
  clear(): void;
};

export function createSheetScrollMemory(): SheetScrollMemory {
  const offsets = new Map<string, number>();
  let held = false;
  return {
    initial: key => (held ? offsets.get(key) ?? 0 : 0),
    record: (key, y) => {
      offsets.set(key, y);
    },
    leave: key => {
      if (!held) offsets.delete(key);
    },
    hold: () => {
      held = true;
    },
    settle: () => {
      held = false;
    },
    clear: () => {
      held = false;
      offsets.clear();
    },
  };
}
