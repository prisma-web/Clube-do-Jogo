export async function eachAtOnce<T>(items: readonly T[], limit: number, work: (item: T) => Promise<"next" | "stop">) {
  const waiting = [...items];
  let stopped = false;
  const lane = async () => {
    while (waiting.length && !stopped) if ((await work(waiting.shift() as T)) === "stop") stopped = true;
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}
