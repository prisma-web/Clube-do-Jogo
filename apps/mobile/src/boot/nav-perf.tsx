import { Profiler, useEffect, type ReactNode } from 'react';
import { BackHandler } from 'react-native';
import { usePathname } from 'expo-router';
import { dehydrate, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isPersistable } from '@clube-do-jogo/client';

export const NAV_PERF = process.env.EXPO_PUBLIC_NAV_PERF === '1';

const TICK = 16;
const BUSY_GAP = 50;
const QUIET = 600;
const LIMIT = 15_000;

interface Run {
  label: string;
  tap: number;
  route: number | null;
  lastBusy: number;
  longest: number;
  commits: number;
  renderMs: number;
  tabs: Record<string, number>;
  fetched: number;
}

let run: Run | null = null;
let client: QueryClient | null = null;
let lastTick = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

const now = () => performance.now();
const round = (value: number) => Math.round(value);

function finish() {
  if (timer) clearTimeout(timer);
  timer = null;
  const done = run;
  run = null;
  if (!done) return;
  const persist = client ? persistCost(client) : null;
  console.log(
    `[navperf] ${JSON.stringify({
      label: done.label,
      route: done.route === null ? null : round(done.route - done.tap),
      settled: round(done.lastBusy - done.tap),
      longestBlock: round(done.longest),
      commits: done.commits,
      renderMs: round(done.renderMs),
      tabs: Object.fromEntries(Object.entries(done.tabs).map(([id, ms]) => [id, round(ms)])),
      fetched: done.fetched,
      ...persist,
    })}`,
  );
}

function persistCost(queryClient: QueryClient) {
  const start = now();
  const state = dehydrate(queryClient, { shouldDehydrateQuery: isPersistable, shouldDehydrateMutation: () => false });
  const text = JSON.stringify(state);
  return { persistMs: round(now() - start), persistKB: round(text.length / 1024), persisted: state.queries.length };
}

function tick() {
  const t = now();
  const gap = t - lastTick;
  lastTick = t;
  const current = run;
  if (!current) return;
  if (gap > BUSY_GAP) {
    current.lastBusy = t;
    current.longest = Math.max(current.longest, gap);
  }
  if (client && client.isFetching() > 0) current.lastBusy = t;
  if (t - current.lastBusy > QUIET || t - current.tap > LIMIT) {
    finish();
    return;
  }
  timer = setTimeout(tick, TICK);
}

export function markNav(label: string) {
  if (!NAV_PERF) return;
  finish();
  const t = now();
  run = { label, tap: t, route: null, lastBusy: t, longest: 0, commits: 0, renderMs: 0, tabs: {}, fetched: 0 };
  lastTick = t;
  timer = setTimeout(tick, TICK);
}

function routeShown() {
  const current = run;
  if (!current || current.route !== null) return;
  requestAnimationFrame(() => {
    if (run === current && current.route === null) current.route = now();
  });
}

function onCommit(id: string, _phase: string, actualDuration: number) {
  if (!run) return;
  if (id !== 'nav') {
    run.tabs[id] = (run.tabs[id] ?? 0) + actualDuration;
    return;
  }
  run.commits += 1;
  run.renderMs += actualDuration;
}

function Probe() {
  const path = usePathname();
  const queryClient = useQueryClient();
  useEffect(() => {
    client = queryClient;
    return queryClient.getQueryCache().subscribe((event) => {
      if (run && event.type === 'updated' && event.action.type === 'fetch') run.fetched += 1;
    });
  }, [queryClient]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      markNav('back');
      return false;
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    routeShown();
  }, [path]);
  return null;
}

export function NavPerfScope({ id, children }: { id: string; children: ReactNode }) {
  if (!NAV_PERF) return children;
  return (
    <Profiler id={id} onRender={onCommit}>
      {children}
    </Profiler>
  );
}

export function NavPerf({ children }: { children: ReactNode }) {
  if (!NAV_PERF) return children;
  return (
    <Profiler id="nav" onRender={onCommit}>
      <Probe />
      {children}
    </Profiler>
  );
}
