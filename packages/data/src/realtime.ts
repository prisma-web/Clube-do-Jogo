import type { RealtimeChannel, RealtimeClient, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { DataSupabaseClient } from './supabase';

export interface ChangeBinding {
  event: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  filter?: string;
}

export type TableChange = RealtimePostgresChangesPayload<Record<string, unknown>>;

export interface ChangeListener {
  onChange(change: TableChange, message?: Record<string, unknown>): void;
  onStatus?(status: string): void;
}

export const CHANNEL_RELEASE_MS = 1_000;
export const CHANNEL_REOPEN_MS = [1_000, 5_000, 30_000] as const;

type SharedChannel = {
  listeners: Set<ChangeListener>;
  status?: string;
  release?: ReturnType<typeof setTimeout>;
  connected(): boolean;
  close(): void;
};

const open = new WeakMap<RealtimeClient, Map<string, SharedChannel>>();
let opened = 0;

function changesTopic(bindings: readonly ChangeBinding[]): string {
  return bindings.map(binding => `${binding.table}:${binding.event}:${binding.filter ?? ''}`).join('|');
}

function openChannel(realtime: RealtimeClient, channels: Map<string, SharedChannel>, topic: string, bindings: readonly ChangeBinding[]): SharedChannel {
  let channel: RealtimeChannel | undefined;
  let reopen: ReturnType<typeof setTimeout> | undefined;
  let reopens = 0;
  const detach = () => {
    const previous = channel;
    channel = undefined;
    if (previous) {
      void Promise.resolve(realtime.removeChannel(previous)).then(
        status => {
          if (status !== 'ok') previous.teardown?.();
        },
        () => previous.teardown?.(),
      );
    }
  };
  const shared: SharedChannel = {
    listeners: new Set(),
    connected: () => channel !== undefined,
    close: () => {
      clearTimeout(reopen);
      reopen = undefined;
      detach();
    },
  };
  const live = () => channels.get(topic) === shared;
  const connect = () => {
    reopen = undefined;
    detach();
    const current = bindings.reduce(
      (built, binding) => built.on('postgres_changes', { ...binding, schema: 'public' }, change => {
        if (channel !== current) return;
        for (const listener of shared.listeners) listener.onChange(change);
      }),
      realtime.channel(`${topic}#${++opened}`),
    );
    channel = current;
    current.subscribe(status => {
      if (channel !== current) return;
      shared.status = status;
      if (status === 'SUBSCRIBED') reopens = 0;
      if (status === 'CLOSED' && live()) {
        detach();
        if (shared.listeners.size === 0) {
          clearTimeout(shared.release);
          shared.release = undefined;
          channels.delete(topic);
        } else {
          reopen = setTimeout(reconnect, CHANNEL_REOPEN_MS[Math.min(reopens++, CHANNEL_REOPEN_MS.length - 1)]);
        }
      }
      for (const listener of shared.listeners) listener.onStatus?.(status);
    });
  };
  const reconnect = () => {
    reopen = undefined;
    if (!live()) return;
    if (shared.listeners.size === 0) {
      clearTimeout(shared.release);
      shared.release = undefined;
      channels.delete(topic);
      return;
    }
    connect();
  };
  channels.set(topic, shared);
  connect();
  return shared;
}

export function watchChanges(supabase: DataSupabaseClient, bindings: readonly ChangeBinding[], listener: ChangeListener): () => void {
  const realtime = supabase.realtime;
  const channels = open.get(realtime) ?? new Map<string, SharedChannel>();
  open.set(realtime, channels);
  const topic = changesTopic(bindings);
  const shared = channels.get(topic) ?? openChannel(realtime, channels, topic, bindings);
  clearTimeout(shared.release);
  shared.release = undefined;
  shared.listeners.add(listener);
  if (shared.status) listener.onStatus?.(shared.status);
  return () => {
    if (!shared.listeners.delete(listener) || shared.listeners.size > 0) return;
    if (!shared.connected()) {
      if (channels.get(topic) === shared) channels.delete(topic);
      shared.close();
      return;
    }
    shared.release = setTimeout(() => {
      if (channels.get(topic) === shared) channels.delete(topic);
      shared.close();
    }, CHANNEL_RELEASE_MS);
  };
}
