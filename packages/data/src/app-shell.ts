import type { Profile } from '@clube-do-jogo/domain';
import { PUBLIC_PROFILE_COLUMNS } from './client';
import type { ClubRole } from './clubs';
import type { DatabasePort } from './port';
import type { TablesUpdate } from './supabase';

export type AccountProfilePatch = Partial<Pick<Profile, 'name' | 'bio' | 'avatar_url' | 'avatar_crop'>>;

export interface MembershipClubSettings {
  timezone?: string;
  art?: number | null;
  picture_updated_at?: string | null;
}

export interface ActiveMembershipRow {
  role: ClubRole;
  clubs: {
    id: string;
    name: string;
    slug: string;
    club_settings?: MembershipClubSettings | MembershipClubSettings[] | null;
  } | null;
}

export async function readAccountProfile(database: DatabasePort, userId: string): Promise<Profile | null> {
  const { data, error } = await database.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', userId).maybeSingle();
  if (error) throw error;
  return (data as Profile | null) || null;
}

export async function patchAccountProfile(database: DatabasePort, userId: string, patch: AccountProfilePatch): Promise<void> {
  const { error } = await database.from('profiles').update(patch as TablesUpdate<'profiles'>).eq('id', userId);
  if (error) throw error;
}

export async function readActiveMembershipRows(database: DatabasePort, userId: string): Promise<ActiveMembershipRow[]> {
  const { data, error } = await database
    .from('club_memberships')
    .select('role,clubs(id,name,slug,club_settings(timezone,art,picture_updated_at))')
    .eq('user_id', userId)
    .eq('status', 'active');
  if (error) throw error;
  return (data || []) as unknown as ActiveMembershipRow[];
}
