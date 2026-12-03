import type { DataSupabaseClient } from "@clube-do-jogo/data";

export interface AccountPreferences {
  library_visibility: string;
  push_enabled: boolean;
}

export async function fetchAccountPreferences(supabase: DataSupabaseClient, userId: string): Promise<Partial<AccountPreferences> | null> {
  const { data, error } = await supabase
    .from("account_preferences")
    .select("library_visibility,push_enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveAccountPreferences(supabase: DataSupabaseClient, userId: string, change: Partial<AccountPreferences>) {
  const { error } = await supabase.from("account_preferences").upsert({ user_id: userId, ...change });
  if (error) throw error;
}
