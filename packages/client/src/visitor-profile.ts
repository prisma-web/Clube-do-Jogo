import type { QueryClient } from '@tanstack/react-query';
import type { PublicProfilePage } from '@clube-do-jogo/data';
import { keys } from './keys';
import type { ClientSession } from './session';

const FRESH_MS = 5_000;

export const signedOut = (session: Pick<ClientSession, 'userId' | 'isDemo'>) => !session.userId && !session.isDemo;

export function readVisitorProfile(client: QueryClient, session: ClientSession, profileId: string): Promise<PublicProfilePage | null> {
  return client.fetchQuery({
    queryKey: [...keys.diary(session), 'visitor-profile', profileId],
    staleTime: FRESH_MS,
    queryFn: () => session.dataClient.explore.readPublicProfile(profileId),
  });
}
