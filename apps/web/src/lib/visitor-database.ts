import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabasePort } from "@clube-do-jogo/data";
import { unstable_cache } from "next/cache";
import { cfBackend } from "./cf-backend";
import { createVisitorClient } from "./supabase/server";
import { serviceReader } from "./visitor-game-community";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const KEPT_SECONDS = (2 * DAY_MS) / 1000;

const BUDGETS = {
  page: { windowMs: 10 * MINUTE_MS, atMidnight: 4, anotherEveryMs: 2 * HOUR_MS },
  club: { windowMs: 2 * MINUTE_MS, atMidnight: 4, anotherEveryMs: HOUR_MS },
} as const;
type VisitorBudget = keyof typeof BUDGETS;

export class VisitorDatabasePausedError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterMs: number) {
    super("Visitors used the club database time they have for now");
    this.name = "VisitorDatabasePausedError";
    this.retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
  }
}

const openedByDay = new Map<string, Array<number | undefined>>();

function windowsOf(budget: VisitorBudget, day: number) {
  const key = `${budget}:${day}`;
  for (const known of openedByDay.keys()) if (known.startsWith(`${budget}:`) && known !== key) openedByDay.delete(known);
  const windows = openedByDay.get(key) ?? [];
  openedByDay.set(key, windows);
  return windows;
}

const NOT_OPENED = new Error("No visitor opened this window");

function sharedWindow(budget: VisitorBudget, day: number, index: number, openedAt?: number): Promise<number | undefined> {
  const read = async () => {
    if (openedAt === undefined) throw NOT_OPENED;
    return openedAt;
  };
  return unstable_cache(
    Object.assign(read, { toString: () => "same key in every bundle" }),
    ["visitor-database", budget, String(day), String(index)],
    { revalidate: KEPT_SECONDS },
  )().catch(() => undefined);
}

export async function withVisitorDatabase<T>(work: (open: () => DatabasePort) => Promise<T>, budget: VisitorBudget = "page"): Promise<T> {
  if (!cfBackend) return work(createVisitorClient);
  const { windowMs, atMidnight, anotherEveryMs } = BUDGETS[budget];
  const now = Date.now();
  const day = Math.floor(now / DAY_MS);
  const allowed = atMidnight + Math.floor((now % DAY_MS) / anotherEveryMs);
  const windows = windowsOf(budget, day);
  const isOpen = () => windows.some((openedAt) => openedAt !== undefined && now - openedAt < windowMs);
  const free = () => Array.from({ length: allowed }, (_, index) => index).filter((index) => windows[index] === undefined);

  if (!isOpen())
    await Promise.all(
      free().map(async (index) => {
        const openedAt = await sharedWindow(budget, day, index);
        windows[index] ??= openedAt;
      }),
    );

  const outsideCaches = AsyncLocalStorage.snapshot();
  let shared: Promise<unknown> | undefined;
  const open = () => {
    if (!isOpen()) {
      const [next] = free();
      if (next === undefined) throw new VisitorDatabasePausedError(anotherEveryMs - (now % anotherEveryMs));
      windows[next] = now;
      shared = outsideCaches(() => sharedWindow(budget, day, next, now));
    }
    return serviceReader();
  };
  try {
    return await work(open);
  } finally {
    await shared;
  }
}
