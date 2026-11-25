import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNotifications } from '@/state/diary-queries';
import { useThemeColors } from '@/theme';
import { useUiSignal } from '@/features/themes/scene-context';

type IconName = keyof typeof Ionicons.glyphMap;

function icon(active: IconName, inactive: IconName) {
  return function TabBarIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) {
    return <Ionicons name={focused ? active : inactive} size={size} color={color as string} />;
  };
}

/** Clube, Explorar, Diário, Atividade and Perfil, as on the web (docs/design-system.md › Shell e navegação). */
export default function TabsLayout() {
  const colors = useThemeColors();
  const notifications = useNotifications();
  const unread = notifications.data?.filter(item => !item.read_at).length ?? 0;
  const playSignal = useUiSignal();

  return (
    <Tabs
      screenListeners={{ tabPress: () => playSignal('navigate') }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.violet400,
        tabBarInactiveTintColor: colors.zinc500,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.hairline, borderTopWidth: 1 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="clube" options={{ title: 'Clube', tabBarIcon: icon('people', 'people-outline') }} />
      <Tabs.Screen name="jogos" options={{ title: 'Explorar', tabBarIcon: icon('compass', 'compass-outline') }} />
      <Tabs.Screen name="diario" options={{ title: 'Diário', tabBarIcon: icon('book', 'book-outline') }} />
      <Tabs.Screen
        name="atividade"
        options={{
          title: 'Atividade',
          tabBarIcon: icon('notifications', 'notifications-outline'),
          tabBarBadge: unread ? (unread > 99 ? '99+' : unread) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.red500, color: colors.white, fontSize: 10 },
        }}
      />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: icon('person', 'person-outline') }} />
    </Tabs>
  );
}
