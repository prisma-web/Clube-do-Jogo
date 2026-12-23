import { MotionConfig } from '@/lib/motion';
import '../global.css';
import { StyleSheet } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { initialWindowMetrics, SafeAreaListener, SafeAreaProvider } from 'react-native-safe-area-context';
import { Uniwind } from 'uniwind';
import { AppData } from '@/boot/AppData';
import { AddToListSheet } from '@/components/add-to-list';
import { AddToVoteSheet } from '@/components/add-to-vote';
import { GameMenuScope } from '@/components/game-menu';
import { GatesHost } from '@/areas/gates/GatesHost';
import { RegistroSheet } from '@/components/RegistroSheet';
import { NavBridge } from '@/lib/nav';
import { AuthGate, BehindSessionRetry } from '@/shell/AuthGate';
import { BrandSplash } from '@/shell/BrandSplash';
import { installGlobalHandler } from '@/shell/crash';
import { NavFloor } from '@/shell/NavFloor';
import { ErrorBoundary as Boundary, stackPage } from '@/shell/PageFrame';
import { RootCrash } from '@/shell/RootCrash';
import { TabBar } from '@/shell/TabBar';
import { SectionScope } from '@/shell/ThemeBackdrop';
import { useColor, useDark, useThemeSync } from '@/theme';
import { OverlayHost } from '@/ui/overlays';

export const unstable_settings = { anchor: '(tabs)' };

installGlobalHandler();

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <RootCrash error={error} retry={retry} />;
}

export default function RootLayout() {
  useThemeSync();
  const dark = useDark();
  const base = dark ? DarkTheme : DefaultTheme;
  const background = useColor('bg');
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <SafeAreaListener onChange={({ insets }) => Uniwind.updateInsets(insets)}>
          <KeyboardProvider>
            <ThemeProvider value={{ ...base, colors: { ...base.colors, background } }}>
              <AppData>
                <GameMenuScope>
                  <StatusBar style={dark ? 'light' : 'dark'} />
                  <MotionConfig />
                  <NavBridge />
                  <BehindSessionRetry>
                    <Stack screenLayout={stackPage} screenOptions={{ headerShown: false, animation: 'ios_from_right', contentStyle: { backgroundColor: background } }}>
                      <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
                      <Stack.Screen name="c/[slug]/votacao-rapida" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
                    </Stack>
                    <Boundary fallback={null}>
                      <SectionScope>
                        <TabBar />
                      </SectionScope>
                    </Boundary>
                    <NavFloor />
                  </BehindSessionRetry>
                  <Boundary fallback={null}>
                    <RegistroSheet />
                  </Boundary>
                  <Boundary fallback={null}>
                    <AddToVoteSheet />
                    <AddToListSheet />
                  </Boundary>
                  <Boundary fallback={null}>
                    <GatesHost />
                  </Boundary>
                  <OverlayHost />
                  <AuthGate />
                  <BrandSplash />
                </GameMenuScope>
              </AppData>
            </ThemeProvider>
          </KeyboardProvider>
        </SafeAreaListener>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
