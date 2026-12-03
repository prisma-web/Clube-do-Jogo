import type { GameLog } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export interface PublicLogGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year: number | null;
  platforms: string[] | null;
}

export type PublicLog = GameLog & { game: PublicLogGame | null };

export const PUBLIC_LOGS_PAGE_SIZE = 40;

const LOG_COLUMNS = '*, game:games(id,title,image_url,release_year,platforms)';

export async function fetchPublicLogs(
  supabase: DataSupabaseClient,
  { userId, own, reviews, offset }: { userId: string; own: boolean; reviews: boolean; offset: number },
): Promise<{ entries: PublicLog[]; hasMore: boolean }> {
  const logs = own
    ? supabase.rpc('profile_preview_logs', { as_follower: true }).select(LOG_COLUMNS)
    : supabase.from('game_logs').select(LOG_COLUMNS).eq('user_id', userId);
  const { data, error } = await (reviews ? logs.not('review', 'is', null).neq('review', '') : logs)
    .order('played_on', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + PUBLIC_LOGS_PAGE_SIZE);
  if (error) throw error;
  const rows = (data ?? []) as unknown as PublicLog[];
  return { entries: rows.slice(0, PUBLIC_LOGS_PAGE_SIZE), hasMore: rows.length > PUBLIC_LOGS_PAGE_SIZE };
}

export async function fetchIsBlocked(supabase: DataSupabaseClient, userId: string, profileId: string): Promise<boolean> {
  const { data, error } = await supabase.from('user_blocks').select('blocked_user_id').eq('user_id', userId).eq('blocked_user_id', profileId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function saveBlock(supabase: DataSupabaseClient, userId: string, profileId: string, block: boolean): Promise<void> {
  const { error } = block
    ? await supabase.from('user_blocks').insert({ user_id: userId, blocked_user_id: profileId })
    : await supabase.from('user_blocks').delete().eq('user_id', userId).eq('blocked_user_id', profileId);
  if (error && !(block && error.code === '23505')) throw error;
}

export async function fetchSharedClubs(supabase: DataSupabaseClient, profileId: string): Promise<string[]> {
  const { data, error } = await supabase.from('club_memberships').select('club_id').eq('user_id', profileId).eq('status', 'active');
  if (error) throw error;
  return data.map(row => row.club_id);
}

export async function reportMember(
  supabase: DataSupabaseClient,
  { clubId, userId, profileId, reason }: { clubId: string; userId: string; profileId: string; reason: string },
): Promise<void> {
  const { error } = await supabase.from('club_reports').insert({ club_id: clubId, reporter_id: userId, target_user_id: profileId, reason });
  if (error) throw error;
}
