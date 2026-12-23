import { type AvatarCrop } from '@clube-do-jogo/domain';
import { demoProfiles } from '@clube-do-jogo/domain/demo';
import type { ClubRole } from './clubs';
import { isAbsentFunction } from './errors';
import type { DatabasePort } from './port';

export interface ClubMember {
  user_id: string;
  role: ClubRole;
  status: 'active' | 'banned';
  name: string;
  avatar_url: string | null;
  avatar_crop: AvatarCrop | null;
}

export type ClubMemberAction = 'admin' | 'member' | 'transfer' | 'removed' | 'banned' | 'unban' | 'leave';

const ROLE_ORDER: Record<ClubRole, number> = { owner: 0, admin: 1, member: 2 };

export function sortClubMembers(members: readonly ClubMember[]): ClubMember[] {
  return [...members].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name, 'pt-BR'));
}

export function demoClubMembers(userId: string | null | undefined): ClubMember[] {
  return demoProfiles.map(profile => ({
    user_id: profile.id,
    role: profile.id === userId ? 'owner' : 'member',
    status: 'active',
    name: profile.name || 'Membro',
    avatar_url: profile.avatar_url,
    avatar_crop: profile.avatar_crop ?? null,
  }));
}

type MemberRow = { user_id: string; role: string; status: string; name: string | null; avatar_url: string | null; avatar_crop: unknown };

function memberFromRow(row: MemberRow): ClubMember {
  return {
    user_id: row.user_id,
    role: row.role as ClubRole,
    status: row.status as ClubMember['status'],
    name: row.name || 'Membro',
    avatar_url: row.avatar_url ?? null,
    avatar_crop: (row.avatar_crop ?? null) as AvatarCrop | null,
  };
}

export async function readClubMembers(supabase: DatabasePort, clubId: string, manager: boolean): Promise<ClubMember[]> {
  const { data, error } = await supabase.rpc('club_member_list', { target_club: clubId, include_banned: manager });
  if (isAbsentFunction(error)) return readClubMembersInTwoSteps(supabase, clubId, manager);
  if (error) throw error;
  return sortClubMembers(((data ?? []) as MemberRow[]).map(memberFromRow));
}

async function readClubMembersInTwoSteps(supabase: DatabasePort, clubId: string, manager: boolean): Promise<ClubMember[]> {
  const { data, error } = await supabase
    .from('club_memberships')
    .select('user_id,role,status')
    .eq('club_id', clubId)
    .in('status', manager ? ['active', 'banned'] : ['active']);
  if (error) throw error;
  const rows = data ?? [];
  const { data: profiles, error: profilesError } = rows.length
    ? await supabase.from('profiles').select('id,name,avatar_url,avatar_crop').in('id', rows.map(row => row.user_id))
    : { data: [], error: null };
  if (profilesError) throw profilesError;
  const byId = new Map((profiles ?? []).map(profile => [profile.id, profile]));
  return sortClubMembers(rows.map(row => {
    const profile = byId.get(row.user_id);
    return memberFromRow({ ...row, name: profile?.name ?? null, avatar_url: profile?.avatar_url ?? null, avatar_crop: profile?.avatar_crop ?? null });
  }));
}

export async function manageClubMember(supabase: DatabasePort, clubId: string, userId: string, action: ClubMemberAction): Promise<void> {
  const { error } = await supabase.rpc('manage_club_member', { target_club: clubId, target_user: userId, action });
  if (error) throw error;
}
