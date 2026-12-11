import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { markTransition, NAV_PERF } from '@/boot/nav-perf';
import { goBack } from '@/lib/nav';
import { ThemeSection } from '@/theme/surfaces';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { PageEntry } from '@/ui/page-entry';
import { sectionOfRoute } from './sections';
import { ThemeBackdrop } from './ThemeBackdrop';

const ENTRY_FALLBACK_MS = 900;
const TABS_ROUTE = '(tabs)';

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

function Page({ name, navigation, children }: { name: string; navigation: Transitions; children: ReactNode }) {
  const focused = useIsFocused();
  const entered = useEntered(navigation, name === TABS_ROUTE);
  useTransitionProbe(navigation);
  return (
    <ThemeSection value={sectionOfRoute(name)}>
      <PageEntry value={entered}>
        <View className="flex-1">
          <ThemeBackdrop live={focused} />
          <ErrorBoundary>{children}</ErrorBoundary>
        </View>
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
