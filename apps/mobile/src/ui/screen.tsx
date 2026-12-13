import { createContext, memo, startTransition, use, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type Ref } from 'react';
import { RefreshControl, View, type NativeScrollEvent, type NativeSyntheticEvent, type RefreshControlProps, type ScrollViewProps } from 'react-native';
import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import type PagerView from 'react-native-pager-view';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import Animated, { Extrapolation, interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useScrollOffset, useSharedValue, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { goBack } from '@/lib/nav';
import { useBottomRoom } from '@/shell/insets';
import { MainActions } from '@/shell/MainActions';
import { useTabRetap } from '@/shell/tab-retap';
import { REM } from '@/theme';
import { nativeShadow, useThemeTokens } from '@/theme/surfaces';
import { Icon, MAX_FONT_SCALE, Press, Text, type IconName } from './base';
import { Segmented } from './controls';
import { BodyGate, usePageBody, usePageEntered } from './page-entry';
import { AnimatedPagerView, usePagerPosition } from './pager';
import { useAnyLayerOpen } from './presence';
import { PullMark, useRestingOffset } from './pull-mark';

export const TOP_BAR = 52;
const MAIN_BAR = 3.5 * REM;
const MEDIA_BAR_FADE = [9 * REM, 14 * REM];
const SCROLL_OFFSET = 'scroll-offset';
const DRAW_DISTANCE = 320;
const NEIGHBOUR_WAIT_MS = 600;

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

const SCALLOP = { width: 15, height: 8, radius: 7.5, lift: 2 };

function Scallop() {
  const token = useThemeTokens();
  const id = useId();
  const [width, setWidth] = useState(0);
  const shade = token('topbar-scallop');
  const fill = token('topbar-fill');
  if (!shade || !fill) return null;
  const { width: tile, height, radius, lift } = SCALLOP;
  const offset = (((width - tile) / 2) % tile + tile) % tile;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', bottom: -height, left: 0, right: 0, height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width ? (
        <Svg width={width} height={height}>
          <Defs>
            <Pattern id={id} patternUnits="userSpaceOnUse" x={offset} y={0} width={tile} height={height}>
              <Circle cx={tile / 2} cy={0} r={radius} fill={shade} />
              <Circle cx={tile / 2} cy={-lift} r={radius} fill={fill} />
            </Pattern>
          </Defs>
          <Rect width={width} height={height} fill={`url(#${id})`} />
        </Svg>
      ) : null}
    </View>
  );
}

export function TopBar({ title, heading, subtitle, trailing, back }: HeaderProps) {
  const { top } = useSafeAreaInsets();
  const themed = [...useTopBarStyle(), { zIndex: 1 }];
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
        <Scallop />
      </View>
    );
  if (!back) return <View style={{ height: top }} />;
  const fallback = typeof back === 'string' ? back : undefined;
  return (
    <View className="flex-row items-center gap-1 border-b-hairline border-separator bg-bg px-1" style={[{ paddingTop: top, height: top + TOP_BAR }, ...themed]}>
      <Press label="Voltar" feedback="scale" onPress={() => goBack(fallback)} className="size-11 items-center justify-center">
        <Icon name="chevron-left" size={22} color="accent-text" strokeWidth={2.5} />
      </Press>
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
      <Scallop />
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

export interface Refresh {
  control: ReactElement<RefreshControlProps>;
  refreshing: boolean;
}

export function useRefresh(onRefresh?: () => Promise<unknown>, offset?: number): Refresh | undefined {
  const [refreshing, setRefreshing] = useState(false);
  if (!onRefresh) return undefined;
  return {
    refreshing,
    control: (
      <RefreshControl
        refreshing={refreshing}
        tintColor="transparent"
        colors={['transparent']}
        progressBackgroundColor="transparent"
        progressViewOffset={offset}
        onRefresh={() => {
          setRefreshing(true);
          void onRefresh().finally(() => setRefreshing(false));
        }}
      />
    ),
  };
}

function Refreshable({ refresh, offset, top, children }: { refresh: Refresh | undefined; offset: SharedValue<number>; top?: number; children: ReactNode }) {
  if (!refresh) return <>{children}</>;
  return (
    <PullMark refreshing={refresh.refreshing} offset={offset} top={top}>
      {children}
    </PullMark>
  );
}

export function Screen({ children, scroll = true, keyboard, onRefresh, bleed, hero, ...header }: ScreenProps) {
  const room = useBottomRoom();
  const refresh = useRefresh(onRefresh);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const typing = useRef<KeyboardAwareScrollViewRef>(null);
  const scrolledTo = useScrollOffset(scroller);
  const typed = useRestingOffset();
  useTabRetap(() => (keyboard ? typing.current : scroller.current)?.scrollTo({ y: 0, animated: true }));
  const content = { paddingHorizontal: bleed ? 0 : 16, paddingTop: hero ? 0 : 12, paddingBottom: room, gap: 24 };
  const gated = <BodyGate>{children}</BodyGate>;
  const body = !scroll ? (
    <View className="flex-1" style={content}>
      {gated}
    </View>
  ) : keyboard ? (
    <Refreshable refresh={refresh} offset={typed.offset}>
      <KeyboardAwareScrollView ref={typing} bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={content} refreshControl={refresh?.control} onScrollEndDrag={typed.onScrollEndDrag} onMomentumScrollEnd={typed.onMomentumScrollEnd}>
        {gated}
      </KeyboardAwareScrollView>
    </Refreshable>
  ) : (
    <Refreshable refresh={refresh} offset={scrolledTo}>
      <Animated.ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={content} refreshControl={refresh?.control}>
        {hero}
        <ScreenScroll value={scroller}>{gated}</ScreenScroll>
      </Animated.ScrollView>
    </Refreshable>
  );
  return (
    <View className="flex-1">
      {hero ? null : <TopBar {...header} />}
      {body}
    </View>
  );
}

export interface MediaPage {
  scrolled: SharedValue<number>;
  scroller: AnimatedRef<Animated.ScrollView>;
}

const MediaPageContext = createContext<MediaPage | null>(null);

export function useMediaPage(): MediaPage {
  const page = use(MediaPageContext);
  if (!page) throw new Error('useMediaPage needs a MediaScreen overlay');
  return page;
}

export function MediaScreen({ leading, trailing, onRefresh, frame, overlay, children }: { leading: ReactNode; trailing?: ReactNode; onRefresh?: () => Promise<unknown>; frame?: ReactNode; overlay?: ReactNode; children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  const room = useBottomRoom();
  const refresh = useRefresh(onRefresh, top);
  const scrolled = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => scrolled.set(event.contentOffset.y));
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const barFill = useAnimatedStyle(() => ({ opacity: interpolate(scrolled.get(), MEDIA_BAR_FADE, [0, 1], Extrapolation.CLAMP) }));
  const barHeight = top + 2.25 * REM + 24;
  return (
    <View className="flex-1">
      <Refreshable refresh={refresh} offset={scrolled} top={top}>
        <Animated.ScrollView ref={scroller} onScroll={onScroll} contentContainerStyle={{ paddingBottom: room }} refreshControl={refresh?.control}>
          {frame}
          <BodyGate>{children}</BodyGate>
        </Animated.ScrollView>
      </Refreshable>
      <Animated.View pointerEvents="none" className="border-b-hairline border-separator bg-bg" style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: barHeight }, barFill]} />
      {overlay ? <MediaPageContext value={{ scrolled, scroller }}>{overlay}</MediaPageContext> : null}
      <View pointerEvents="box-none" className="absolute inset-x-0 flex-row items-start justify-between gap-2 p-3" style={{ top }}>
        {leading}
        {trailing}
      </View>
    </View>
  );
}

interface ListHost {
  refresh?: Refresh;
  gap: number;
  memory?: PageMemory;
  active: boolean;
}

const ListHostContext = createContext<ListHost | null>(null);
const ListScroller = createContext<AnimatedRef<Animated.ScrollView> | null>(null);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

function PageScroll({ ref, ...props }: ScrollViewProps & { ref?: Ref<Animated.ScrollView> }) {
  const scroller = use(ListScroller);
  const attach = useCallback(
    (node: Animated.ScrollView | null) => {
      scroller?.(node);
      assignRef(ref, node);
    },
    [ref, scroller],
  );
  return <Animated.ScrollView {...props} ref={attach} />;
}

export type PageListProps<T> = Omit<FlashListProps<T>, 'ListHeaderComponent' | 'ListFooterComponent' | 'refreshControl' | 'renderScrollComponent' | 'contentContainerStyle'> & {
  header?: ReactNode;
  footer?: ReactNode;
  gap?: number;
  ref?: Ref<FlashListRef<T>>;
};

export function PageList<T>({ header, footer, gap, ref, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd, onContentSizeChange, ...props }: PageListProps<T>) {
  const host = use(ListHostContext);
  const room = useBottomRoom();
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrolledTo = useScrollOffset(scroller);
  const list = useRef<FlashListRef<T> | null>(null);
  const memory = host?.memory;
  const resume = useRef((memory?.get(SCROLL_OFFSET) as number | undefined) ?? 0);
  const space = gap ?? host?.gap ?? 24;
  const attach = useCallback(
    (node: FlashListRef<T> | null) => {
      list.current = node;
      assignRef(ref, node);
    },
    [ref],
  );
  const keep = (event: NativeSyntheticEvent<NativeScrollEvent>) => void memory?.set(SCROLL_OFFSET, event.nativeEvent.contentOffset.y);
  useTabRetap(() => {
    if (host?.active === false) return;
    resume.current = 0;
    memory?.set(SCROLL_OFFSET, 0);
    list.current?.scrollToOffset({ offset: 0, animated: true });
  });
  return (
    <ListScroller value={scroller}>
      <ScreenScroll value={host?.active === false ? null : scroller}>
        <Refreshable refresh={host?.refresh} offset={scrolledTo}>
        <FlashList
          ref={attach}
          renderScrollComponent={PageScroll}
          keyboardShouldPersistTaps="handled"
          drawDistance={DRAW_DISTANCE}
          refreshControl={host?.refresh?.control}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room }}
          ListHeaderComponent={header ? <View style={{ gap: space, paddingBottom: space }}>{header}</View> : null}
          ListFooterComponent={footer ? <View style={{ gap: space, paddingTop: space }}>{footer}</View> : null}
          onScrollBeginDrag={(event) => {
            resume.current = 0;
            onScrollBeginDrag?.(event);
          }}
          onScrollEndDrag={(event) => {
            keep(event);
            onScrollEndDrag?.(event);
          }}
          onMomentumScrollEnd={(event) => {
            keep(event);
            onMomentumScrollEnd?.(event);
          }}
          onContentSizeChange={(width, height) => {
            const offset = resume.current;
            if (offset) {
              list.current?.scrollToOffset({ offset, animated: false });
              if (height > offset) resume.current = 0;
            }
            onContentSizeChange?.(width, height);
          }}
          {...props}
        />
        </Refreshable>
      </ScreenScroll>
    </ListScroller>
  );
}

export function ListScreen({ onRefresh, children, ...bar }: HeaderProps & { onRefresh?: () => Promise<unknown>; children: ReactNode }) {
  const refresh = useRefresh(onRefresh);
  return (
    <View className="flex-1">
      <TopBar {...bar} />
      <ListHostContext value={{ refresh, gap: 24, active: true }}>
        <BodyGate>{children}</BodyGate>
      </ListHostContext>
    </View>
  );
}

export function ScreenList<T>({ bar, onRefresh, ...props }: PageListProps<T> & { bar?: HeaderProps; onRefresh?: () => Promise<unknown> }) {
  return (
    <ListScreen {...bar} onRefresh={onRefresh}>
      <PageList {...props} />
    </ListScreen>
  );
}

export interface ScreenTab<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  compactIcon?: IconName;
  content: ReactNode;
  list?: boolean;
  onRefresh?: () => Promise<unknown>;
}

export interface TabScreenProps<T extends string> extends HeaderProps {
  tabs: readonly ScreenTab<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  accessory?: ReactNode;
  gap?: number;
  memory?: string;
  loading?: ReactNode;
}

type PageMemory = Map<string, unknown>;

const keptPages = new Map<string, PageMemory>();
const PageState = createContext<PageMemory | null>(null);

function pageMemory(pages: Map<string, PageMemory>, key: string): PageMemory {
  const kept = pages.get(key) ?? new Map<string, unknown>();
  pages.set(key, kept);
  return kept;
}

export function useTabState<T>(name: string, initial: T): [T, (next: T) => void] {
  const page = use(PageState);
  const [value, setValue] = useState<T>(() => (page?.has(name) ? (page.get(name) as T) : initial));
  const set = (next: T) => {
    page?.set(name, next);
    setValue(next);
  };
  return [value, set];
}

interface TabPageProps {
  active: boolean;
  gap: number;
  memory: PageMemory;
  onRefresh?: () => Promise<unknown>;
  children: ReactNode;
}

function ScrollTabPage({ active, gap, memory, onRefresh, children }: TabPageProps) {
  const room = useBottomRoom();
  const refresh = useRefresh(onRefresh);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const scrolledTo = useScrollOffset(scroller);
  const resume = useRef((memory.get(SCROLL_OFFSET) as number | undefined) ?? 0);
  const keep = (event: NativeSyntheticEvent<NativeScrollEvent>) => void memory.set(SCROLL_OFFSET, event.nativeEvent.contentOffset.y);
  useTabRetap(() => {
    if (!active) return;
    resume.current = 0;
    memory.set(SCROLL_OFFSET, 0);
    scroller.current?.scrollTo({ y: 0, animated: true });
  });
  return (
    <Refreshable refresh={refresh} offset={scrolledTo}>
    <Animated.ScrollView
      ref={scroller}
      keyboardShouldPersistTaps="handled"
      refreshControl={refresh?.control}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room, gap }}
      onScrollBeginDrag={() => {
        resume.current = 0;
      }}
      onScrollEndDrag={keep}
      onMomentumScrollEnd={keep}
      onContentSizeChange={(_, height) => {
        const offset = resume.current;
        if (!offset) return;
        scroller.current?.scrollTo({ y: offset, animated: false });
        if (height > offset) resume.current = 0;
      }}
    >
      <PageState value={memory}>
        <ScreenScroll value={active ? scroller : null}>{children}</ScreenScroll>
      </PageState>
    </Animated.ScrollView>
    </Refreshable>
  );
}

function ListTabPage({ active, gap, memory, onRefresh, children }: TabPageProps) {
  const refresh = useRefresh(onRefresh);
  const host = useMemo(() => ({ refresh, gap, memory, active }), [refresh, gap, memory, active]);
  return (
    <View className="flex-1">
      <PageState value={memory}>
        <ListHostContext value={host}>{children}</ListHostContext>
      </PageState>
    </View>
  );
}

const TabPage = memo(function TabPage({ list, ...props }: TabPageProps & { list: boolean }) {
  return list ? <ListTabPage {...props} /> : <ScrollTabPage {...props} />;
});

function useNeighboursReady(): boolean {
  const entered = usePageEntered();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || !entered) return undefined;
    const idle = requestIdleCallback(() => setReady(true), { timeout: NEIGHBOUR_WAIT_MS });
    return () => cancelIdleCallback(idle);
  }, [entered, ready]);
  return ready;
}

export function TabScreen<T extends string>({ tabs, value, onChange, label, accessory, gap = 24, memory, loading, ...header }: TabScreenProps<T>) {
  const [ownPages] = useState(() => new Map<string, PageMemory>());
  const pager = useRef<PagerView>(null);
  const holding = useAnyLayerOpen();
  const index = Math.max(0, tabs.findIndex((t) => t.value === value));
  const [visited, setVisited] = useState<ReadonlySet<T>>(() => new Set([value]));
  if (!visited.has(value)) setVisited(new Set([...visited, value]));
  const { position, onPageScroll } = usePagerPosition(index);
  const neighbours = useNeighboursReady();
  const body = usePageBody();
  const latest = useRef(tabs);
  useLayoutEffect(() => {
    latest.current = tabs;
  });
  const refreshable = tabs.map((t) => (t.onRefresh ? t.value : '')).join(' ');
  const refreshers = useMemo(
    () =>
      new Map(
        refreshable
          .split(' ')
          .filter(Boolean)
          .map((value) => [value, () => latest.current.find((t) => t.value === value)?.onRefresh?.() ?? Promise.resolve()] as const),
      ),
    [refreshable],
  );
  const target = useRef(index);
  useLayoutEffect(() => {
    if (target.current === index) return;
    target.current = index;
    pager.current?.setPage(index);
  }, [index]);
  const pick = (next: T) => {
    const at = tabs.findIndex((t) => t.value === next);
    if (at < 0 || at === target.current) return;
    target.current = at;
    pager.current?.setPage(at);
    startTransition(() => onChange(next));
  };
  return (
    <View className="flex-1">
      <TopBar {...header} />
      <View className="gap-3 px-4 pt-2">
        <Segmented block label={label} value={value} position={loading === undefined ? position : undefined} options={tabs.map(({ value: option, label: text, icon, compactIcon }) => ({ value: option, label: text, icon, compactIcon }))} onChange={pick} />
        {accessory}
      </View>
      {loading !== undefined ? (
        <View className="flex-1 px-4 pt-3">
          <BodyGate>{loading}</BodyGate>
        </View>
      ) : !body ? null : (
        <AnimatedPagerView
          ref={pager}
          style={{ flex: 1 }}
          initialPage={index}
          scrollEnabled={!holding}
          onPageScroll={onPageScroll}
          onPageSelected={(e) => {
            const at = e.nativeEvent.position;
            const next = tabs[at];
            target.current = at;
            if (next && next.value !== value) startTransition(() => onChange(next.value));
          }}
        >
          {tabs.map((t, i) =>
            i !== index && !visited.has(t.value) && !(neighbours && Math.abs(i - index) === 1) ? (
              <View key={t.value} collapsable={false} />
            ) : (
              <View key={t.value} collapsable={false}>
                <TabPage active={i === index} list={!!t.list} gap={gap} memory={memory ? pageMemory(keptPages, `${memory}:${t.value}`) : pageMemory(ownPages, t.value)} onRefresh={refreshers.get(t.value)}>
                  {t.content}
                </TabPage>
              </View>
            ),
          )}
        </AnimatedPagerView>
      )}
    </View>
  );
}
