import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { Freeze } from 'react-freeze';
import Tabs from 'expo-router/js-tabs';
import { useNavigationState } from 'expo-router/react-navigation';
import { NavPerfScope } from '@/boot/nav-perf';
import { ThemeSection } from '@/theme/surfaces';
import { isTabRoute, onTabRetap, TAB_BACK_BEHAVIOR, TAB_ROUTES, type TabRoute } from './main-tabs';
import { ErrorBoundary } from './PageFrame';
import { sectionOfPath } from './sections';

const CurrentTab = createContext<TabRoute | null>(null);

function useFrozen(focused: boolean): boolean {
  const [settled, setSettled] = useState(focused);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(focused), 0);
    return () => clearTimeout(timer);
  }, [focused]);
  return !focused && !settled;
}

function TabPage({ name, children }: { name: string; children: ReactNode }) {
  const shown = useNavigationState((state) => state.routes[state.index]?.name === name);
  const frozen = useFrozen(shown);
  return (
    <ThemeSection value={sectionOfPath(`/${name}`)}>
      <CurrentTab value={isTabRoute(name) ? name : null}>
        <NavPerfScope id={name}>
          <Freeze freeze={frozen}>
            <ErrorBoundary>{children}</ErrorBoundary>
          </Freeze>
        </NavPerfScope>
      </CurrentTab>
    </ThemeSection>
  );
}

function tabPage({ route, children }: { route: { name: string }; children: ReactNode }) {
  return <TabPage name={route.name}>{children}</TabPage>;
}

export function useTabRetap(handler: () => void) {
  const tab = use(CurrentTab);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => (tab ? onTabRetap(tab, () => latest.current()) : undefined), [tab]);
}

export function MainTabs() {
  return (
    <Tabs
      screenLayout={tabPage}
      backBehavior={TAB_BACK_BEHAVIOR}
      tabBar={() => null}
      screenOptions={{ headerShown: false, animation: 'none', sceneStyle: { backgroundColor: 'transparent' } }}
    >
      {TAB_ROUTES.map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
