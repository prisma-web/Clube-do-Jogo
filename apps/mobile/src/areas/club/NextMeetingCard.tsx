import { View } from 'react-native';
import { useMeetings } from '@clube-do-jogo/client';
import { nextMeeting, nextMeetingCardLabels, nextMeetingPrompt } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { ChangedPill, DateTile, MeetingFacts, MeetingStatusPill, RsvpButtons } from '../club-admin/pieces';
import { ClubCard } from './ClubCard';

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
              <RsvpButtons value={meeting.my_rsvp} onChange={(status) => void meetings.answer(meeting, status)} />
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
