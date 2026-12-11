import { InTabs } from '@/shell/insets';
import { MainTabs } from '@/shell/MainTabs';

export const unstable_settings = { anchor: 'inicio' };

export default function TabsLayout() {
  return (
    <InTabs value={true}>
      <MainTabs />
    </InTabs>
  );
}
