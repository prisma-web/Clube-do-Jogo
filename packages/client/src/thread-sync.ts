import { CancelledError, focusManager, hashKey, replaceEqualDeep, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { THREAD_READ_LIMIT, threadChangeEffect, type ThreadChange } from '@clube-do-jogo/data';
import { dropMessage, isPendingMessage, mergeMessages, removeMessage, type ThreadMessage, type ThreadState } from '@clube-do-jogo/domain';
import { queryRetryDelay, shouldRetryQuery } from './query-cache';

export const THREAD_SYNC_GAP_MS = 500;
const SLOW_CONNECT_MS = 2_000;
const OVERLOAD_PAUSE = 8;

export interface ThreadSyncInput {
  queryClient: QueryClient;
  queryKey: QueryKey;
  read: (ids: readonly string[]) => Promise<ThreadMessage[]>;
  subscribe: (onChange: (change: ThreadChange) => void, onStatus: (status: string) => void) => () => void;
}

export interface ThreadSync {
  reconcile(): void;
  whileWriting<T>(id: string, write: () => Promise<T>): Promise<T>;
  whilePaused<T>(task: () => Promise<T>): Promise<T>;
  stop(): void;
}

type Reasons = Partial<Record<'posted' | 'changed' | 'reacted', true>>;

export function createThreadSync({ queryClient, queryKey, read, subscribe }: ThreadSyncInput): ThreadSync {
  const exact = { queryKey, exact: true } as const;
  const queue = new Map<string, Reasons>();
  const writing = new Map<string, number>();
  const writes = new Map<string, number>();
  const overtaken = new Set<string>();
  let whole = false;
  let wholeReads = 0;
  let paused = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timerAt = Infinity;
  let running = false;
  let failures = 0;
  let lastRun = -Infinity;
  let stopped = false;

  const loaded = () => queryClient.getQueryData<ThreadState>(queryKey);
  const shows = (id: string) => Boolean(loaded()?.messages.some((message) => message.id === id));
  const reading = () => queryClient.isFetching(exact) > 0;
  const patch = (update: (state: ThreadState) => ThreadState) => {
    queryClient.setQueryData<ThreadState>(queryKey, (current) => current && update(current));
  };
  const due = () => whole || [...queue.keys()].some((id) => !writing.has(id));
  const ask = (id: string, reason: keyof Reasons) => queue.set(id, { ...queue.get(id), [reason]: true });

  const awaitsOwnMessage = () => Boolean(loaded()?.messages.some(isPendingMessage));
  const nextDelay = () => (whole || awaitsOwnMessage() ? THREAD_SYNC_GAP_MS : Math.max(0, lastRun + THREAD_SYNC_GAP_MS - Date.now()));

  const schedule = (delay = nextDelay()) => {
    if (stopped || running || paused || !due() || !focusManager.isFocused()) return;
    const at = Date.now() + delay;
    if (at >= timerAt) return;
    clearTimeout(timer);
    timerAt = at;
    timer = setTimeout(() => void run(), delay);
  };

  const readWhole = async () => {
    whole = false;
    wholeReads += 1;
    overtaken.clear();
    const joinsOlderRead = reading() && !loaded();
    try {
      await queryClient.refetchQueries(exact, { throwOnError: true });
      whole ||= joinsOlderRead;
    } catch (error) {
      whole = true;
      throw error;
    }
  };

  const takeQueued = (): string[] => {
    const messages = loaded()?.messages ?? [];
    const known = new Set(messages.map((message) => message.id));
    const ids = new Set<string>();
    for (const [id, reasons] of queue) {
      if (writing.has(id) || ids.size >= THREAD_READ_LIMIT) continue;
      queue.delete(id);
      if (reasons.changed || (known.has(id) ? reasons.reacted : reasons.posted)) ids.add(id);
      if (reasons.changed) for (const reply of messages) if (reply.parent_id === id) ask(reply.id, 'reacted');
    }
    return [...ids];
  };

  const readQueued = async () => {
    if (reading()) await queryClient.refetchQueries(exact, { cancelRefetch: false });
    if (!loaded()) {
      whole = true;
      return;
    }
    const ids = takeQueued();
    if (!ids.length) return;
    const before = new Map(ids.map((id) => [id, writes.get(id)]));
    const items = await read(ids).catch((error: unknown) => {
      for (const id of ids) ask(id, 'changed');
      throw error;
    });
    if (stopped) return;
    if (whole) {
      for (const id of ids) ask(id, 'changed');
      return;
    }
    const settled = new Set(ids.filter((id) => !writing.has(id) && writes.get(id) === before.get(id)));
    for (const id of ids) if (!settled.has(id)) ask(id, 'changed');
    const returned = new Set(items.map((item) => item.id));
    const missing = (loaded()?.messages ?? []).filter(({ id }) => settled.has(id) && !returned.has(id));
    patch((current) => missing.reduce((state, { id }) => dropMessage(state, id), mergeMessages(current, items.filter(({ id }) => settled.has(id)))));
    if (missing.length) whole = true;
  };

  const run = async () => {
    timerAt = Infinity;
    running = true;
    let retry: number | undefined;
    try {
      await (whole ? readWhole() : readQueued());
      failures = 0;
      retry = THREAD_SYNC_GAP_MS;
    } catch (error) {
      if (error instanceof CancelledError) retry = THREAD_SYNC_GAP_MS;
      else retry = queryRetryDelay() * (shouldRetryQuery(failures++, error) ? 1 : OVERLOAD_PAUSE);
    } finally {
      running = false;
      lastRun = Date.now();
    }
    if (retry !== undefined) schedule(retry);
  };

  const reconcile = () => {
    whole = true;
    schedule();
  };

  const isCurrent = ({ id, parent_id: quoted }: ThreadMessage) =>
    Boolean(loaded()) && !whole && !reading() && !overtaken.has(id) && !shows(id) && (!quoted || (shows(quoted) && !overtaken.has(quoted)));

  const onChange = (change: ThreadChange) => {
    const effect = threadChangeEffect(change);
    const { message } = change;
    if (effect.type === 'changed' || effect.type === 'removed' || (effect.type === 'reacted' && !shows(effect.id))) overtaken.add(effect.id);
    if (effect.type === 'unknown') whole = true;
    else if (effect.type === 'posted' && message && isCurrent(message)) patch((state) => mergeMessages(state, [message]));
    else if (effect.type !== 'removed') ask(effect.id, effect.type);
    else {
      const cascades = change.table === 'club_comments';
      queue.delete(effect.id);
      const messages = loaded()?.messages;
      if (!messages || !cascades) whole = true;
      else if (!messages.some((message) => message.id === effect.id)) {
        const shown = new Set(messages.map((message) => message.id));
        for (const reply of messages) if (reply.parent_id && reply.parent_id !== effect.id && !shown.has(reply.parent_id)) ask(reply.id, 'changed');
      }
      patch((state) => (cascades ? removeMessage(state, 'cycle', effect.id) : dropMessage(state, effect.id)));
    }
    schedule();
  };

  let subscribing = true;
  let connected = false;
  let connectedOnce = false;
  const startedAt = Date.now();
  const unsubscribe = subscribe(onChange, (status) => {
    const connects = status === 'SUBSCRIBED' && !connected;
    connected = status === 'SUBSCRIBED';
    if (!connects) return;
    if (connectedOnce || Date.now() - startedAt > SLOW_CONNECT_MS) reconcile();
    else if (!subscribing) whole = true;
    connectedOnce = true;
  });
  subscribing = false;
  const unfocus = focusManager.subscribe(() => schedule());

  return {
    reconcile,
    async whileWriting(id, write) {
      writing.set(id, (writing.get(id) ?? 0) + 1);
      writes.set(id, (writes.get(id) ?? 0) + 1);
      const readsBefore = wholeReads;
      try {
        return await write();
      } finally {
        const left = (writing.get(id) ?? 1) - 1;
        if (left) writing.set(id, left);
        else writing.delete(id);
        if (wholeReads !== readsBefore) ask(id, 'changed');
        schedule();
      }
    },
    async whilePaused(task) {
      paused += 1;
      try {
        return await task();
      } finally {
        paused -= 1;
        schedule();
      }
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      unfocus();
    },
  };
}

const shared = new WeakMap<QueryClient, Map<string, { sync: ThreadSync; users: number }>>();

export function shareThreadSync(input: ThreadSyncInput): { sync: ThreadSync; release: () => void } {
  const open = shared.get(input.queryClient) ?? new Map<string, { sync: ThreadSync; users: number }>();
  shared.set(input.queryClient, open);
  const hash = hashKey(input.queryKey);
  const entry = open.get(hash) ?? { sync: createThreadSync(input), users: 0 };
  open.set(hash, entry);
  entry.users += 1;
  return {
    sync: entry.sync,
    release() {
      entry.users -= 1;
      if (entry.users) return;
      open.delete(hash);
      entry.sync.stop();
    },
  };
}

export function keepThreadIdentity(previous: unknown, next: unknown): unknown {
  const before = previous as ThreadState | undefined;
  const after = next as ThreadState;
  if (!before) return after;
  const known = new Map(before.messages.map((message) => [message.id, message]));
  const renewed = after.messages.map((message) => replaceEqualDeep(known.get(message.id), message) as ThreadMessage);
  const same = renewed.length === before.messages.length && renewed.every((message, index) => message === before.messages[index]);
  const state: ThreadState = { ...after, messages: same ? before.messages : renewed };
  return (Object.keys(state) as (keyof ThreadState)[]).every((field) => state[field] === before[field]) ? before : state;
}
