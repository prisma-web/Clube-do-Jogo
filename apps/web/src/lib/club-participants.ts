import type { DataSupabaseClient } from "@clube-do-jogo/data";
/** Shared-profile RLS can span several clubs; UI participants must still match the selected club. */
export async function clubParticipantIds(
  db: DataSupabaseClient,
  clubId: string | null,
  userId: string,
): Promise<string[]> {
  if (!clubId) return [userId];
  const { data, error } = await db
    .from("club_memberships")
    .select("user_id")
    .eq("club_id", clubId)
    .eq("status", "active");
  if (error) throw error;
  return (data || []).map((row) => row.user_id);
}
