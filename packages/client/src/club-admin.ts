import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  type ClubMeetingSummary,
  type ClubModerationData,
  type ClubPlan,
  type ClubPurchase,
  type ClubSettingsForm,
  type MeetingOption,
  type RsvpStatus,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { staleTimeOf, writeQuery } from './query-cache';
import { account, useClientSession } from './session';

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
    queryFn: () => {
      const client = session.supabase();
      if (!client) throw new Error('Entre com uma conta para usar um convite.');
      return previewInvite(client, value!);
    },
    staleTime: 0,
    retry: false,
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
    retry: false,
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

export function useMeetings(clubId: string | null | undefined, options: { staleTime?: number } = {}) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const key = keys.meetings(session, clubId ?? '');
  const query = useQuery<ClubMeetingSummary[], Error>({
    queryKey: key,
    enabled: memberOrDemo(session) && !!clubId,
    queryFn: () => (session.isDemo ? Promise.resolve([]) : readClubMeetings(account(session), clubId!)),
    staleTime: 0,
    ...staleTimeOf(options),
  });
  const apply = (meetingId: string, status: RsvpStatus | null) =>
    writeQuery<ClubMeetingSummary[]>(queryClient, key, current => withSummaryRsvp(current || [], meetingId, status));
  const applyRsvp = async (meetingId: string, status: RsvpStatus | null, previous: RsvpStatus | null) => {
    await queryClient.cancelQueries({ queryKey: key });
    apply(meetingId, status);
    try {
      await setRsvp(account(session), meetingId, status);
      return true;
    } catch (error) {
      apply(meetingId, previous);
      session.notify.show({ message: errorText(error, 'Não foi possível registrar sua resposta.'), tone: 'error' });
      return false;
    }
  };
  const answer = async (meeting: ClubMeetingSummary, status: RsvpStatus) => {
    const previous = meeting.my_rsvp;
    session.notify.dismiss();
    if (await applyRsvp(meeting.id, status, previous))
      session.notify.show({ message: rsvpAnsweredMessage(status), undo: () => void applyRsvp(meeting.id, previous, status) });
  };
  return { ...query, answer };
}

export function useMeeting(meetingId: string, enabled = true) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const key = keys.meeting(session, meetingId);
  const myId = session.userId ?? '';
  const query = useQuery<ClubMeetingDetail | null, Error>({
    queryKey: key,
    enabled: session.ready && !!meetingId && enabled,
    queryFn: () => (session.isDemo ? Promise.resolve(null) : fetchMeeting(account(session), meetingId)),
    staleTime: 0,
  });
  const edit = (update: (detail: ClubMeetingDetail) => ClubMeetingDetail) =>
    writeQuery<ClubMeetingDetail | null>(queryClient, key, current => (current ? update(current) : (current ?? null)));
  const fail = (error: unknown, fallback: string) => session.notify.show({ message: errorText(error, fallback), tone: 'error' });
  const saveRsvp = async (status: RsvpStatus | null, reason: string | null) => {
    await queryClient.cancelQueries({ queryKey: key });
    const previous = queryClient.getQueryData<ClubMeetingDetail | null>(key)?.my_rsvp ?? null;
    edit(current => withDetailRsvp(current, myId, status, reason));
    try {
      await setRsvp(account(session), meetingId, status, reason);
      return true;
    } catch (error) {
      edit(current => withDetailRsvp(current, myId, previous?.status ?? null, previous?.reason ?? null));
      fail(error, 'Não foi possível registrar sua resposta.');
      return false;
    }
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
