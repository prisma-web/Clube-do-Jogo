import { View } from 'react-native';
import { useNotificationBadges } from '@clube-do-jogo/client';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press } from '@/ui/base';
import { QuestMarker } from '@/ui/quest-marker';
import { Avatar } from '@/ui/media';

export function NotificationsButton() {
  const { total, known } = useNotificationBadges();
  return (
    <Press feedback="scale" label={total ? `Notificações, ${total} não lidas` : 'Notificações'} onPress={() => go('/atividade')} className="size-11 items-center justify-center rounded-button">
      <Icon name="bell" size={22} color="label-2" />
      <View className="absolute right-0.5 top-0.5">
        <QuestMarker count={known ? total : null} />
      </View>
    </Press>
  );
}

export function AccountButton() {
  const { profile } = useApp();
  return (
    <Press feedback="scale" label="Ajustes da conta" onPress={() => go('/conta')} className="size-11 items-center justify-center rounded-full">
      <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} size={36} />
    </Press>
  );
}

export function MainActions() {
  return (
    <>
      <NotificationsButton />
      <AccountButton />
    </>
  );
}
