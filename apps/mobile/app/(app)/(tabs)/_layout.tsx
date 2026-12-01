import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { controlTextStyle, themeFontStyle, useNativeTheme } from '@/theme';
import { useUiSignal } from '@/features/themes/scene-context';

function TabIcon({ name, color, size }: { name: ComponentProps<typeof Ionicons>['name']; color: ColorValue; size: number }) {
  return <Ionicons name={name} size={size} color={typeof color === 'string' ? color : undefined} />;
}

export default function TabsLayout() {
  const { colors, shape } = useNativeTheme();
  const playSignal = useUiSignal();

  return (
    <Tabs
      screenListeners={{ tabPress: () => playSignal('navigate') }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.violet400,
        tabBarInactiveTintColor: colors.zinc500,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.hairline, borderTopWidth: 1 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700', ...themeFontStyle(shape), ...controlTextStyle(shape.tab, 10) },
      }}
    >
      <Tabs.Screen
        name="jogo-do-mes"
        options={{ title: 'Jogo do mês', tabBarIcon: props => <TabIcon name="game-controller" {...props} /> }}
      />
      <Tabs.Screen
        name="ranking"
        options={{ title: 'Ranking', tabBarIcon: props => <TabIcon name="trophy" {...props} /> }}
      />
      <Tabs.Screen
        name="jogos"
        options={{ title: 'Explorar', tabBarIcon: props => <TabIcon name="compass" {...props} /> }}
      />
      <Tabs.Screen
        name="seus-jogos"
        options={{ title: 'Meus jogos', tabBarIcon: props => <TabIcon name="library" {...props} /> }}
      />
      <Tabs.Screen
        name="perfil"
        options={{ title: 'Perfil', tabBarIcon: props => <TabIcon name="person" {...props} /> }}
      />
    </Tabs>
  );
}
