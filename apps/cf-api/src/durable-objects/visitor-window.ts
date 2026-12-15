export const VISITOR_LIMIT = { perClient: 60, overall: 600, periodMs: 60_000, callsPerDay: 50_000 } as const;

const DAY_MS = 86_400_000;

type Window = { startedAt: number; hits: number };

export type VisitorState = { day: number; calls: number; all: Window; clients: Record<string, Window> };

export type VisitorAnswer = { verdict: "ok" | "client" | "everyone" | "day"; retryAfterSeconds: number };

const open = (window: Window | undefined, now: number): window is Window => window !== undefined && now - window.startedAt < VISITOR_LIMIT.periodMs;

const secondsUntil = (at: number, now: number) => Math.ceil((at - now) / 1000);

export function countVisitor(previous: VisitorState | undefined, client: string, now: number): VisitorAnswer & { state: VisitorState } {
  const day = Math.floor(now / DAY_MS);
  const spent = previous?.day === day ? previous.calls : 0;
  const all = open(previous?.all, now) ? previous.all : { startedAt: now, hits: 0 };
  const clients = Object.fromEntries(Object.entries(previous?.clients ?? {}).filter(([, window]) => open(window, now)));
  const mine = clients[client] ?? { startedAt: now, hits: 0 };
  const state = { day, calls: spent + 1, all, clients };
  if (spent >= VISITOR_LIMIT.callsPerDay) {
    return { verdict: "day", retryAfterSeconds: secondsUntil((day + 1) * DAY_MS, now), state: { ...state, calls: spent } };
  }
  if (all.hits >= VISITOR_LIMIT.overall) {
    return { verdict: "everyone", retryAfterSeconds: secondsUntil(all.startedAt + VISITOR_LIMIT.periodMs, now), state };
  }
  if (mine.hits >= VISITOR_LIMIT.perClient) {
    return { verdict: "client", retryAfterSeconds: secondsUntil(mine.startedAt + VISITOR_LIMIT.periodMs, now), state };
  }
  return {
    verdict: "ok",
    retryAfterSeconds: 0,
    state: { ...state, all: { ...all, hits: all.hits + 1 }, clients: { ...clients, [client]: { ...mine, hits: mine.hits + 1 } } },
  };
}
