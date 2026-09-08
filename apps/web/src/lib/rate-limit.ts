import type { SupabaseClient } from "@supabase/supabase-js";
export async function rateLimit(db: SupabaseClient, bucket: string) {
  const { data, error } = await db.rpc("consume_request_limit", {
    bucket_name: bucket,
  });
  return !error && data === true;
}
