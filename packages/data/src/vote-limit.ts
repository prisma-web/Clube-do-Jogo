import { voteLimitFromCapabilities } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export const DEMO_VOTE_LIMIT = 3;

export async function readClubVoteLimit(supabase: DataSupabaseClient, clubId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('club_capabilities', { target_club: clubId });
  if (error) throw error;
  return voteLimitFromCapabilities(data && typeof data === 'object' && !Array.isArray(data) ? data.max_votes_per_member : null);
}
