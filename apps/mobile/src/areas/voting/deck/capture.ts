export function spriteKey(gameId: string, width: number): string {
  return `${gameId}@${Math.round(width * 10)}`;
}

export function composeOrder<T extends { game: { id: string } }>(
  wants: readonly { items: readonly T[]; width: number }[],
  keyOf: (item: T, width: number) => string,
  done: (key: string) => boolean,
  due: (key: string) => boolean,
): { item: T; width: number } | null {
  const depth = Math.max(0, ...wants.map((want) => want.items.length));
  for (let at = 0; at < depth; at++) {
    for (const want of wants) {
      const item = want.items[at];
      if (!item || want.width <= 0) continue;
      const key = keyOf(item, want.width);
      if (!done(key) && due(key)) return { item, width: want.width };
    }
  }
  return null;
}

export function within<T>(pending: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), Math.max(0, ms));
    pending.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 30_000;

export function nextRetry(tries: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 3 ** Math.max(0, tries - 1));
}

export function spritesToEvict(keys: readonly string[], pinned: ReadonlySet<string>, used: ReadonlyMap<string, number>, keep: number): string[] {
  const loose = keys.filter((key) => !pinned.has(key)).sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0));
  const extra = keys.length - keep;
  return extra > 0 ? loose.slice(0, extra) : [];
}
