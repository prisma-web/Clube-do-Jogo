import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SESSION_NOTICE_DELAY_MS, SESSION_RETRY } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { Text } from '@/ui/base';
import { Button, type ButtonSize } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { BAR, BAR_GAP } from './insets';
import { useBarVisible } from './route';

const TOAST_ROOM = 60;

function RetryButton({ size }: { size?: ButtonSize }) {
  const { recheckSession } = useApp();
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    await recheckSession();
    setTrying(false);
  };
  return <Button title={SESSION_RETRY.action} size={size} loading={trying} onPress={() => void retry()} />;
}

export function SessionNotice() {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  const tabs = useBarVisible();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SESSION_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.notice, { bottom: TOAST_ROOM + (keyboard ? keyboard + 8 : bottom + (tabs ? BAR + BAR_GAP : 0) + 12) }]}
      className="min-h-12 flex-row items-center gap-3 rounded-[24px] border-hairline border-glass-edge bg-raised py-1.5 pl-5 pr-2 shadow-lg"
    >
      <Text className="min-w-0 shrink text-subhead">{SESSION_RETRY.waiting}</Text>
      <RetryButton size="sm" />
    </View>
  );
}

export function SessionRetry() {
  const path = usePathname();
  return (
    <View accessibilityViewIsModal className="justify-center bg-bg" style={StyleSheet.absoluteFill}>
      <EmptyState
        icon="cloud-off"
        title={SESSION_RETRY.title}
        message={SESSION_RETRY.message}
        action={
          <View className="items-center gap-2">
            <RetryButton />
            <Button title={SESSION_RETRY.signIn} variant="plain" onPress={() => router.replace(`/entrar?next=${encodeURIComponent(path)}` as Href)} />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({ notice: { position: 'absolute', alignSelf: 'center', maxWidth: '92%' } });
