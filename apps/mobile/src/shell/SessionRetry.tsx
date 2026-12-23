import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SESSION_RETRY } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';

export function SessionRetry() {
  const { recheckSession } = useApp();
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
        action={<Button title={SESSION_RETRY.action} loading={trying} onPress={() => void retry()} />}
      />
    </View>
  );
}
