import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type { AvatarCrop } from "./types";

/** An active member of the club, as the "card" used across phase 2 payloads. */
export interface ClubMember {
  id: string;
  name: string;
  avatar_url: string | null;
  avatar_crop?: AvatarCrop | null;
  role: "owner" | "admin" | "member";
}

/** Cache key (per club, through `useStaleQuery`) shared by the hub, the mention picker and the invite screen. */
export const CLUB_MEMBERS_KEY = "club-members";

/** Active members of the club with their profile, ordered by name. Two small requests. */
export async function fetchClubMembers(supabase: DataSupabaseClient, clubId: string): Promise<ClubMember[]> {
  const { data: memberships, error } = await supabase
    .from("club_memberships")
    .select("user_id,role")
    .eq("club_id", clubId)
    .eq("status", "active");
  if (error) throw error;
  const rows = (memberships || []) as Array<{ user_id: string; role: ClubMember["role"] }>;
  if (!rows.length) return [];
  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id,name,avatar_url,avatar_crop")
    .in(
      "id",
      rows.map((row) => row.user_id),
    );
  if (profilesError) throw profilesError;
  const byId = new Map(((profiles || []) as Array<Omit<ClubMember, "role">>).map((profile) => [profile.id, profile]));
  return rows
    .map((row) => ({
      id: row.user_id,
      role: row.role,
      name: byId.get(row.user_id)?.name || "Membro",
      avatar_url: byId.get(row.user_id)?.avatar_url || null,
      avatar_crop: byId.get(row.user_id)?.avatar_crop || null,
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
}
