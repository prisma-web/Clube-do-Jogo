import { useEffect, useLayoutEffect, useState } from 'react';
import { AccessibilityInfo, Dimensions, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, makeMutable, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { timing } from '@/theme/motion';
import { useRadius } from '@/theme';
import { haptic, Icon, Press, Text } from './base';
import { pickItem, useHoldGesture, type Frame, type QuickItem, type QuickMenu } from './hold-press';
import { box } from './overlayStore';
import { useBackClose } from './back-close';

const ROW = 44;
const MAX_ROWS = 6;
const TITLE = 30;
const PAD = 6;
const WIDTH = 256;
const MARGIN = 8;
const GAP = 10;
const SLOP_Y = 36;
const EDGE = 30;
const AUTO_SCROLL_PX_PER_MS = 0.375;
const BACK = '__back';

interface Anchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface ListRequest {
  stack: QuickMenu[];
  mode: 'drag' | 'tap';
  anchor: Anchor;
}

interface ListState {
  req: ListRequest | null;
  seq: number;
  hl: number | null;
  open: boolean;
  picked: boolean;
}

function rowsOf(req: ListRequest): QuickItem[] {
  const menu = req.stack[req.stack.length - 1];
  if (req.stack.length < 2) return menu.items;
  return [{ key: BACK, label: 'Voltar', hint: req.stack[req.stack.length - 2].title, icon: 'chevron-left' }, ...menu.items];
}

function heightOf(rows: number) {
  return TITLE + Math.min(rows, MAX_ROWS) * ROW + 2 * PAD + (rows > MAX_ROWS ? ROW / 2 : 0);
}

function boxOf(anchor: Anchor, rows: number) {
  const { width: vw, height: vh } = Dimensions.get('window');
  const width = Math.min(WIDTH, vw - 2 * MARGIN);
  const height = Math.min(heightOf(rows), vh - 2 * MARGIN);
  const left = Math.max(MARGIN, Math.min(vw - MARGIN - width, (anchor.left + anchor.right) / 2 - width / 2));
  const fitsAbove = anchor.top - GAP - height >= MARGIN;
  const top = fitsAbove ? anchor.top - GAP - height : Math.max(MARGIN, Math.min(vh - MARGIN - height, anchor.bottom + GAP));
  return { left, top, width, height, origin: fitsAbove ? ('bottom' as const) : ('top' as const) };
}

const list = box<ListState>({ req: null, seq: 0, hl: null, open: false, picked: false });
const patch = (p: Partial<ListState>) => list.set({ ...list.get(), ...p });
let committing: ReturnType<typeof setTimeout> | null = null;
const rowsArea = { top: 0, bottom: 0, scroll: 0 };
const fingerUI = makeMutable<{ y: number; slid: boolean } | null>(null);
const area = makeMutable({ top: 0, bottom: 0, scroll: 0 });

function setFinger(next: { y: number; slid: boolean } | null) {
  fingerUI.set(next);
}

function close(picked: boolean) {
  if (!list.get().open) return;
  if (committing) clearTimeout(committing);
  committing = null;
  setFinger(null);
  patch({ open: false, picked });
}

function rowIn(y: number, n: number, top: number, bottom: number, scroll: number): number | null {
  'worklet';
  if (y < top - SLOP_Y || y > bottom + SLOP_Y) return null;
  const inside = Math.max(top, Math.min(bottom - 1, y));
  return Math.max(0, Math.min(n - 1, Math.floor((inside - top + scroll) / ROW)));
}

function rowAt(y: number): number | null {
  const { req } = list.get();
  if (!req) return null;
  return rowIn(y, rowsOf(req).length, rowsArea.top, rowsArea.bottom, rowsArea.scroll);
}

function scrolledTo(y: number, i: number | null) {
  rowsArea.scroll = y;
  holdList.highlight(i);
}

export const holdList = {
  isOpen: () => list.get().open,
  subscribe: list.subscribe,
  open(menu: QuickMenu, anchor: Anchor, mode: 'drag' | 'tap') {
    if (!menu.items.length) return;
    setFinger(null);
    patch({ req: { stack: [menu], mode, anchor }, seq: list.get().seq + 1, hl: null, open: true, picked: false });
    haptic.lift();
  },
  openFrom(menu: QuickMenu, from: Frame | { x: number; y: number }) {
    const f = 'width' in from ? from : { ...from, width: 0, height: 0 };
    holdList.open(menu, { left: f.x, right: f.x + f.width, top: f.y, bottom: f.y + f.height }, 'tap');
  },
  drag(_x: number, y: number, slid: boolean) {
    if (!list.get().open) return;
    setFinger({ y, slid });
    if (slid) holdList.highlight(rowAt(y));
  },
  highlight(i: number | null) {
    if (i === list.get().hl) return;
    patch({ hl: i });
    if (i !== null) haptic.tick();
  },
  commit(i: number | null = list.get().hl) {
    const { req, open } = list.get();
    if (!req || !open) return;
    const item = i === null ? undefined : rowsOf(req)[i];
    if (!item) return close(false);
    haptic.light();
    if (item.key === BACK) return holdList.back();
    const step = pickItem(req.stack[req.stack.length - 1], item.key, (menu) => holdList.open(menu, req.anchor, 'tap'));
    if (step) {
      setFinger(null);
      return patch({ req: { ...req, stack: [...req.stack, step], mode: 'tap' }, hl: null });
    }
    patch({ hl: i });
    close(true);
  },
  back() {
    const { req } = list.get();
    if (!req || req.stack.length < 2) return;
    patch({ req: { ...req, stack: req.stack.slice(0, -1), mode: 'tap' }, hl: null });
  },
  tapCommit(i: number) {
    if (!list.get().open || committing) return;
    patch({ hl: i });
    committing = setTimeout(() => {
      committing = null;
      holdList.commit(i);
    }, 16);
  },
  cancel: () => close(false),
  release(slid: boolean) {
    const { req, open } = list.get();
    if (!req || !open) return;
    setFinger(null);
    if (slid) return holdList.commit();
    if (req.mode !== 'tap') patch({ req: { ...req, mode: 'tap' }, hl: null });
  },
};

export function useHoldList(spec: () => QuickMenu | null, options: { anchor?: 'element' | 'pointer'; measure?: () => Frame | null; enabled?: boolean } = {}) {
  const anchor = options.anchor ?? 'element';
  return useHoldGesture(
    {
      open: ({ x, y, frame }) => {
        const menu = spec();
        if (!menu?.items.length) return false;
        const a = anchor === 'element' && frame ? { left: frame.x, right: frame.x + frame.width, top: frame.y, bottom: frame.y + frame.height } : { left: x, right: x, top: y, bottom: y };
        holdList.open(menu, a, 'drag');
        return true;
      },
      drag: holdList.drag,
      release: holdList.release,
      cancel: holdList.cancel,
    },
    options.measure,
    options.enabled,
  );
}

let reducedMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (reducedMotion = v));
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reducedMotion = v));

export function HoldListLayer() {
  const s = list.useValue();
  useBackClose(s.open, holdList.cancel);
  if (!s.req) return null;
  return <List key={s.seq} req={s.req} hl={s.hl} open={s.open} picked={s.picked} reduced={reducedMotion} />;
}

function List({ req, hl, open, picked, reduced }: { req: ListRequest; hl: number | null; open: boolean; picked: boolean; reduced: boolean }) {
  const rows = rowsOf(req);
  const menu = req.stack[req.stack.length - 1];
  const depth = req.stack.length;
  const [placed] = useState(() => boxOf(req.anchor, rows.length));
  const fresh = boxOf(req.anchor, rows.length);
  const frame = { ...placed, height: fresh.height, top: placed.origin === 'bottom' ? placed.top + placed.height - fresh.height : placed.top };
  const tap = req.mode === 'tap';
  const radius = useRadius('control') + 4;
  const scroller = useAnimatedRef<Animated.ScrollView>();
  useLayoutEffect(() => {
    rowsArea.top = frame.top + PAD + TITLE;
    rowsArea.bottom = frame.top + frame.height - PAD;
    area.set({ top: rowsArea.top, bottom: rowsArea.bottom, scroll: area.get().scroll });
  });

  const p = useSharedValue(0);
  const fade = useSharedValue(0);
  useEffect(() => {
    const seq = list.get().seq;
    const done = () => {
      if (!list.get().open && list.get().seq === seq) patch({ req: null });
    };
    if (open) {
      p.set(withTiming(1, timing.open));
      fade.set(withTiming(1, { duration: 100 }));
    } else {
      if (!picked && !reduced) p.set(withTiming(0.4, { duration: 130, easing: Easing.out(Easing.quad) }));
      fade.set(withTiming(0, { duration: picked ? 140 : 130, easing: Easing.out(Easing.quad) }, (f) => f && scheduleOnRN(done)));
    }
  }, [open, picked, reduced, p, fade]);

  const dy = frame.origin === 'bottom' ? frame.height / 2 : -frame.height / 2;
  const panel = useAnimatedStyle(() => {
    const v = p.get();
    const scale = reduced ? 1 : open ? interpolate(v, [0, 1], [0.9, 1]) : interpolate(v, [0.4, 1], [0.94, 1]);
    const lift = reduced || !open ? 0 : interpolate(v, [0, 1], [6, 0]);
    return { opacity: fade.get(), transform: [{ translateY: dy + lift }, { scale }, { translateY: -dy }] };
  });
  const scrim = useAnimatedStyle(() => ({ opacity: fade.get() }));

  const slide = useSharedValue(depth > 1 && !reduced ? 0 : 1);
  useEffect(() => {
    slide.set(withTiming(1, timing.open));
  }, [depth, slide]);
  const slideStyle = useAnimatedStyle(() => ({ opacity: slide.get(), transform: [{ translateX: interpolate(slide.get(), [0, 1], [18, 0]) }] }));

  useEffect(() => {
    rowsArea.scroll = 0;
    area.set({ ...area.get(), scroll: 0 });
  }, [depth]);

  useEffect(() => {
    if (hl === null) return;
    const top = hl * ROW;
    const view = rowsArea.bottom - rowsArea.top;
    const now = area.get().scroll;
    const y = top < now ? top : top + ROW > now + view ? top + ROW - view : null;
    if (y === null) return;
    rowsArea.scroll = y;
    scroller.current?.scrollTo({ y, animated: false });
  }, [hl, scroller]);

  const onScroll = useAnimatedScrollHandler((e) => {
    area.set({ ...area.get(), scroll: e.contentOffset.y });
  });

  const count = rows.length;
  const autoScroll = useFrameCallback((frame) => {
    const f = fingerUI.get();
    if (!f?.slid) return;
    const { top, bottom, scroll } = area.get();
    const speed = f.y < top + EDGE ? -1 : f.y > bottom - EDGE ? 1 : 0;
    if (!speed) return;
    const step = Math.min(frame.timeSincePreviousFrame ?? 0, 50) * AUTO_SCROLL_PX_PER_MS;
    const y = Math.max(0, Math.min(count * ROW - (bottom - top), scroll + speed * step));
    if (y === scroll) return;
    area.set({ top, bottom, scroll: y });
    scrollTo(scroller, 0, y, false);
    scheduleOnRN(scrolledTo, y, rowIn(f.y, count, top, bottom, y));
  }, false);
  useEffect(() => {
    autoScroll.setActive(req.mode === 'drag' && count > MAX_ROWS);
    return () => autoScroll.setActive(false);
  }, [autoScroll, req.mode, count]);

  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents={tap && open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={holdList.cancel} />
      </Animated.View>
      <Animated.View
        accessibilityRole="menu"
        accessibilityLabel={menu.title}
        className="overflow-hidden border-hairline border-glass-edge bg-glass"
        style={[{ position: 'absolute', left: frame.left, top: frame.top, width: frame.width, height: frame.height, padding: PAD, borderRadius: radius }, styles.shadow, panel]}
      >
        <View className="justify-center px-3" style={{ height: TITLE }}>
          <Text numberOfLines={1} className="text-footnote font-semibold text-label-2">
            {menu.title}
          </Text>
        </View>
        <Animated.View key={depth} style={[{ flex: 1 }, slideStyle]}>
          <Animated.ScrollView ref={scroller} showsVerticalScrollIndicator={false} overScrollMode="never" scrollEventThrottle={16} onScroll={onScroll}>
            {rows.map((item, i) => (
              <Row key={item.key} item={item} lit={hl === i} back={item.key === BACK} onPress={tap ? () => holdList.tapCommit(i) : undefined} />
            ))}
          </Animated.ScrollView>
        </Animated.View>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

function Row({ item, lit, back, onPress }: { item: QuickItem; lit: boolean; back: boolean; onPress?: () => void }) {
  const ink = lit ? 'accent-fg' : item.active ? 'accent-text' : back ? 'label-2' : 'label';
  const s = useSharedValue(lit ? 1 : 0);
  useEffect(() => {
    s.set(withTiming(lit && !reducedMotion ? 1 : 0, { duration: 150 }));
  }, [lit, s]);
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.04 * s.get() }] }));
  return (
    <Animated.View style={[{ height: ROW, zIndex: lit ? 10 : 0 }, grow]}>
      <Press
        feedback="none"
        accessibilityRole="menuitem"
        label={item.hint ? `${item.label}, ${item.hint}` : item.label}
        onPress={onPress}
        className={`h-full flex-row items-center gap-3 rounded-control px-3 ${lit ? 'bg-accent' : ''}`}
        style={lit ? styles.lit : undefined}
      >
        <View className="size-6 items-center justify-center">
          <Icon name={item.icon} size={20} color={ink} fill={item.fill} />
        </View>
        <Text numberOfLines={1} className={`min-w-0 flex-1 text-body ${lit ? 'text-accent-fg' : item.active ? 'text-accent-text' : back ? 'text-label-2' : 'text-label'} ${lit || item.active ? 'font-semibold' : ''}`}>
          {item.label}
        </Text>
        {item.active && !lit ? <Icon name="check" size={16} color="accent-text" /> : null}
        {item.hint && !back ? <Text className={`shrink-0 text-footnote ${lit ? 'text-accent-fg opacity-80' : 'text-label-2'}`}>{item.hint}</Text> : null}
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0,0,0,0.22)' },
  shadow: { elevation: 12, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  lit: { elevation: 3, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
});
