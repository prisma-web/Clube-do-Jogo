import { View } from 'react-native';
import { useMeetings } from '@clube-do-jogo/client';
import { nextMeeting, nextMeetingCardLabels, nextMeetingPrompt, RSVP_LABELS, RSVP_ORDER, type RsvpStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { DateTile } from '@/ui/date-tile';
import { ChangedPill, MeetingFacts, MeetingStatusPill, RSVP_ICON, RSVP_TONE, RsvpButtons, useTone } from '../club-admin/pieces';
import { ClubCard } from './ClubCard';

function RsvpSummary({ value, onChange }: { value: RsvpStatus; onChange: (status: RsvpStatus) => void }) {
  const { ink, soft } = useTone(RSVP_TONE[value]);
  const items = RSVP_ORDER.map((status) => ({
    title: RSVP_LABELS[status],
    icon: RSVP_ICON[status],
    checked: status === value,
    onPress: () => {
      if (status === value) return;
      haptic.tick();
      onChange(status);
    },
  }));
  return (
    <Press
      label={`Sua resposta: ${RSVP_LABELS[value]}. Alterar`}
      menu={items}
      menuOnTap
      className="h-12 w-full min-w-0 flex-row items-center gap-2.5 rounded-button pl-2 pr-4"
      style={{ backgroundColor: soft(0.15) }}
    >
      <View className="size-8 shrink-0 items-center justify-center rounded-button" style={{ backgroundColor: soft(0.22) }}>
        <Icon name={RSVP_ICON[value]} size={18} color={ink} strokeWidth={2.6} />
      </View>
      <Text numberOfLines={1} className="min-w-0 flex-1 text-headline" style={{ color: ink }}>
        {RSVP_LABELS[value]}
      </Text>
      <Text className="text-subhead text-label-2">Alterar</Text>
      <Icon name="chevrons-up-down" size={16} color="label-2" />
    </Press>
  );
}

export function NextMeetingCard({ clubId, base }: { clubId: string | null; base: string }) {
  const { isAdmin } = useApp();
  const meetings = useMeetings(clubId);
  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  return (
    <ClubCard label={nextMeetingCardLabels.title} href={`${base}/encontros`} hrefLabel={nextMeetingCardLabels.all}>
      {meetings.data === undefined && meetings.isPending && !!clubId ? (
        <View>
          <View className="h-[64px] flex-row items-center gap-3 px-4">
            <Skeleton className="size-12" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-2/3" />
            </View>
          </View>
          <View className="px-4 pb-4 pt-2">
            <Skeleton className="h-11 w-full" />
          </View>
        </View>
      ) : meeting ? (
        <View>
          <Press feedback="row" label={meeting.label} onPress={() => go(`${base}/encontros/${meeting.id}`)} className="flex-row items-center gap-3 px-4 py-2">
            <DateTile date={meeting.starts_at} />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={2} className="text-body font-medium">
                {meeting.label}
              </Text>
              <MeetingFacts meeting={meeting} />
            </View>
            <View className="shrink-0 items-end gap-1">
              {meeting.status !== 'scheduled' ? <MeetingStatusPill status={meeting.status} /> : null}
              <ChangedPill meeting={meeting} />
            </View>
          </Press>
          <View className="px-4 pb-4 pt-2">
            {meeting.status === 'scheduled' ? (
              meeting.my_rsvp ? (
                <RsvpSummary value={meeting.my_rsvp} onChange={(status) => void meetings.answer(meeting, status)} />
              ) : (
                <RsvpButtons value={null} onChange={(status) => void meetings.answer(meeting, status)} />
              )
            ) : (
              <View className="min-h-11 flex-row items-center justify-between gap-3">
                <Text className="min-w-0 shrink text-subhead text-label-2">{nextMeetingPrompt(meeting).message}</Text>
                <Button variant="tinted" size="sm" title={nextMeetingPrompt(meeting).action} onPress={() => go(`${base}/encontros/${meeting.id}`)} />
              </View>
            )}
          </View>
        </View>
      ) : (
        <View className="px-4 pb-4">
          <Text className="text-headline">{meetings.error && !meetings.data ? nextMeetingCardLabels.loadFailed : nextMeetingCardLabels.none}</Text>
          <Text className="mt-1 text-subhead text-label-2">{isAdmin ? nextMeetingCardLabels.noneAdmin : nextMeetingCardLabels.noneMember}</Text>
          <View className="mt-3 self-start">
            <Button variant="tinted" size="sm" icon="calendar-days" title={isAdmin ? nextMeetingCardLabels.create : nextMeetingCardLabels.propose} onPress={() => go(`${base}/encontros`)} />
          </View>
        </View>
      )}
    </ClubCard>
  );
}
