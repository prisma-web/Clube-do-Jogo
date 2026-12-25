export * from './account-preferences';
export * from './adapters/cf-account';
export * from './adapters/cf-auth';
export * from './adapters/cf-data-port';
export * from './adapters/cf-realtime';
export * from './adapters/cf-request';
export * from './adapters/neon-postgrest';
export * from './api';
export * from './api-contracts';
export * from './comments';
export * from './admin';
export * from './client';
export * from './club-scope';
export * from './clubs';
export * from './club-members';
export * from './threads';
export * from './club-rpc';
export * from './club-admin';
export * from './invites';
export * from './meetings';
export * from './diary';
export * from './latest-save';
export * from './library-order';
export * from './demo';
export * from './errors';
export * from './explore';
export * from './follows';
export * from './media';
export * from './mfa';
export * from './notes';
export * from './noted-games';
export * from './public-profile';
export * from './registros';
export * from './profiles';
export * from './notification-details';
export * from './notifications';
export * from './profile-showcase';
export * from './visitor-profile';
export * from './rewards';
export * from './goty';
export * from './retrospective';
export * from './badges';
export * from './vote-targets';
export * from './vote-limit';
export * from './realtime';
export * from './port';
export * from './club-cycles';
export * from './app-shell';
export * from './supabase';

import type { DataSupabaseClient } from './supabase';
import { DataClient } from './client';
import type {
  DiscoverSource,
  Game,
  ProfileWithGames,
  UserPlatform,
} from '@clube-do-jogo/domain';
import type { RankingFormula, RankingItem } from '@clube-do-jogo/domain';

export function fetchRankingData(
  supabase: DataSupabaseClient,
  votingMonth: string,
  userId: string,
  isDemo: boolean,
  historical = false,
  rankingFormula: RankingFormula = 'preference',
): Promise<RankingItem[]> {
  return new DataClient({
    supabase,
    rankingFormula,
  }).readRanking({ userId, isDemo, month: votingMonth, historical });
}

export function fetchGame(supabase: DataSupabaseClient, gameId: string, isDemo: boolean): Promise<Game | null> {
  return new DataClient({ supabase }).readGame({ userId: '', isDemo, gameId });
}

export function fetchGameOfMonth(supabase: DataSupabaseClient, month: string, isDemo: boolean): Promise<Game | null> {
  return new DataClient({ supabase }).readGameOfMonth({ userId: '', isDemo, month });
}

export function fetchUserPlatforms(supabase: DataSupabaseClient, userId: string, isDemo: boolean): Promise<UserPlatform[]> {
  return new DataClient({ supabase }).readUserPlatforms(userId, isDemo);
}

export function saveUserPlatformOrder(supabase: DataSupabaseClient, userId: string, order: readonly number[]): Promise<void> {
  return new DataClient({ supabase }).reorderUserPlatforms({ userId, isDemo: false, order });
}

export function fetchProfileWithGames(supabase: DataSupabaseClient, profileId: string, isDemo: boolean, voteMonth?: string): Promise<ProfileWithGames> {
  return new DataClient({ supabase }).readLibrary({ profileId, userId: profileId, isDemo, voteMonth });
}

export function fetchDiscovery(
  client: DataClient,
  userId: string,
  isDemo: boolean,
  source: DiscoverSource,
  search?: string,
  month?: string,
) {
  return client.readDiscovery({ userId, isDemo, source, search, month });
}
export * from './account';
export * from './custom-games';
export * from './custom-game-covers';
export * from './catalog-requests';
export * from './links';
