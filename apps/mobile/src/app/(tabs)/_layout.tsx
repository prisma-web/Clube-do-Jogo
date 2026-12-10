import { InTabs } from '@/shell/insets';
import { TabPages } from '@/shell/TabPages';

export const unstable_settings = { anchor: 'inicio' };

export default function TabsLayout() {
  return (
    <InTabs value={true}>
      <TabPages />
    </InTabs>
  );
}
