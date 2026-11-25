import type { RealtimeChannel } from "@supabase/supabase-js";
import type { DataSupabaseClient } from "@clube-do-jogo/data";

/**
 * Subscribes a realtime channel on the next tick and returns its cleanup.
 *
 * The Realtime server shares one Postgres subscription between joins with identical
 * parameters on a socket. When a component unmounts and mounts again in the same commit
 * (React StrictMode, a keyed remount on club switch), the old channel's leave arrives after
 * the new join and tears down the shared subscription, so the new channel ends with
 * "Unable to subscribe to changes" and never receives events. Deferring the join until
 * after the previous cleanup keeps leave-before-join ordering.
 */
export function subscribeChannel(
  client: DataSupabaseClient,
  create: () => RealtimeChannel,
): () => void {
  let channel: RealtimeChannel | null = null;
  const timer = setTimeout(() => {
    channel = create().subscribe();
  }, 0);
  return () => {
    clearTimeout(timer);
    if (channel) void client.removeChannel(channel);
  };
}
