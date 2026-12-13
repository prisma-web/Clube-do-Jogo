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

type SharedChannel = {
  channel: RealtimeChannel;
  listeners: Set<ChangeListener>;
  status?: string;
  release?: ReturnType<typeof setTimeout>;
};

const open = new WeakMap<RealtimeClient, Map<string, SharedChannel>>();
let opened = 0;

function changesTopic(bindings: readonly ChangeBinding[]): string {
  return bindings.map(binding => `${binding.table}:${binding.event}:${binding.filter ?? ''}`).join('|');
}

function openChannel(realtime: RealtimeClient, channels: Map<string, SharedChannel>, topic: string, bindings: readonly ChangeBinding[]): SharedChannel {
  const listeners = new Set<ChangeListener>();
  const deliver = (change: TableChange) => {
    for (const listener of listeners) listener.onChange(change);
  };
  const channel = bindings.reduce(
    (current, binding) => current.on('postgres_changes', { ...binding, schema: 'public' }, deliver),
    realtime.channel(`${topic}#${++opened}`),
  );
  const shared: SharedChannel = { channel, listeners };
  channels.set(topic, shared);
  channel.subscribe(status => {
    shared.status = status;
    if (status === 'CLOSED' && channels.get(topic) === shared) channels.delete(topic);
    for (const listener of listeners) listener.onStatus?.(status);
  });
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
      void realtime.removeChannel(shared.channel);
    }, CHANNEL_RELEASE_MS);
  };
}
