import { useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  errorText,
  fetchMeeting,
  listInvites,
  previewInvite,
  readBillingProducts,
  readClubAppearance,
  readClubMeetings,
  readClubModeration,
  readClubPlan,
  readClubPurchases,
  readClubSettings,
  readMemberInvitesSetting,
  setOptionVote,
  setRsvp,
  type ApiTransport,
  type BillingProductsResponse,
  type ClubAppearance,
} from '@clube-do-jogo/data';
import {
  CLUB_SETTINGS_DEFAULTS,
  rsvpAnsweredMessage,
  withDetailRsvp,
  withOptionVote,
  withSummaryRsvp,
  type ClubInviteListItem,
  type ClubInvitePreview,
  type ClubMeetingDetail,
  type ClubMeetings,
  type ClubMeetingSummary,
  type ClubModerationData,
  type ClubPlan,
  type ClubPurchase,
  type ClubSettingsForm,
  type MeetingOption,
  type RsvpStatus,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { retryOnlyWhenPaused, staleTimeOf, writeQuery } from './query-cache';
import { account, reader, useClientSession, type ClientSession } from './session';
import { signedOut } from './visitor-profile';

const signedIn = (session: { ready: boolean; userId: string | null; isDemo: boolean }) => session.ready && !!session.userId && !session.isDemo;
const memberOrDemo = (session: { ready: boolean; userId: string | null; isDemo: boolean }) => session.ready && (session.isDemo || !!session.userId);

export function useClubAppearance(clubIds: readonly string[]) {
  const session = useClientSession();
  return useQuery<Record<string, ClubAppearance>, Error>({
    queryKey: keys.clubAppearance(session, clubIds),
    enabled: signedIn(session) && clubIds.length > 0,
    queryFn: () => readClubAppearance(account(session), clubIds),
    staleTime: 60_000,
  });
}

export function useClubSettings(clubId: string | null) {
  const session = useClientSession();
  return useQuery<ClubSettingsForm, Error>({
    queryKey: keys.clubSettings(session, clubId ?? ''),
    enabled: session.ready && !!clubId,
    queryFn: () => (session.isDemo ? Promise.resolve(CLUB_SETTINGS_DEFAULTS) : readClubSettings(account(session), clubId!)),
    staleTime: 0,
  });
}

export function useMemberInvitesSetting(clubId: string | null, enabled: boolean) {
  const session = useClientSession();
  return useQuery<{ member_invites: boolean } | null, Error>({
    queryKey: keys.inviteSetting(session, clubId ?? ''),
    enabled: signedIn(session) && !!clubId && enabled,
    queryFn: () => readMemberInvitesSetting(account(session), clubId!),
  });
}

export function useInvites(clubId: string | null) {
  const session = useClientSession();
  return useQuery<ClubInviteListItem[], Error>({
    queryKey: keys.invites(session, clubId ?? ''),
    enabled: session.ready && !!clubId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : listInvites(account(session), clubId!)),
    staleTime: 0,
  });
}

export function useInvitePreview(value: string | null, enabled: boolean) {
  const session = useClientSession();
  return useQuery<ClubInvitePreview | null, Error>({
    queryKey: keys.invitePreview(session, value ?? ''),
    enabled: session.ready && !!value && enabled,
    queryFn: () =>
      signedOut(session) ? session.dataClient.explore.readPublicInvite(value!) : previewInvite(reader(session, 'Entre com uma conta para usar um convite.'), value!),
    staleTime: 0,
    retry: retryOnlyWhenPaused,
  });
}

export function useClubPlan(clubId: string | null) {
  const session = useClientSession();
  return useQuery<ClubPlan, Error>({
    queryKey: keys.clubPlan(session, clubId ?? ''),
    enabled: signedIn(session) && !!clubId,
    queryFn: () => readClubPlan(account(session), clubId!),
  });
}

export function useClubPurchases(clubId: string | null) {
  const session = useClientSession();
  return useQuery<ClubPurchase[], Error>({
    queryKey: keys.purchases(session, clubId ?? ''),
    enabled: memberOrDemo(session) && !!clubId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : readClubPurchases(account(session), clubId!, session.userId!)),
  });
}

export function useBillingProducts(api: ApiTransport | null) {
  const session = useClientSession();
  return useQuery<BillingProductsResponse, Error>({
    queryKey: keys.billingProducts(session),
    enabled: signedIn(session) && !!api,
    queryFn: () => readBillingProducts(api!),
    staleTime: 0,
    retry: retryOnlyWhenPaused,
  });
}

export function useClubModeration(clubId: string | null, manager: boolean) {
  const session = useClientSession();
  return useQuery<ClubModerationData, Error>({
    queryKey: keys.clubModeration(session, clubId ?? '', manager),
    enabled: memberOrDemo(session) && !!clubId,
    queryFn: () => (session.isDemo ? Promise.resolve({ reports: [], events: [], members: [] }) : readClubModeration(account(session), clubId!, manager)),
  });
}

export function rsvpActions(queryClient: QueryClient, session: ClientSession) {
  const myId = session.userId ?? '';
  const lists = keys.meetingLists(session);
  const detailOf = (meetingId: string) => keys.meeting(session, meetingId);
  const hold = (meetingId: string) => Promise.all([queryClient.cancelQueries({ queryKey: lists }), queryClient.cancelQueries({ queryKey: detailOf(meetingId) })]);
  const write = (meetingId: string, status: RsvpStatus | null, reason: string | null) => {
    queryClient.setQueriesData<ClubMeetingSummary[]>({ queryKey: lists }, current => (current ? withSummaryRsvp(current, meetingId, status) : current));
    writeQuery<ClubMeetingDetail | null>(queryClient, detailOf(meetingId), current => (current ? withDetailRsvp(current, myId, status, reason) : (current ?? null)));
  };
  const settle = (meetingId: string) => Promise.all([queryClient.invalidateQueries({ queryKey: lists }), queryClient.invalidateQueries({ queryKey: detailOf(meetingId) })]);
  const save = async (meetingId: string, next: RsvpAnswer, previous: RsvpAnswer, send: () => Promise<unknown>) => {
    await hold(meetingId);
    write(meetingId, next.status, next.reason);
    try {
      await send();
      return true;
    } catch (error) {
      write(meetingId, previous.status, previous.reason);
      session.notify.show({ message: errorText(error, 'Não foi possível registrar sua resposta.'), tone: 'error' });
      return false;
    } finally {
      void settle(meetingId);
    }
  };
  return { myId, save };
}

interface RsvpAnswer {
  status: RsvpStatus | null;
  reason: string | null;
}

function useRsvpCaches() {
  return rsvpActions(useQueryClient(), useClientSession());
}

function meetingsQuery(session: ReturnType<typeof useClientSession>, clubId: string) {
  return {
    queryKey: keys.meetings(session, clubId),
    queryFn: (): Promise<ClubMeetingSummary[]> => (session.isDemo ? Promise.resolve([]) : readClubMeetings(account(session), clubId)),
  };
}

export function useMeetings(clubId: string | null | undefined, options: { staleTime?: number } = {}) {
  const session = useClientSession();
  const rsvp = useRsvpCaches();
  const query = useQuery<ClubMeetingSummary[], Error>({
    ...meetingsQuery(session, clubId ?? ''),
    enabled: memberOrDemo(session) && !!clubId,
    ...staleTimeOf(options),
  });
  const applyRsvp = (meetingId: string, status: RsvpStatus | null, previous: RsvpStatus | null) =>
    rsvp.save(meetingId, { status, reason: null }, { status: previous, reason: null }, () => setRsvp(account(session), meetingId, status));
  const answer = async (meeting: ClubMeetingSummary, status: RsvpStatus) => {
    const previous = meeting.my_rsvp;
    session.notify.dismiss();
    if (await applyRsvp(meeting.id, status, previous))
      session.notify.show({ message: rsvpAnsweredMessage(status), undo: () => void applyRsvp(meeting.id, previous, status) });
  };
  return { ...query, answer };
}

export function useClubsMeetings(clubIds: readonly string[], options: { staleTime?: number } = {}): ClubMeetings[] {
  const session = useClientSession();
  return useQueries({
    queries: clubIds.map((clubId) => ({
      ...meetingsQuery(session, clubId),
      enabled: memberOrDemo(session),
      ...staleTimeOf(options),
    })),
    combine: (results) => results.flatMap(({ data }, index) => (data ? [{ clubId: clubIds[index]!, meetings: data }] : [])),
  });
}

export function useMeeting(meetingId: string, enabled = true) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const rsvp = useRsvpCaches();
  const key = keys.meeting(session, meetingId);
  const myId = rsvp.myId;
  const query = useQuery<ClubMeetingDetail | null, Error>({
    queryKey: key,
    enabled: session.ready && !!meetingId && enabled,
    queryFn: () => (session.isDemo ? Promise.resolve(null) : fetchMeeting(account(session), meetingId)),
    staleTime: 0,
  });
  const edit = (update: (detail: ClubMeetingDetail) => ClubMeetingDetail) =>
    writeQuery<ClubMeetingDetail | null>(queryClient, key, current => (current ? update(current) : (current ?? null)));
  const fail = (error: unknown, fallback: string) => session.notify.show({ message: errorText(error, fallback), tone: 'error' });
  const saveRsvp = (status: RsvpStatus | null, reason: string | null) => {
    const previous = queryClient.getQueryData<ClubMeetingDetail | null>(key)?.my_rsvp ?? null;
    return rsvp.save(meetingId, { status, reason }, { status: previous?.status ?? null, reason: previous?.reason ?? null }, () => setRsvp(account(session), meetingId, status, reason));
  };
  const vote = async (option: MeetingOption) => {
    const available = !option.mine;
    await queryClient.cancelQueries({ queryKey: key });
    edit(current => withOptionVote(current, option.id, myId, available));
    try {
      await setOptionVote(account(session), option.id, available);
    } catch (error) {
      edit(current => withOptionVote(current, option.id, myId, !available));
      fail(error, 'Não foi possível registrar sua disponibilidade.');
    }
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  return { ...query, myId, saveRsvp, vote, fail, edit, refresh };
}
