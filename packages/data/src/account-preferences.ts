import type { DataSupabaseClient } from './supabase';

export type LibraryVisibility = 'private' | 'club_members';

export async function fetchLibraryVisibility(supabase: DataSupabaseClient, userId: string): Promise<LibraryVisibility> {
  const { data, error } = await supabase.from('account_preferences').select('library_visibility').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.library_visibility === 'club_members' ? 'club_members' : 'private';
}

export async function saveLibraryVisibility(supabase: DataSupabaseClient, userId: string, visibility: LibraryVisibility): Promise<void> {
  const { error } = await supabase.from('account_preferences').upsert({ user_id: userId, library_visibility: visibility });
  if (error) throw error;
}
