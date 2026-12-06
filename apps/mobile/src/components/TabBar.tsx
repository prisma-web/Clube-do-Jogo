import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiSignal } from '@/features/themes/scene-context';
import { useKeyboardVisible } from '@/hooks/use-keyboard-visible';
import { UnderTabBarContext } from '@/hooks/use-scroll-bottom-space';
import { MAIN_TABS, type MainTabName } from '@/lib/main-tabs';
import { controlTextStyle, radii, spacing, themedStyles, themeFontStyle, useNativeTheme } from '@/theme';
import { TAB_BAR_HEIGHT, TAB_BAR_MAX_WIDTH, TAB_BAR_PADDING, tabBarBottom } from './tab-bar-core';

type MainTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
type NestedState = { index?: number; routes: ReadonlyArray<{ name: string; state?: NestedState }> };

function TabBar({ active, onPress }: { active: string | undefined; onPress: (name: MainTabName) => void }) {
  const { colors, shape } = useNativeTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: tabBarBottom(insets.bottom) }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        <View style={styles.surface} />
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
              <Ionicons name={selected ? tab.icon : `${tab.icon}-outline`} size={21} color={color} />
              <Text numberOfLines={1} style={[styles.label, themeFontStyle(shape), controlTextStyle(shape.tab, 10), { color }]}>{tab.title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function MainTabBar({ state, emitter, navigateToTab }: MainTabBarProps) {
  return (
    <TabBar
      active={state.routes[state.index]?.name}
      onPress={name => {
        const index = state.routes.findIndex(route => route.name === name);
        const route = state.routes[index];
        if (!route) return;
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (index !== state.index && !event.defaultPrevented) navigateToTab(route.key);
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
      <UnderTabBarContext value>{children}</UnderTabBarContext>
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
  dock: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center' },
  bar: { flexDirection: 'row', width: '100%', maxWidth: TAB_BAR_MAX_WIDTH, height: TAB_BAR_HEIGHT, padding: TAB_BAR_PADDING },
  surface: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radii.xxxl, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.card },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { fontSize: 10, lineHeight: 12, fontWeight: '700' },
}));
