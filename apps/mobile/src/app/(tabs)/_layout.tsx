import { Tabs } from 'expo-router/js-tabs';
import { InTabs } from '@/shell/insets';
import { pageFrame } from '@/shell/PageFrame';

export const unstable_settings = { anchor: 'inicio' };

export default function TabsLayout() {
  return (
    <InTabs value={true}>
      <Tabs screenLayout={pageFrame} backBehavior="initialRoute" tabBar={() => null} screenOptions={{ headerShown: false, animation: 'none', freezeOnBlur: true, sceneStyle: { backgroundColor: 'transparent' } }}>
        <Tabs.Screen name="inicio" />
        <Tabs.Screen name="clube" />
        <Tabs.Screen name="jogos" />
        <Tabs.Screen name="biblioteca" />
      </Tabs>
    </InTabs>
  );
}
