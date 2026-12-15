import { isDiaryVisibility, type DiaryVisibility } from '@clube-do-jogo/domain';
import type { TablesUpdate } from './supabase';
import type { DatabasePort } from './port';

export type LibraryVisibility = 'private' | 'club_members';

export interface AccountPreferences {
  library_visibility: LibraryVisibility;
  diary_visibility: DiaryVisibility;
  profile_locked: boolean;
  push_enabled: boolean;
  can_lock_profile: boolean;
}

export type AccountPreferencesChange = Partial<Omit<AccountPreferences, 'can_lock_profile'>>;

export const DEFAULT_ACCOUNT_PREFERENCES: AccountPreferences = {
  library_visibility: 'private',
  diary_visibility: 'public',
  profile_locked: false,
  push_enabled: true,
  can_lock_profile: true,
};

export async function fetchAccountPreferences(supabase: DatabasePort, userId: string): Promise<AccountPreferences> {
  const { data, error } = await supabase.from('account_preferences').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULT_ACCOUNT_PREFERENCES;
  return {
    library_visibility: data.library_visibility === 'club_members' ? 'club_members' : 'private',
    diary_visibility: isDiaryVisibility(data.diary_visibility) ? data.diary_visibility : 'followers',
    profile_locked: data.profile_locked === true,
    push_enabled: data.push_enabled,
    can_lock_profile: typeof data.profile_locked === 'boolean',
  };
}

export async function saveAccountPreferences(supabase: DatabasePort, userId: string, change: AccountPreferencesChange): Promise<void> {
  const update: TablesUpdate<'account_preferences'> = change;
  const { error } = await supabase.from('account_preferences').upsert({ user_id: userId, ...update });
  if (error) throw error;
}
