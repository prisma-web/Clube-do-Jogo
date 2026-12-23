import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { SESSION_RETRY } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';

export function SessionRetry() {
  const { recheckSession } = useApp();
  const path = usePathname();
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    await recheckSession();
    setTrying(false);
  };
  return (
    <View accessibilityViewIsModal className="justify-center bg-bg" style={StyleSheet.absoluteFill}>
      <EmptyState
        icon="cloud-off"
        title={SESSION_RETRY.title}
        message={SESSION_RETRY.message}
        action={
          <View className="items-center gap-2">
            <Button title={SESSION_RETRY.action} loading={trying} onPress={() => void retry()} />
            <Button title={SESSION_RETRY.signIn} variant="plain" onPress={() => router.replace(`/entrar?next=${encodeURIComponent(path)}` as Href)} />
          </View>
        }
      />
    </View>
  );
}
