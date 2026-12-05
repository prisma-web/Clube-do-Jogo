type Waiter<T> = { resolve: (value: T) => void; reject: (error: unknown) => void };

export function batchById<T>(read: (ids: string[]) => Promise<ReadonlyMap<string, T>>, missing: T) {
  let waiting: Map<string, Waiter<T>[]> | null = null;
  return (id: string): Promise<T> => new Promise<T>((resolve, reject) => {
    if (!waiting) {
      const batch = new Map<string, Waiter<T>[]>();
      waiting = batch;
      queueMicrotask(() => {
        waiting = null;
        read([...batch.keys()]).then(
          found => batch.forEach((waiters, key) => waiters.forEach(waiter => waiter.resolve(found.get(key) ?? missing))),
          error => batch.forEach(waiters => waiters.forEach(waiter => waiter.reject(error))),
        );
      });
    }
    const waiters = waiting.get(id) ?? [];
    waiters.push({ resolve, reject });
    waiting.set(id, waiters);
  });
}
