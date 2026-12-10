import { View } from 'react-native';
import { useMeeting } from '@clube-do-jogo/client';
import type { ClubMembership } from '@clube-do-jogo/data';
import { MEETING_TABS, meetingConversationLabels } from '@clube-do-jogo/domain';
import { IconButton } from '@/ui/button';
import { TopBar } from '@/ui/screen';
import { Conversation } from './conversation/Conversation';
import { MeetingTabs } from './MeetingTabs';

export function MeetingConversationPage({ club, meetingId }: { club: ClubMembership; meetingId: string }) {
  const meeting = useMeeting(meetingId, !!meetingId).data?.meeting;
  return (
    <Conversation
      key={meetingId}
      kind="meeting"
      threadId={meetingId || null}
      emptyMessage={meetingConversationLabels.empty}
      placeholder={meetingConversationLabels.placeholder}
      header={(menu) => (
        <View className="bg-bg">
          <TopBar
            title={meeting?.label ?? MEETING_TABS[0].label}
            back={`/c/${club.slug}/encontros`}
            trailing={menu ? <IconButton icon="ellipsis" label="Opções da conversa" variant="plain" menu={menu} menuOnTap /> : <View className="size-11" />}
          />
          <View className="px-4 pb-2">
            <MeetingTabs value="conversa" />
          </View>
        </View>
      )}
    />
  );
}
