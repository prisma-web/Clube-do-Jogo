import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { themes } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Screen } from '@/components/Screen';
import { requestProductUpdateReopen, useProductUpdateDigest } from '@/features/product-updates';
import { PlatformPicker } from '@/features/profile/PlatformPicker';
import { SettingsGroup, SettingsRow } from '@/features/settings';
import { useMobilePreferences } from '@/hooks/use-mobile-preferences';
import { useApp } from '@/state/app-provider';
import { pressedStyle, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

export default function SettingsScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { aba } = useLocalSearchParams<{ aba?: string }>();
  const { profile, signOut } = useApp();
  const { themeId } = useMobilePreferences();
  const productUpdate = useProductUpdateDigest();
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const name = profile?.name ?? 'Membro';

  if (aba) return <Redirect href={{ pathname: '/(app)/configuracoes/[secao]', params: { secao: aba } }} />;

  const open = (secao: string) => router.push({ pathname: '/(app)/configuracoes/[secao]', params: { secao } });
  const confirmSignOut = () => Alert.alert('Sair da conta?', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Sair',
      style: 'destructive',
      onPress: () => void signOut().catch(error => {
        Alert.alert('Não foi possível sair', error instanceof Error ? error.message : 'Tente novamente.');
      }),
    },
  ]);

  return (
    <Screen edges={[]} contentContainerStyle={styles.content}>
      <Pressable
        onPress={() => router.push('/(app)/perfil')}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ver meu perfil`}
        style={pressedStyle(styles.profile)}
      >
        <Avatar uri={profile?.avatar_url} crop={profile?.avatar_crop} name={name} size={60} />
        <View style={styles.profileText}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.profileLink}>Ver meu perfil</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.zinc500} />
      </Pressable>

      <SettingsGroup>
        <SettingsRow icon="color-palette-outline" label="Aparência" detail={themes.find(theme => theme.id === themeId)?.name} onPress={() => open('aparencia')} />
        <SettingsRow icon="notifications-outline" label="Notificações" onPress={() => open('notificacoes')} />
        <SettingsRow icon="game-controller-outline" label="Meus consoles" onPress={() => setPlatformsOpen(true)} />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow icon="lock-closed-outline" label="Privacidade" onPress={() => open('privacidade')} />
        <SettingsRow icon="person-circle-outline" label="Conta" onPress={() => open('conta')} />
        <SettingsRow icon="people-outline" label="Clubes" onPress={() => open('clube')} />
      </SettingsGroup>

      {productUpdate ? (
        <SettingsGroup>
          <SettingsRow icon="megaphone-outline" label="Novidades" onPress={requestProductUpdateReopen} testID="settings-product-update-reopen" />
        </SettingsGroup>
      ) : null}

      <SettingsGroup>
        <SettingsRow icon="log-out-outline" label="Sair" danger onPress={confirmSignOut} />
      </SettingsGroup>

      <PlatformPicker visible={platformsOpen} onClose={() => setPlatformsOpen(false)} />
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  content: { gap: spacing.lg },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter },
  profileText: { flex: 1, gap: 2 },
  name: { ...typography.h2, color: colors.foreground },
  profileLink: { fontSize: 14, color: colors.zinc400 },
}));
