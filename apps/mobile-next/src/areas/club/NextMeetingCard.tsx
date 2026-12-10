import { View } from 'react-native';
import { useClubMeetings } from '@clube-do-jogo/client';
import {
  isMeetingChanged,
  MEETING_CHANGED_LABEL,
  MEETING_STATUS_LABELS,
  nextMeeting,
  nextMeetingCardLabels,
  nextMeetingPrompt,
  RSVP_LABELS,
  type ClubMeetingSummary,
  type MeetingStatus,
} from '@clube-do-jogo/domain';
import { calendarTile, formatWeekdayTime } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { useColors } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { alpha } from '../voting/tone';
import { ClubCard } from './ClubCard';

type PillTone = 'sys-orange' | 'accent' | 'sys-green' | 'sys-red' | 'sys-gray';

const STATUS_TONE: Record<MeetingStatus, PillTone> = {
  proposed: 'sys-orange',
  planning: 'accent',
  scheduled: 'sys-green',
  cancelled: 'sys-red',
  done: 'sys-gray',
};

function Pill({ tone, label }: { tone: PillTone; label: string }) {
  const [color, ink] = useColors([tone, 'label'] as const);
  return (
    <View className="h-6 shrink-0 justify-center rounded-full px-2.5" style={{ backgroundColor: alpha(color, 0.18) }}>
      <Text numberOfLines={1} className="text-caption font-semibold" color={ink}>
        {label}
      </Text>
    </View>
  );
}

function DateTile({ date }: { date: string | null }) {
  const tile = date ? calendarTile(date) : null;
  return (
    <View className={`size-12 shrink-0 items-center justify-center rounded-control ${tile ? 'bg-fill-3' : 'border-separator'}`} style={tile ? undefined : { borderWidth: 1.5 }}>
      {tile ? (
        <>
          <Text className="text-caption2 font-semibold text-accent-text" style={{ lineHeight: 12 }}>
            {tile.month}
          </Text>
          <Text className="tabular text-title3 font-semibold" style={{ lineHeight: 24 }}>
            {tile.day}
          </Text>
        </>
      ) : (
        <Icon name="calendar-days" size={20} color="label-3" />
      )}
    </View>
  );
}

function Facts({ meeting }: { meeting: ClubMeetingSummary }) {
  const when = meeting.starts_at ? formatWeekdayTime(meeting.starts_at) : nextMeetingCardLabels.dateUnknown;
  const place = meeting.location_name || (meeting.mode === 'online' ? nextMeetingCardLabels.online : null);
  return (
    <View className="mt-1 flex-row flex-wrap gap-x-4 gap-y-0.5">
      <View className="flex-row items-center gap-1.5">
        <Icon name="clock-3" size={16} color="label-3" />
        <Text className="tabular text-subhead text-label-2">{when}</Text>
      </View>
      {place ? (
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Icon name={meeting.location_name ? 'map-pin' : 'video'} size={16} color="label-3" />
          <Text numberOfLines={1} className="shrink text-subhead text-label-2">
            {place}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function NextMeetingCard({ clubId, base }: { clubId: string | null; base: string }) {
  const { isAdmin } = useApp();
  const meetings = useClubMeetings(clubId);
  const meeting = meetings.data ? nextMeeting(meetings.data) : null;
  const page = meeting ? `${base}/encontros/${meeting.id}` : `${base}/encontros`;
  return (
    <ClubCard label={nextMeetingCardLabels.title} href={`${base}/encontros`} hrefLabel={nextMeetingCardLabels.all}>
      {meetings.data === undefined && meetings.isPending && !!clubId ? (
        <View className="gap-3 px-4 pb-4">
          {[0, 1].map((row) => (
            <View key={row} className="h-10 flex-row items-center gap-3">
              <Skeleton className="size-9 rounded-full" />
              <View className="flex-1 gap-2">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </View>
            </View>
          ))}
        </View>
      ) : meeting ? (
        <View>
          <Press feedback="row" label={meeting.label} onPress={() => go(page)} className="flex-row items-center gap-3 px-4 py-2">
            <DateTile date={meeting.starts_at} />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={2} className="text-body font-medium">
                {meeting.label}
              </Text>
              <Facts meeting={meeting} />
            </View>
            <View className="shrink-0 items-end gap-1">
              {meeting.status !== 'scheduled' ? <Pill tone={STATUS_TONE[meeting.status]} label={MEETING_STATUS_LABELS[meeting.status]} /> : null}
              {isMeetingChanged(meeting) ? <Pill tone="sys-orange" label={MEETING_CHANGED_LABEL} /> : null}
            </View>
          </Press>
          <View className="min-h-11 flex-row items-center justify-between gap-3 px-4 pb-4 pt-2">
            {meeting.status === 'scheduled' ? (
              <>
                <Text className="min-w-0 shrink text-subhead text-label-2">{meeting.my_rsvp ? `${nextMeetingCardLabels.yourAnswer}: ${RSVP_LABELS[meeting.my_rsvp]}` : nextMeetingCardLabels.noAnswer}</Text>
                <Button variant="tinted" size="sm" title={meeting.my_rsvp ? nextMeetingCardLabels.change : nextMeetingCardLabels.answer} onPress={() => go(page)} />
              </>
            ) : (
              <>
                <Text className="min-w-0 shrink text-subhead text-label-2">{nextMeetingPrompt(meeting).message}</Text>
                <Button variant="tinted" size="sm" title={nextMeetingPrompt(meeting).action} onPress={() => go(page)} />
              </>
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
