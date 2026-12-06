import { Tabs } from 'expo-router';
import { MainHeader } from '@/components/MainHeader';
import { MainTabBar } from '@/components/TabBar';
import { UnderTabBarContext } from '@/hooks/use-scroll-bottom-space';
import { useUiSignal } from '@/features/themes/scene-context';
import { MAIN_TABS } from '@/lib/main-tabs';
import { useNativeTheme } from '@/theme';

export const unstable_settings = { initialRouteName: 'inicio' };

export default function TabsLayout() {
  const { colors, scene } = useNativeTheme();
  const playSignal = useUiSignal();

  return (
    <UnderTabBarContext value>
      <Tabs
        tabBar={props => <MainTabBar {...props} />}
        screenListeners={{ tabPress: () => playSignal('navigate') }}
        screenOptions={{
          header: ({ options }) => <MainHeader title={options.title ?? ''} action={options.headerRight?.({ canGoBack: false })} />,
          sceneStyle: { backgroundColor: scene === 'none' ? colors.background : 'transparent' },
        }}
      >
        {MAIN_TABS.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />)}
      </Tabs>
    </UnderTabBarContext>
  );
}
