import { View } from 'react-native';
import { router } from 'expo-router';
import { MEETING_TABS, meetingConversationLabels, type MeetingTab } from '@clube-do-jogo/domain';
import { Segmented } from '@/ui/controls';

export function MeetingTabs({ value }: { value: MeetingTab }) {
  return (
    <View className="pt-1">
      <Segmented block label={meetingConversationLabels.sections} value={value} options={MEETING_TABS} onChange={(tab) => router.setParams({ aba: tab === 'detalhes' ? undefined : tab })} />
    </View>
  );
}
