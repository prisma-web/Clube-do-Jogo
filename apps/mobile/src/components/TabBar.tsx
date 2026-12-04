import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiSignal } from '@/features/themes/scene-context';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import { MAIN_TABS, type MainTabName } from '@/lib/main-tabs';
import { controlTextStyle, themedStyles, themeFontStyle, useNativeTheme } from '@/theme';

type MainTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
type NestedState = { index?: number; routes: ReadonlyArray<{ name: string; state?: NestedState }> };

function TabBar({ active, onPress }: { active: string | undefined; onPress: (name: MainTabName) => void }) {
  const { colors, shape } = useNativeTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {MAIN_TABS.map(tab => {
        const selected = tab.name === active;
        const color = selected ? colors.violet400 : colors.zinc500;
        return (
          <Pressable
            key={tab.name}
            onPress={() => onPress(tab.name)}
            accessibilityRole="tab"
            accessibilityLabel={tab.title}
            accessibilityState={{ selected }}
            style={styles.item}
          >
            <Ionicons name={selected ? tab.icon : `${tab.icon}-outline`} size={24} color={color} />
            <Text numberOfLines={1} style={[styles.label, themeFontStyle(shape), controlTextStyle(shape.tab, 11), { color }]}>{tab.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MainTabBar({ state, navigation }: MainTabBarProps) {
  return (
    <TabBar
      active={state.routes[state.index]?.name}
      onPress={name => {
        const index = state.routes.findIndex(route => route.name === name);
        const route = state.routes[index];
        if (!route) return;
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (index !== state.index && !event.defaultPrevented) navigation.navigate(route.name);
      }}
    />
  );
}

export function WithTabBar({ children }: { children: ReactNode }) {
  const router = useRouter();
  const navigation = useNavigation();
  const playSignal = useUiSignal();
  const stack = navigation.getState() as NestedState | undefined;
  const tabs = stack?.routes.find(route => route.name === '(tabs)')?.state;
  return (
    <View style={layout.fill}>
      <View style={layout.fill}>{children}</View>
      <TabBar
        active={tabs?.routes[tabs.index ?? 0]?.name ?? MAIN_TABS[0].name}
        onPress={name => {
          playSignal('navigate');
          router.dismissTo(`/(app)/(tabs)/${name}`);
        }}
      />
    </View>
  );
}

const layout = StyleSheet.create({ fill: { flex: 1 } });

const useStyles = themedStyles(colors => ({
  bar: { flexDirection: 'row', backgroundColor: colors.card, borderTopColor: colors.hairline, borderTopWidth: 1 },
  item: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, fontWeight: '700' },
}));
