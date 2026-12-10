import { Linking, View } from 'react-native';
import { useAccountPreferences } from '@clube-do-jogo/client';
import { accountLabels } from '@clube-do-jogo/domain';
import { usePushNotifications } from '@/state/notification-bridge';
import { Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Switch } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { PreferencesFailed } from './PreferencesFailed';

function DevicePush() {
  const push = usePushNotifications();
  if (push.status === 'unavailable') return <Text className="text-subhead text-label-2">Indisponível</Text>;
  if (push.status === 'denied')
    return <Button title="Bloqueadas" variant="plain" size="sm" label="Bloqueadas. Abrir os ajustes do aparelho" onPress={() => void Linking.openSettings()} />;
  if (push.status === 'enabled')
    return (
      <View className="flex-row items-center gap-1.5">
        <Icon name="bell-ring" size={16} color="accent-text" />
        <Text className="text-subhead text-label-2">Ativadas</Text>
      </View>
    );
  return (
    <Button
      title={push.status === 'error' ? 'Tentar de novo' : 'Ativar'}
      icon="bell"
      size="sm"
      variant="tinted"
      loading={push.status === 'enabling'}
      onPress={() => void (push.status === 'error' ? push.retry() : push.requestPermission())}
    />
  );
}

export function NotificationsScreen() {
  const { preferences, locked, loading, loadFailed, retry, update } = useAccountPreferences();
  return (
    <Screen title={accountLabels.notifications} back="/conta">
      {loadFailed ? <PreferencesFailed onRetry={retry} /> : null}
      <ListSection>
        <ListRow title="Neste aparelho" subtitle="Mesmo com o app fechado" trailing={<DevicePush />} />
        <ListRow
          title="Avisos dos meus clubes"
          trailing={
            <View style={{ opacity: loading ? 0 : 1 }}>
              <Switch label="Receber notificações dos meus clubes" value={preferences.push_enabled} disabled={locked} onChange={(push_enabled) => void update({ push_enabled })} />
            </View>
          }
        />
      </ListSection>
    </Screen>
  );
}
