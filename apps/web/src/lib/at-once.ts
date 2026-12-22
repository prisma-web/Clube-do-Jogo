export async function eachAtOnce<T>(items: readonly T[], limit: number, work: (item: T) => Promise<"next" | "stop">) {
  const waiting = [...items];
  let stopped = false;
  const lane = async () => {
    try {
      while (waiting.length && !stopped) if ((await work(waiting.shift() as T)) === "stop") stopped = true;
    } catch (error) {
      stopped = true;
      throw error;
    }
  };
  const lanes = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, lane));
  const failed = lanes.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}
