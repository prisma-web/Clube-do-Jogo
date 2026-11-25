import type { RealtimeChannel } from "@supabase/supabase-js";
import type { DataSupabaseClient } from "@clube-do-jogo/data";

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
