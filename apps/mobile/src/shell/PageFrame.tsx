import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { markBody, markDestination, markTransition, NAV_PERF, useDestinationMark } from '@/boot/nav-perf';
import { goBack } from '@/lib/nav';
import { ThemeSection } from '@/theme/surfaces';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { createStageQueue, PageBody, PageEntry, PageStages } from '@/ui/page-entry';
import { sectionOfRoute } from './sections';
import { ThemeBackdrop } from './ThemeBackdrop';

const ENTRY_FALLBACK_MS = 900;
const BODY_FALLBACK_MS = 150;
const TABS_ROUTE = '(tabs)';
const OVERLAY_ROUTES: ReadonlySet<string> = new Set(['c/[slug]/votacao-rapida']);

interface Transition {
  data?: { closing?: boolean };
}

interface Transitions {
  addListener: (type: 'transitionStart' | 'transitionEnd', callback: (event: Transition) => void) => () => void;
}

function useTransitionProbe(navigation: Transitions) {
  useEffect(() => {
    if (!NAV_PERF) return undefined;
    const start = navigation.addListener('transitionStart', () => markTransition('start'));
    const end = navigation.addListener('transitionEnd', () => markTransition('end'));
    return () => {
      start();
      end();
    };
  }, [navigation]);
}

function useEntered(navigation: Transitions, immediate: boolean): boolean {
  const [entered, setEntered] = useState(immediate);
  useEffect(() => {
    if (entered) return undefined;
    const enter = () => setEntered(true);
    const off = navigation.addListener('transitionEnd', (event) => {
      if (!event.data?.closing) enter();
    });
    const fallback = setTimeout(enter, ENTRY_FALLBACK_MS);
    return () => {
      off();
      clearTimeout(fallback);
    };
  }, [entered, navigation]);
  return entered;
}

type BodyMode = 'start' | 'end' | 'now';

const PROBE_MODES: readonly BodyMode[] = ['start', 'end', 'now'];
let probeTurn = 0;

function pickBodyMode(immediate: boolean): BodyMode {
  if (immediate || !NAV_PERF) return 'now';
  const mode = PROBE_MODES[probeTurn++ % PROBE_MODES.length] ?? 'start';
  markBody('mode', mode);
  return mode;
}

function useBody(navigation: Transitions, immediate: boolean): boolean {
  const [mode] = useState(() => pickBodyMode(immediate));
  const [ready, setReady] = useState(mode === 'now');
  useEffect(() => {
    if (ready) return undefined;
    const show = () => setReady(true);
    const off = navigation.addListener(mode === 'start' ? 'transitionStart' : 'transitionEnd', (event) => {
      if (!event.data?.closing) show();
    });
    const fallback = setTimeout(show, mode === 'start' ? BODY_FALLBACK_MS : ENTRY_FALLBACK_MS);
    return () => {
      off();
      clearTimeout(fallback);
    };
  }, [mode, ready, navigation]);
  useEffect(() => {
    if (ready && NAV_PERF) markBody('mounted');
  }, [ready]);
  return ready;
}

function Page({ name, navigation, children }: { name: string; navigation: Transitions; children: ReactNode }) {
  const focused = useIsFocused();
  const root = name === TABS_ROUTE;
  const entered = useEntered(navigation, root);
  const body = useBody(navigation, root);
  const [stages] = useState(createStageQueue);
  useEffect(() => {
    if (entered) stages.open();
  }, [entered, stages]);
  useTransitionProbe(navigation);
  useDestinationMark(!root);
  return (
    <ThemeSection value={sectionOfRoute(name)}>
      <PageEntry value={entered}>
        <PageBody value={body}>
          <PageStages value={stages}>
            <View className="flex-1" onLayout={NAV_PERF && !root ? () => markDestination('layout') : undefined}>
              {OVERLAY_ROUTES.has(name) ? null : <ThemeBackdrop live={focused} />}
              <ErrorBoundary>{children}</ErrorBoundary>
            </View>
          </PageStages>
        </PageBody>
      </PageEntry>
    </ThemeSection>
  );
}

export function stackPage({ route, navigation, children }: { route: { name: string }; navigation: Transitions; children: ReactNode }) {
  return (
    <Page name={route.name} navigation={navigation}>
      {children}
    </Page>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: null }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback === null) return null;
    return (
      <View accessibilityRole="alert" className="flex-1 justify-center bg-bg">
        <EmptyState
          icon="triangle-alert"
          title="Algo deu errado nesta página"
          message={__DEV__ ? error.message : undefined}
          action={
            <View className="flex-row gap-2">
              <Button variant="tinted" title="Tentar de novo" onPress={() => this.setState({ error: null })} />
              <Button variant="plain" title="Voltar" onPress={() => goBack()} />
            </View>
          }
        />
      </View>
    );
  }
}
