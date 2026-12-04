import type { FollowState, PersonCard } from '@clube-do-jogo/domain';
import type { DataSupabaseClient } from './supabase';

export interface FollowRequest extends PersonCard {
  bio: string | null;
  created_at: string;
}

export interface FollowGraph {
  following: string[];
  followers: string[];
  requested: string[];
}

const ABSENT_FROM_SERVER = ['42P01', 'PGRST202', 'PGRST205'];

export async function fetchFollowGraph(supabase: DataSupabaseClient, userId: string): Promise<FollowGraph> {
  const [follows, requests] = await Promise.all([
    supabase.from('user_follows').select('follower_id,followee_id').limit(4000),
    supabase.from('follow_requests').select('target_id').eq('requester_id', userId),
  ]);
  if (follows.error) throw follows.error;
  if (requests.error && !ABSENT_FROM_SERVER.includes(requests.error.code)) throw requests.error;
  return {
    following: follows.data.filter(row => row.follower_id === userId).map(row => row.followee_id),
    followers: follows.data.filter(row => row.followee_id === userId).map(row => row.follower_id),
    requested: (requests.data ?? []).map(row => row.target_id),
  };
}

export async function saveFollow(supabase: DataSupabaseClient, userId: string, follow: boolean): Promise<Extract<FollowState, 'following' | 'requested'> | null> {
  const { data, error } = await supabase.rpc(follow ? 'follow_user' : 'unfollow_user', { target_user: userId });
  if (error) throw error;
  if (!follow) return null;
  return data ? 'following' : 'requested';
}

export async function fetchFollowRequests(supabase: DataSupabaseClient): Promise<FollowRequest[]> {
  const { data, error } = await supabase.rpc('my_follow_requests');
  if (error && ABSENT_FROM_SERVER.includes(error.code)) return [];
  if (error) throw error;
  return (data ?? []) as unknown as FollowRequest[];
}

export async function answerFollowRequest(supabase: DataSupabaseClient, requesterId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_follow_request', { requester: requesterId, accept });
  if (error) throw error;
}

export async function removeFollower(supabase: DataSupabaseClient, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_follower', { target_user: userId });
  if (error) throw error;
}
