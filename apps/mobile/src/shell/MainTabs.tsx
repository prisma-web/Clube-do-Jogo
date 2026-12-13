import { useEffect, useState, type ReactNode } from 'react';
import { Freeze } from 'react-freeze';
import Tabs from 'expo-router/js-tabs';
import { useNavigationState } from 'expo-router/react-navigation';
import { NavPerfScope, useDestinationMark } from '@/boot/nav-perf';
import { ThemeSection } from '@/theme/surfaces';
import { isTabRoute, TAB_BACK_BEHAVIOR, TAB_ROUTES } from './main-tabs';
import { ErrorBoundary } from './PageFrame';
import { sectionOfPath } from './sections';
import { freezeStep, TAB_FREEZE_IDLE_MS, useTabPrepared } from './tab-activity';
import { CurrentTab } from './tab-retap';

function useIdleFreeze(awake: boolean): boolean {
  const [frozen, setFrozen] = useState(!awake);
  const step = freezeStep({ awake, frozen });
  if (step === 'thaw') setFrozen(false);
  useEffect(() => {
    if (step !== 'freeze-when-idle') return undefined;
    const idle = requestIdleCallback(() => setFrozen(true), { timeout: TAB_FREEZE_IDLE_MS });
    return () => cancelIdleCallback(idle);
  }, [step]);
  return frozen && !awake;
}

function TabPage({ name, children }: { name: string; children: ReactNode }) {
  const shown = useNavigationState((state) => state.routes[state.index]?.name === name);
  const prepared = useTabPrepared(name);
  const frozen = useIdleFreeze(shown || prepared);
  useDestinationMark(shown);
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

export function MainTabs() {
  return (
    <Tabs
      screenLayout={tabPage}
      backBehavior={TAB_BACK_BEHAVIOR}
      detachInactiveScreens={false}
      tabBar={() => null}
      screenOptions={{ headerShown: false, animation: 'none', sceneStyle: { backgroundColor: 'transparent' } }}
    >
      {TAB_ROUTES.map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
