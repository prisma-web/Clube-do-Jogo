import { View } from 'react-native';
import { router } from 'expo-router';
import { MEETING_TABS, meetingConversationLabels, type MeetingTab } from '@clube-do-jogo/domain';
import { Chip, ChipRow } from '@/ui/controls';

export function MeetingTabs({ value }: { value: MeetingTab }) {
  return (
    <View className="pt-1">
      <ChipRow label={meetingConversationLabels.sections}>
        {MEETING_TABS.map((tab) => (
          <Chip key={tab.value} role="tab" label={tab.label} selected={tab.value === value} onPress={() => router.setParams({ aba: tab.value === 'detalhes' ? undefined : tab.value })} />
        ))}
      </ChipRow>
    </View>
  );
}
