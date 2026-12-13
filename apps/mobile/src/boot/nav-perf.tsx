import { Profiler, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { BackHandler, Systrace } from 'react-native';
import { usePathname } from 'expo-router';
import { dehydrate, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isPersistable } from '@clube-do-jogo/client';
import { themedRenders } from './nav-counter';

export const NAV_PERF = process.env.EXPO_PUBLIC_NAV_PERF === '1';

const TICK = 16;
const BUSY_GAP = 50;
const QUIET = 600;
const LIMIT = 15_000;
const PRESS_WINDOW = 2_000;
const TRACE = 'nav:press-to-frame';

interface Press {
  label: string;
  at: number;
  cookie: number;
}

interface Run {
  label: string;
  press: Press | null;
  tap: number;
  commit: number | null;
  layout: number | null;
  frame: number | null;
  route: number | null;
  lastBusy: number;
  longest: number;
  commits: number;
  renderMs: number;
  tabs: Record<string, number>;
  fetched: number;
  animStart: number | null;
  animEnd: number | null;
  body: number | null;
  bodyMode: string | null;
  themedAtTap: number;
}

let run: Run | null = null;
let held: Press | null = null;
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
  const since = (at: number | null) => (at === null ? null : round(at - done.tap));
  const fromPress = (at: number | null) => (at === null || !done.press ? null : round(at - done.press.at));
  if (done.press && done.frame === null) Systrace.endAsyncEvent(TRACE, done.press.cookie);
  console.log(
    `[navperf] ${JSON.stringify({
      label: done.label,
      held: done.press ? round(done.tap - done.press.at) : null,
      pressToFrame: fromPress(done.frame),
      commit: since(done.commit),
      layout: since(done.layout),
      frame: since(done.frame),
      route: done.route === null ? null : round(done.route - done.tap),
      animStart: done.animStart === null ? null : round(done.animStart - done.tap),
      animEnd: done.animEnd === null ? null : round(done.animEnd - done.tap),
      bodyMode: done.bodyMode,
      body: done.body === null ? null : round(done.body - done.tap),
      settled: round(done.lastBusy - done.tap),
      longestBlock: round(done.longest),
      commits: done.commits,
      renderMs: round(done.renderMs),
      tabs: Object.fromEntries(Object.entries(done.tabs).map(([id, ms]) => [id, round(ms)])),
      fetched: done.fetched,
      themedRenders: themedRenders() - done.themedAtTap,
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

export function markPress(label: string) {
  if (!NAV_PERF) return;
  if (held) Systrace.endAsyncEvent(TRACE, held.cookie);
  held = { label, at: now(), cookie: Systrace.beginAsyncEvent(TRACE) };
}

export function markNav(label: string) {
  if (!NAV_PERF) return;
  finish();
  const t = now();
  const press = held && t - held.at < PRESS_WINDOW ? held : null;
  held = null;
  run = { label, press, tap: t, commit: null, layout: null, frame: null, route: null, lastBusy: t, longest: 0, commits: 0, renderMs: 0, tabs: {}, fetched: 0, animStart: null, animEnd: null, body: null, bodyMode: null, themedAtTap: themedRenders() };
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

export function markTransition(phase: 'start' | 'end') {
  const current = run;
  if (!current) return;
  const t = now();
  if (phase === 'start') current.animStart ??= t;
  else current.animEnd ??= t;
  current.lastBusy = Math.max(current.lastBusy, t);
}

export function markDestination(phase: 'commit' | 'layout') {
  const current = run;
  if (!current) return;
  if (phase === 'layout') {
    current.layout ??= now();
    return;
  }
  if (current.commit !== null) return;
  current.commit = now();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (run !== current || current.frame !== null) return;
      current.frame = now();
      if (current.press) Systrace.endAsyncEvent(TRACE, current.press.cookie);
    }),
  );
}

export function useDestinationMark(shown: boolean) {
  useLayoutEffect(() => {
    if (NAV_PERF && shown) markDestination('commit');
  }, [shown]);
}

export function markBody(phase: 'mode' | 'mounted', mode?: string) {
  const current = run;
  if (!current) return;
  if (phase === 'mode') current.bodyMode ??= mode ?? null;
  else current.body ??= now();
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
