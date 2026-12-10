import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View } from 'react-native';
import { goBack } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';

export function pageFrame({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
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
