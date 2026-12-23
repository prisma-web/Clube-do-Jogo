interface Entry {
  body: string;
  storedAt: number;
}

export function createDataCache() {
  const entries = new Map<string, Entry>();
  const background: Promise<unknown>[] = [];
  let running = 0;
  const unstable_cache = (read: () => Promise<unknown>, key: string[], { revalidate }: { revalidate: number }) => async () => {
    const id = key.join('|');
    const refresh = async () => {
      running += 1;
      try {
        const value = await read();
        entries.set(id, { body: JSON.stringify(value), storedAt: Date.now() });
        return value;
      } finally {
        running -= 1;
      }
    };
    const entry = entries.get(id);
    if (!entry) return refresh();
    if (Date.now() - entry.storedAt > revalidate * 1000) background.push(refresh().catch(() => undefined));
    return JSON.parse(entry.body);
  };
  return {
    unstable_cache,
    entries,
    filling: () => running > 0,
    settle: () => Promise.all(background.splice(0)),
  };
}
