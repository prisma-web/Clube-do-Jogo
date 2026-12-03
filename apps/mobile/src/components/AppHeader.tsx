import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { useApp } from '@/state/app-provider';
import { useNotifications } from '@/state/diary-queries';
import { pressedStyle, spacing, themedStyles, titleTextStyle, typography, useNativeTheme } from '@/theme';

export function MainHeader({ title, action }: { title: string; action?: ReactNode }) {
  const { colors, scene } = useNativeTheme();
  const styles = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile } = useApp();
  const notifications = useNotifications();
  const unread = notifications.data?.filter(item => !item.read_at).length ?? 0;
  return (
    <View style={[styles.bar, { paddingTop: insets.top }, scene === 'none' && { backgroundColor: colors.background }]}>
      <Text style={styles.barTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
      {action}
      <Pressable
        onPress={() => router.push('/(app)/atividade')}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações'}
        style={pressedStyle(styles.action)}
      >
        <Ionicons name="notifications-outline" size={24} color={colors.foreground} />
        {unread ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => router.push('/(app)/configuracoes')}
        accessibilityRole="button"
        accessibilityLabel="Ajustes e perfil"
        style={pressedStyle(styles.action)}
      >
        <Avatar uri={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} size={32} />
      </Pressable>
    </View>
  );
}

export function AppHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const useStyles = themedStyles((colors, { title }) => ({
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, paddingRight: spacing.sm },
  barTitle: { ...typography.h2, ...titleTextStyle(title), flex: 1, color: colors.foreground },
  action: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 6, right: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.red500 },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.white },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.lg },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.h1, ...titleTextStyle(title), color: colors.foreground },
  subtitle: { ...typography.small, color: colors.zinc500, marginTop: 4 },
}));
