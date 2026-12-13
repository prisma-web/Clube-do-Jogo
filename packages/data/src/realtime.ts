import type { RealtimeChannel, RealtimeClient, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { DataSupabaseClient } from './supabase';

export interface ChangeBinding {
  event: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  filter?: string;
}

export type TableChange = RealtimePostgresChangesPayload<Record<string, unknown>>;

export interface ChangeListener {
  onChange(change: TableChange): void;
  onStatus?(status: string): void;
}

export const CHANNEL_RELEASE_MS = 1_000;
export const CHANNEL_REOPEN_MS = [1_000, 5_000, 30_000] as const;

type SharedChannel = {
  listeners: Set<ChangeListener>;
  status?: string;
  release?: ReturnType<typeof setTimeout>;
  close(): void;
};

const open = new WeakMap<RealtimeClient, Map<string, SharedChannel>>();
let opened = 0;

function changesTopic(bindings: readonly ChangeBinding[]): string {
  return bindings.map(binding => `${binding.table}:${binding.event}:${binding.filter ?? ''}`).join('|');
}

function openChannel(realtime: RealtimeClient, channels: Map<string, SharedChannel>, topic: string, bindings: readonly ChangeBinding[]): SharedChannel {
  let channel: RealtimeChannel;
  let reopen: ReturnType<typeof setTimeout> | undefined;
  let reopens = 0;
  const shared: SharedChannel = {
    listeners: new Set(),
    close: () => {
      clearTimeout(reopen);
      void realtime.removeChannel(channel);
    },
  };
  const deliver = (change: TableChange) => {
    for (const listener of shared.listeners) listener.onChange(change);
  };
  const live = () => channels.get(topic) === shared;
  const connect = () => {
    channel = bindings.reduce(
      (current, binding) => current.on('postgres_changes', { ...binding, schema: 'public' }, deliver),
      realtime.channel(`${topic}#${++opened}`),
    );
    channel.subscribe(status => {
      shared.status = status;
      if (status === 'SUBSCRIBED') reopens = 0;
      if (status === 'CLOSED' && live()) {
        if (shared.listeners.size === 0) channels.delete(topic);
        else reopen = setTimeout(reconnect, CHANNEL_REOPEN_MS[Math.min(reopens++, CHANNEL_REOPEN_MS.length - 1)]);
      }
      for (const listener of shared.listeners) listener.onStatus?.(status);
    });
  };
  const reconnect = () => {
    if (live() && shared.listeners.size > 0) connect();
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
  shared.listeners.add(listener);
  if (shared.status) listener.onStatus?.(shared.status);
  return () => {
    if (!shared.listeners.delete(listener) || shared.listeners.size > 0) return;
    shared.release = setTimeout(() => {
      if (channels.get(topic) === shared) channels.delete(topic);
      shared.close();
    }, CHANNEL_RELEASE_MS);
  };
}
