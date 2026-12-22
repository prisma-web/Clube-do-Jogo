import { useState } from 'react';
import { View } from 'react-native';
import { useSelectableThemes } from '@clube-do-jogo/client';
import { accountLabels, productUpdateTitle, SUPPORT_PATH } from '@clube-do-jogo/domain';
import { PRODUCT_UPDATES_PATH } from '@/areas/home/ProductUpdatesPage';
import { useProductUpdateDigest } from '@/areas/home/product-updates';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { useThemePref } from '@/theme';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Card, ListRow, ListSection } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { Screen } from '@/ui/screen';
import { PlatformsSheet } from './consoles';

const unlockAll = __DEV__ && process.env.EXPO_PUBLIC_UNLOCK_ALL_THEMES === 'true';

const lead = (name: IconName) => <Icon name={name} size={20} color="label-2" />;

export function AccountScreen() {
  const { profile, signOut } = useApp();
  const [theme] = useThemePref();
  const { digest } = useProductUpdateDigest();
  const themeName = useSelectableThemes(unlockAll).find((option) => option.id === theme)?.name;
  const [consolesOpen, setConsolesOpen] = useState(false);
  return (
    <Screen title={accountLabels.title} back="/inicio">
      <Card>
      <Press feedback="row" label={profile?.name || accountLabels.profileFallback} onPress={() => go('/perfil')} className="min-h-20 flex-row items-center gap-4 p-4">
        <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} size={64} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-title3 text-label">
            {profile?.name || accountLabels.profileFallback}
          </Text>
          <Text className="mt-0.5 text-subhead text-accent-text">{accountLabels.viewProfile}</Text>
        </View>
      </Press>
      </Card>

      <ListSection>
        <ListRow leading={lead('palette')} title={accountLabels.appearance} trailing={themeName} onPress={() => go('/conta/aparencia')} />
        <ListRow leading={lead('bell')} title={accountLabels.notifications} onPress={() => go('/conta/notificacoes')} />
        <ListRow leading={lead('sliders-horizontal')} title={accountLabels.preferences} onPress={() => go('/conta/preferencias')} />
        <ListRow leading={lead('gamepad-2')} title={accountLabels.consoles} onPress={() => setConsolesOpen(true)} />
        <ListRow leading={lead('lock')} title={accountLabels.privacy} onPress={() => go('/conta/privacidade')} />
        <ListRow leading={lead('shield-check')} title={accountLabels.security} onPress={() => go('/conta/seguranca')} />
      </ListSection>

      <ListSection>
        {digest ? <ListRow leading={lead('megaphone')} title={productUpdateTitle(digest.pages[0])} onPress={() => go(PRODUCT_UPDATES_PATH)} /> : null}
        <ListRow leading={lead('life-buoy')} title={accountLabels.support} onPress={() => go(SUPPORT_PATH)} />
        <ListRow leading={lead('heart-handshake')} title={accountLabels.community} onPress={() => go('/legal/comunidade')} />
        <ListRow leading={lead('scroll-text')} title={accountLabels.terms} onPress={() => go('/legal/termos')} />
        <ListRow leading={lead('file-text')} title={accountLabels.privacyPolicy} onPress={() => go('/legal/privacidade')} />
      </ListSection>

      <ListSection>
        <ListRow
          leading={lead('log-out')}
          title={accountLabels.signOut}
          chevron={false}
          onPress={() => void signOut().catch((error: unknown) => toast({ message: error instanceof Error ? error.message : 'Não foi possível sair da conta.', tone: 'error' }))}
        />
      </ListSection>

      <PlatformsSheet open={consolesOpen} onClose={() => setConsolesOpen(false)} />
    </Screen>
  );
}
