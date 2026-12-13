import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clubHomeHref, createTabPress, type AppSection, type TabPress } from '@clube-do-jogo/domain';
import { useNotificationBadges } from '@clube-do-jogo/client';
import { useApp } from '@/boot/app-provider';
import { markPress } from '@/boot/nav-perf';
import { go, goTab, preloadTab, resolvePath } from '@/lib/nav';
import { useColor, useRadius } from '@/theme';
import { cssBorder, cssPixels, fontFamily, nativeShadow, useFill, useThemeTokens } from '@/theme/surfaces';
import { Icon, MAX_FONT_SCALE, Press, Text, type IconName } from '@/ui/base';
import { useFrame } from '@/ui/measure';
import { useHoldList } from '@/ui/hold-list';
import type { QuickMenu } from '@/ui/hold-press';
import { Paint } from '@/ui/paint';
import { BAR, BAR_GAP, BAR_MAX_WIDTH, useTyping } from './insets';
import { createTabReturns, retapTab, tabOfPath, type TabRoute } from './main-tabs';
import { isMainPath, useBarVisible } from './route';
import { sectionOfPath } from './sections';
import { tabMenus } from './tab-menus';
import { openRegistroPick } from './registro-pick';
import { prepareTab } from './tab-activity';

const TABS: { key: AppSection; label: string; icon: IconName }[] = [
  { key: 'inicio', label: 'Início', icon: 'house' },
  { key: 'clube', label: 'Clube', icon: 'users-round' },
  { key: 'buscar', label: 'Buscar', icon: 'search' },
  { key: 'biblioteca', label: 'Biblioteca', icon: 'library-big' },
];

export function TabBar() {
  const visible = useBarVisible();
  const typing = useTyping();
  const path = usePathname();
  const params = useGlobalSearchParams();
  const { clubs, club, userId, isDemo } = useApp();
  const [returns] = useState(createTabReturns);
  const owner = isDemo ? 'demo' : userId;
  useEffect(() => returns.clear(), [returns, owner]);
  useEffect(() => returns.visit(path, params), [returns, path, params]);
  const insets = useSafeAreaInsets();
  const radius = useRadius('button');
  const bg = useColor('bg').slice(0, 7);
  const token = useThemeTokens();
  const indicatorFill = useFill('tab-indicator');
  const border = cssBorder(token('tabbar-border'));
  const barRadius = cssPixels(token('tabbar-radius')) ?? radius;
  const indicatorRadius = cssPixels(token('tab-indicator-radius')) ?? Math.max(0, radius - 4);
  const barShadow = nativeShadow(token('tabbar-shadow')).outer;
  const barFill = token('tabbar-fill');
  const label = { ink: token('tab-active-ink'), font: fontFamily(token('tabbar-label-font')), size: cssPixels(token('tabbar-label-size')), weight: token('tabbar-label-weight') };
  const [width, setWidth] = useState(0);
  const [leaving, setLeaving] = useState<{ key: AppSection; from: string } | null>(null);
  if (leaving && leaving.from !== path) setLeaving(null);
  const [lit, setLit] = useState<AppSection | null>(null);
  const here = sectionOfPath(path);
  const main = isMainPath(path);
  const [base, setBase] = useState(here);
  if (main && base !== here) setBase(here);
  const settled = leaving && leaving.from === path ? leaving.key : main ? here : (base ?? here);
  const active = lit ?? settled;
  const index = Math.max(0, TABS.findIndex((t) => t.key === active));
  const seg = width ? (width - 8 - 2 * (border?.width ?? 0)) / 4 : 0;
  const x = useSharedValue(index * seg);
  useEffect(() => {
    x.set(index * seg);
  }, [index, seg, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const badges = useNotificationBadges();
  const menus = tabMenus({ clubs, current: club, unread: badges.total, onLog: openRegistroPick });
  const hrefs: Record<AppSection, string> = {
    inicio: '/inicio',
    clube: club ? clubHomeHref(club.slug) : clubs[0] ? clubHomeHref(clubs[0].slug) : '/clubes',
    buscar: '/jogos',
    biblioteca: '/biblioteca',
  };
  const leave = (key: AppSection, href: string) => {
    const tab = tabOfPath(resolvePath(href));
    setLeaving({ key, from: path });
    if (tab) goTab(href, returns.href(tab));
    else go(href);
  };
  const routeOf = (key: AppSection): TabRoute | null => tabOfPath(resolvePath(hrefs[key]));
  const prepareTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actions = {
    prepare(key: AppSection) {
      markPress(key);
      if (seg) x.set(TABS.findIndex((t) => t.key === key) * seg);
      setLit(key);
      const route = routeOf(key);
      if (!route || route === tabOfPath(path)) return;
      if (prepareTimer.current) clearTimeout(prepareTimer.current);
      prepareTimer.current = setTimeout(() => {
        prepareTimer.current = null;
        preloadTab(route);
        prepareTab(route);
      }, 0);
    },
    commit(key: AppSection) {
      const href = hrefs[key];
      const target = tabOfPath(resolvePath(href));
      setLit(null);
      if (target && target === tabOfPath(path)) retapTab(target);
      else if (path.split('?')[0] !== href.split('?')[0]) leave(key, href);
      prepareTab(null);
    },
    cancel() {
      if (prepareTimer.current) clearTimeout(prepareTimer.current);
      prepareTimer.current = null;
      setLit(null);
      if (seg) x.set(Math.max(0, TABS.findIndex((t) => t.key === settled)) * seg);
      prepareTab(null);
    },
  };
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });
  const machine = useRef<TabPress<AppSection> | null>(null);
  const press = (): TabPress<AppSection> =>
    (machine.current ??= createTabPress<AppSection>(
      { prepare: (key) => latest.current.prepare(key), commit: (key) => latest.current.commit(key), cancel: () => latest.current.cancel() },
      (run, ms) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    ));
  useEffect(() => () => machine.current?.abort(), []);
  const onPressIn = (key: AppSection) => press().pressIn(key);
  const onPressOut = (key: AppSection) => press().pressOut(key);
  const onPress = (key: AppSection) => press().press(key);
  if (!visible || typing) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom + BAR + BAR_GAP + 24, justifyContent: 'flex-end' }}>
      {token('tabbar-fade') === 'none' ? null : <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, experimental_backgroundImage: `linear-gradient(to top, ${bg} 30%, ${bg}99 65%, ${bg}00)` }} />}
      <View
        accessibilityRole="tablist"
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        className="mx-3 flex-row self-center border-hairline border-glass-edge bg-glass p-1"
        style={[
          { height: BAR, width: '100%', maxWidth: BAR_MAX_WIDTH, marginBottom: insets.bottom + BAR_GAP, borderRadius: barRadius },
          barShadow ? { boxShadow: barShadow } : { elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
          barFill ? { backgroundColor: barFill } : null,
          border ? { borderWidth: border.width, borderColor: border.color } : null,
        ]}
      >
        {active && seg && indicatorFill ? (
          <Animated.View pointerEvents="none" className="absolute bottom-1 left-1 top-1" style={[{ width: seg }, indicator]}>
            <Paint fill={indicatorFill} radius={indicatorRadius} />
          </Animated.View>
        ) : null}
        {TABS.map((tab) => (
          <Tab key={tab.key} tab={tab} on={tab.key === active} menu={menus[tab.key]} look={label} onPressIn={onPressIn} onPressOut={onPressOut} onPress={onPress} />
        ))}
      </View>
    </View>
  );
}

interface TabLook {
  ink?: string;
  font?: string;
  size?: number;
  weight?: string;
}

function Tab({ tab, on, menu, look, onPressIn, onPressOut, onPress }: { tab: (typeof TABS)[number]; on: boolean; menu: () => QuickMenu | null; look: TabLook; onPressIn: (key: AppSection) => void; onPressOut: (key: AppSection) => void; onPress: (key: AppSection) => void }) {
  const ink = on ? (look.ink ?? 'accent-text') : 'label-2';
  const color = useColor(ink.startsWith('#') ? 'label' : ink);
  const text = { color: ink.startsWith('#') ? ink : color, ...(look.font ? { fontFamily: look.font } : null), ...(look.size ? { fontSize: look.size } : null), ...(look.weight === '600' ? { fontWeight: '600' as const } : null) };
  const { ref: frameRef, onLayout: frameLayout, get: frameGet, measure: frameMeasure } = useFrame();
  const hold = useHoldList(menu, { measure: frameGet });
  return (
    <GestureDetector gesture={hold}>
      <View ref={frameRef} onLayout={frameLayout} collapsable={false} className="flex-1">
        <Press
          feedback="none"
          accessibilityRole="tab"
          accessibilityState={{ selected: on }}
          label={tab.label}
          onPressIn={() => {
            frameMeasure();
            onPressIn(tab.key);
          }}
          onPressOut={() => onPressOut(tab.key)}
          onPress={() => onPress(tab.key)}
          className="h-full items-center justify-center gap-px"
        >
          <Icon name={tab.icon} size={21} strokeWidth={on ? 2.3 : 1.9} color={ink} />
          <Text maxFontSizeMultiplier={Math.min(MAX_FONT_SCALE, 1.15)} className="text-[10px] font-medium leading-3" style={text}>
            {tab.label}
          </Text>
        </Press>
      </View>
    </GestureDetector>
  );
}
