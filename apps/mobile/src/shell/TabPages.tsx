import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Dimensions } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import TopTabs from 'expo-router/js-top-tabs';
import { NavPerfScope } from '@/boot/nav-perf';
import { ThemeSection } from '@/theme/surfaces';
import { useAnyLayerOpen } from '@/ui/presence';
import { ErrorBoundary } from './PageFrame';
import { sectionOfPath } from './sections';
import { nextTabToWarm, slidesBetween, TAB_BACK_BEHAVIOR, TAB_HREFS, tabOfPath, TAB_ROUTES } from './tab-pager';

const WARM_AFTER = 700;

let mounted: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function setMounted(next: ReadonlySet<string>) {
  mounted = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const readMounted = () => mounted;

function TabPage({ name, children }: { name: string; children: ReactNode }) {
  useEffect(() => {
    setMounted(new Set([...mounted, name]));
    return () => {
      const next = new Set(mounted);
      next.delete(name);
      setMounted(next);
    };
  }, [name]);
  return (
    <ThemeSection value={sectionOfPath(`/${name}`)}>
      <NavPerfScope id={name}>
        <ErrorBoundary>{children}</ErrorBoundary>
      </NavPerfScope>
    </ThemeSection>
  );
}

function tabPage({ route, children }: { route: { name: string }; children: ReactNode }) {
  return <TabPage name={route.name}>{children}</TabPage>;
}

function useWarmNeighbours(path: string) {
  const ready = useSyncExternalStore(subscribe, readMounted);
  const current = tabOfPath(path);
  useEffect(() => {
    if (!current || !ready.has(current)) return undefined;
    const next = nextTabToWarm(current, ready);
    if (!next) return undefined;
    let idle: number | null = null;
    const timer = setTimeout(() => {
      idle = requestIdleCallback(() => router.prefetch(TAB_HREFS[next] as Href), { timeout: 1500 });
    }, WARM_AFTER);
    return () => {
      clearTimeout(timer);
      if (idle !== null) cancelIdleCallback(idle);
    };
  }, [current, ready]);
}

function useSlide(path: string): boolean {
  const [last, setLast] = useState({ path, slide: true });
  if (last.path !== path) {
    const next = { path, slide: slidesBetween(last.path, path) };
    setLast(next);
    return next.slide;
  }
  return last.slide;
}

export function TabPages() {
  const path = usePathname();
  const slide = useSlide(path);
  const holding = useAnyLayerOpen();
  useWarmNeighbours(path);
  return (
    <TopTabs
      screenLayout={tabPage}
      backBehavior={TAB_BACK_BEHAVIOR}
      tabBar={() => null}
      initialLayout={{ width: Dimensions.get('window').width }}
      screenOptions={{ lazy: true, swipeEnabled: !holding, animationEnabled: slide, sceneStyle: { backgroundColor: 'transparent' } }}
    >
      {TAB_ROUTES.map((name) => (
        <TopTabs.Screen key={name} name={name} />
      ))}
    </TopTabs>
  );
}
