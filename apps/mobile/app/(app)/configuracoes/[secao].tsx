import { Text, View } from 'react-native';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AdminPanel } from '@/features/admin';
import { ClubSwitcher } from '@/features/clubs';
import { NotificationSettings } from '@/features/notifications';
import { ReceivedRewards } from '@/features/rewards';
import { TwoFactorSettings } from '@/features/security';
import { AppearanceSettings, PrivacySettings } from '@/features/settings';
import { useApp } from '@/state/app-provider';
import { radii, spacing, themedStyles, typography } from '@/theme';

const SECTIONS = {
  aparencia: { title: 'Aparência', Content: Appearance },
  notificacoes: { title: 'Notificações', Content: NotificationSettings },
  privacidade: { title: 'Privacidade', Content: PrivacySettings },
  conta: { title: 'Conta', Content: Account },
  clube: { title: 'Clubes', Content: Clubs },
};

export default function SettingsSectionScreen() {
  const styles = useStyles();
  const { secao } = useLocalSearchParams<{ secao: string }>();
  if (!Object.hasOwn(SECTIONS, secao)) return <Redirect href="/(app)/configuracoes" />;
  const { title, Content } = SECTIONS[secao as keyof typeof SECTIONS];
  return (
    <Screen edges={[]} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title }} />
      <Content />
    </Screen>
  );
}

function Appearance() {
  return (
    <>
      <AppearanceSettings />
      <ReceivedRewards />
    </>
  );
}

function Clubs() {
  const { userId, clubId, isAdmin } = useApp();
  return (
    <>
      <ClubSwitcher />
      {isAdmin ? <AdminPanel key={`${userId ?? 'anonymous'}:${clubId ?? 'demo'}`} /> : null}
    </>
  );
}

function Account() {
  const styles = useStyles();
  const { profile, userId, isDemo } = useApp();
  return (
    <>
      <View style={styles.card}>
        {isDemo ? <InfoRow label="Modo" value="Demonstração" /> : null}
        {profile?.email ? <InfoRow label="E-mail" value={profile.email} /> : null}
        <InfoRow label="ID do membro" value={userId ?? '—'} />
      </View>
      <TwoFactorSettings />
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1} selectable>{value}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  content: { gap: spacing.lg },
  card: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSofter, padding: spacing.lg, gap: spacing.md },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  infoLabel: { ...typography.small, color: colors.zinc400 },
  infoValue: { ...typography.small, color: colors.foreground, flexShrink: 1, textAlign: 'right' },
}));
