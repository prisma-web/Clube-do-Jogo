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

export async function fetchIsBlocked(supabase: DataSupabaseClient, userId: string, personId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_blocks")
    .select("blocked_user_id")
    .eq("user_id", userId)
    .eq("blocked_user_id", personId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function saveBlocked(supabase: DataSupabaseClient, userId: string, personId: string, blocked: boolean) {
  const table = supabase.from("user_blocks");
  const { error } = blocked
    ? await table.upsert({ user_id: userId, blocked_user_id: personId })
    : await table.delete().eq("user_id", userId).eq("blocked_user_id", personId);
  if (error) throw error;
}

export async function fetchMemberClubIds(supabase: DataSupabaseClient, personId: string): Promise<string[]> {
  const { data, error } = await supabase.from("club_memberships").select("club_id").eq("user_id", personId).eq("status", "active");
  if (error) throw error;
  return data.map((row) => row.club_id);
}

export async function reportMember(supabase: DataSupabaseClient, report: { club_id: string; reporter_id: string; target_user_id: string; reason: string }) {
  const { error } = await supabase.from("club_reports").insert(report);
  if (error) throw error;
}
