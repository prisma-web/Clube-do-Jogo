import { useQuery } from '@tanstack/react-query';
import type { ClubCardSummary, GotyCardData } from '@clube-do-jogo/data';
import { GOTY_2026_DEFAULT_EVENT, type ClubMeetingSummary, type ExploreFriends, type ExploreHome, type GotyEventConfig, type PendingClubVotes, type StaffPost } from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession } from './session';

export function useExploreHome() {
  const session = useClientSession();
  return useQuery<ExploreHome, Error>({
    queryKey: keys.exploreHome(session),
    enabled: session.ready,
    queryFn: () => (session.isDemo ? Promise.resolve(session.dataClient.demo.readExploreHome()) : session.dataClient.explore.readHome()),
    staleTime: 120_000,
  });
}

export function useExploreFriends() {
  const session = useClientSession();
  return useQuery<ExploreFriends, Error>({
    queryKey: keys.exploreFriends(session),
    enabled: session.ready && Boolean(session.userId),
    queryFn: () => (session.isDemo ? Promise.resolve(session.dataClient.demo.readExploreFriends()) : session.dataClient.explore.readFriends()),
    staleTime: 60_000,
  });
}

export function useStaffPost(id: string) {
  const session = useClientSession();
  return useQuery<StaffPost | null, Error>({
    queryKey: keys.staffPost(session, id),
    enabled: session.ready && Boolean(id),
    queryFn: () => session.dataClient.explore.readStaffPost(id),
    staleTime: 300_000,
  });
}

export function usePendingVotes() {
  const session = useClientSession();
  return useQuery<PendingClubVotes[], Error>({
    queryKey: keys.pendingVotes(session),
    enabled: session.ready && Boolean(session.userId),
    queryFn: () => session.dataClient.readPendingVotes(session.isDemo),
    staleTime: 60_000,
  });
}

export function useGotyEdition() {
  const session = useClientSession();
  return useQuery<GotyEventConfig, Error>({
    queryKey: keys.gotyEdition(session),
    enabled: session.ready && Boolean(session.userId),
    queryFn: () => (session.isDemo ? Promise.resolve({ ...GOTY_2026_DEFAULT_EVENT }) : session.dataClient.goty.readEdition()),
    staleTime: 120_000,
  });
}

export function useGotyCard(editionYear: number | undefined) {
  const session = useClientSession();
  return useQuery<GotyCardData, Error>({
    queryKey: keys.gotyCard(session, editionYear ?? 0),
    enabled: session.ready && Boolean(session.userId) && editionYear !== undefined,
    queryFn: () => session.dataClient.goty.readCard({ userId: session.userId!, isDemo: session.isDemo, editionYear: editionYear! }),
  });
}

export function useClubCards() {
  const session = useClientSession();
  return useQuery<ClubCardSummary[], Error>({
    queryKey: keys.clubCards(session),
    enabled: session.ready && Boolean(session.userId),
    queryFn: () => session.dataClient.readClubCards(session.isDemo),
  });
}

export function useClubMeetings(clubId: string | null | undefined) {
  const session = useClientSession();
  return useQuery<ClubMeetingSummary[], Error>({
    queryKey: keys.meetings(session, clubId ?? ''),
    enabled: session.ready && Boolean(session.userId) && Boolean(clubId) && session.dataClient.clubId === clubId,
    queryFn: () => session.dataClient.readMeetings(session.isDemo),
    staleTime: 120_000,
  });
}
