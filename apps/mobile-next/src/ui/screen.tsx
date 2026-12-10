import { createContext, use, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { RefreshControl, View } from 'react-native';
import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import PagerView from 'react-native-pager-view';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { useAnimatedRef, type AnimatedRef } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/lib/nav';
import { useBottomRoom } from '@/shell/insets';
import { MainActions } from '@/shell/MainActions';
import { REM, useColor } from '@/theme';
import { nativeShadow, useThemeTokens } from '@/theme/surfaces';
import { MAX_FONT_SCALE, Text } from './base';
import { IconButton } from './button';
import { Chip, ChipRow, Segmented } from './controls';

export const TOP_BAR = 52;
const MAIN_BAR = 3.5 * REM;

export const ScreenScroll = createContext<AnimatedRef<Animated.ScrollView> | null>(null);
export const useScreenScroll = () => use(ScreenScroll);

export interface HeaderProps {
  title?: string;
  heading?: ReactNode;
  subtitle?: string;
  trailing?: ReactNode;
  back?: boolean | string;
}

function useTopBarStyle() {
  const token = useThemeTokens();
  const fill = token('topbar-fill');
  const shadow = nativeShadow(token('topbar-shadow'));
  return [fill ? { backgroundColor: fill } : null, shadow.inner || shadow.outer ? { boxShadow: [shadow.inner, shadow.outer].filter(Boolean).join(', ') } : null];
}

export function TopBar({ title, heading, subtitle, trailing, back }: HeaderProps) {
  const { top } = useSafeAreaInsets();
  const themed = useTopBarStyle();
  if (!back && (title || heading))
    return (
      <View className="flex-row items-center gap-1 bg-bg pl-4 pr-3" style={[{ paddingTop: top, height: top + MAIN_BAR }, ...themed]}>
        <View className="min-w-0 flex-1">
          {heading ?? (
            <Text accessibilityRole="header" display numberOfLines={1} maxFontSizeMultiplier={1.15} className="text-title3">
              {title}
            </Text>
          )}
        </View>
        {trailing}
        <MainActions />
      </View>
    );
  if (!back) return <View style={{ height: top }} />;
  const fallback = typeof back === 'string' ? back : undefined;
  return (
    <View className="flex-row items-center gap-1 border-b-hairline border-separator bg-bg px-1" style={[{ paddingTop: top, height: top + TOP_BAR }, ...themed]}>
      <IconButton icon="chevron-left" label="Voltar" variant="plain" onPress={() => goBack(fallback)} />
      <View className="min-w-0 flex-1">
        {title ? (
          <Text accessibilityRole="header" display numberOfLines={1} maxFontSizeMultiplier={1.15} className="text-headline">
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} className="text-caption text-label-2">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View className="shrink-0 flex-row items-center gap-2 pr-3">{trailing}</View> : null}
    </View>
  );
}

export interface ScreenProps extends HeaderProps {
  children: ReactNode;
  scroll?: boolean;
  keyboard?: boolean;
  onRefresh?: () => Promise<unknown>;
  bleed?: boolean;
  hero?: ReactNode;
}

function useRefresh(onRefresh?: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const tint = useColor('accent');
  if (!onRefresh) return undefined;
  return (
    <RefreshControl
      refreshing={refreshing}
      tintColor={tint}
      colors={[tint]}
      onRefresh={() => {
        setRefreshing(true);
        void onRefresh().finally(() => setRefreshing(false));
      }}
    />
  );
}

export function Screen({ children, scroll = true, keyboard, onRefresh, bleed, hero, ...header }: ScreenProps) {
  const room = useBottomRoom();
  const refresh = useRefresh(onRefresh);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const content = { paddingHorizontal: bleed ? 0 : 16, paddingTop: hero ? 0 : 12, paddingBottom: room, gap: 24 };
  const body = !scroll ? (
    <View className="flex-1" style={content}>
      {children}
    </View>
  ) : keyboard ? (
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={content} refreshControl={refresh}>
      {children}
    </KeyboardAwareScrollView>
  ) : (
    <Animated.ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={content} refreshControl={refresh}>
      {hero}
      <ScreenScroll value={scroller}>{children}</ScreenScroll>
    </Animated.ScrollView>
  );
  return (
    <View className="flex-1">
      {hero ? null : <TopBar {...header} />}
      {body}
    </View>
  );
}

export function ScreenList<T>({ contentContainerStyle, ref, header, ...props }: FlashListProps<T> & { ref?: Ref<FlashListRef<T>>; header?: HeaderProps }) {
  const room = useBottomRoom();
  return (
    <View className="flex-1">
      <TopBar {...header} />
      <FlashList ref={ref} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, ...(contentContainerStyle as object) }} {...props} />
    </View>
  );
}

export interface ScreenTab<T extends string> {
  value: T;
  label: string;
  content: ReactNode;
  onRefresh?: () => Promise<unknown>;
}

export interface TabScreenProps<T extends string> extends HeaderProps {
  tabs: readonly ScreenTab<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  switcher?: 'chips' | 'segmented';
  accessory?: ReactNode;
  gap?: number;
}

function TabPage({ active, gap, onRefresh, children }: { active: boolean; gap: number; onRefresh?: () => Promise<unknown>; children: ReactNode }) {
  const room = useBottomRoom();
  const refresh = useRefresh(onRefresh);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  return (
    <Animated.ScrollView ref={scroller} keyboardShouldPersistTaps="handled" refreshControl={refresh} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, gap }}>
      <ScreenScroll value={active ? scroller : null}>{children}</ScreenScroll>
    </Animated.ScrollView>
  );
}

export function TabScreen<T extends string>({ tabs, value, onChange, label, switcher = 'chips', accessory, gap = 24, ...header }: TabScreenProps<T>) {
  const pager = useRef<PagerView>(null);
  const index = Math.max(0, tabs.findIndex((t) => t.value === value));
  const shown = useRef(index);
  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    pager.current?.setPage(index);
  }, [index]);
  const pick = (next: T) => {
    const i = tabs.findIndex((t) => t.value === next);
    if (i < 0) return;
    shown.current = i;
    pager.current?.setPage(i);
    if (next !== value) onChange(next);
  };
  return (
    <View className="flex-1">
      <TopBar {...header} />
      <View className="gap-3 px-4 pt-2">
        {switcher === 'segmented' ? (
          <Segmented block label={label} value={value} options={tabs} onChange={pick} />
        ) : (
          <ChipRow label={label}>
            {tabs.map((t) => (
              <Chip key={t.value} role="tab" label={t.label} selected={t.value === value} onPress={() => pick(t.value)} />
            ))}
          </ChipRow>
        )}
        {accessory}
      </View>
      <PagerView
        ref={pager}
        style={{ flex: 1 }}
        initialPage={index}
        onPageSelected={(e) => {
          const next = tabs[e.nativeEvent.position];
          shown.current = e.nativeEvent.position;
          if (next && next.value !== value) onChange(next.value);
        }}
      >
        {tabs.map((t, i) =>
          Math.abs(i - index) > 1 ? (
            <View key={t.value} collapsable={false} />
          ) : (
            <View key={t.value} collapsable={false}>
              <TabPage active={i === index} gap={gap} onRefresh={t.onRefresh}>
                {t.content}
              </TabPage>
            </View>
          ),
        )}
      </PagerView>
    </View>
  );
}
