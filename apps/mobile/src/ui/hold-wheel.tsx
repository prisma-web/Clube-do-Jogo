import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, makeMutable, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { timing } from '@/theme/motion';
import { useColors, useRadius } from '@/theme';
import { haptic, Icon, MAX_FONT_SCALE, Text } from './base';
import { pickItem, useHoldGesture, type Frame, type QuickMenu } from './hold-press';
import { box } from './overlayStore';
import { useBackClose } from './back-close';

const SLACK = 25;
const BAND = 64;
const HUB = 30;
const GAP = 4;
const MARGIN = 8;
const PUSH = 6;
const OUT = 5;
const CAPTION = 48;
const REACH = 64;

interface Geo {
  full: boolean;
  n: number;
  span: number;
  R0: number;
  R1: number;
  R: number;
  labelW: number;
}

const screen = () => Dimensions.get('window');

function geometry(shape: QuickMenu['shape'], n: number): Geo {
  const full = shape === 'full';
  const span = (full ? 360 : 180) / Math.max(1, n);
  const fit = screen().width / 2 - MARGIN - PUSH - 2 - BAND / 2;
  const mid = Math.max(86, Math.min(136, fit, (76 * n) / (full ? 2 * Math.PI : Math.PI)));
  const R0 = mid - BAND / 2;
  const R1 = mid + BAND / 2;
  const chord = 2 * (mid + OUT) * Math.sin(((Math.min(span, 120) / 2) * Math.PI) / 180);
  return { full, n, span, R0, R1, R: R1 + PUSH + 2, labelW: Math.max(40, Math.min(84, chord - 4)) };
}

const angleOf = (g: Geo, i: number) => (g.full ? 90 - g.span * i : 180 - g.span * (i + 0.5));

function indexAt(g: Geo, a: number) {
  'worklet';
  if (g.full) return ((Math.round((90 - a) / g.span) % g.n) + g.n) % g.n;
  return Math.min(g.n - 1, Math.max(0, Math.floor((180 - a) / g.span)));
}

function nearestWedge(g: Geo, dx: number, dy: number): number | null {
  'worklet';
  const d = Math.hypot(dx, dy);
  if (d < HUB || d > g.R1 + REACH) return null;
  let a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (!g.full && a < 0) {
    if (a > -SLACK) a = 0;
    else if (a < -180 + SLACK) a = 180;
    else return null;
  }
  return indexAt(g, a);
}

function hubOf(g: Geo, x: number, y: number) {
  const { width: vw, height: vh } = screen();
  const cx = vw < 2 * (g.R + MARGIN) ? vw / 2 : Math.max(g.R + MARGIN, Math.min(vw - g.R - MARGIN, x));
  const top = g.R + MARGIN + CAPTION;
  const cy = g.full ? Math.max(top, Math.min(vh - g.R - MARGIN, y)) : Math.max(top, y);
  return { cx, cy };
}

interface Aim {
  g: Geo;
  x: number;
  y: number;
  cx: number;
  cy: number;
}

function aimAt(a: Aim, x: number, y: number) {
  'worklet';
  const reached = Math.min(1, Math.hypot(x - a.x, y - a.y) / a.g.R0);
  return nearestWedge(a.g, x - a.x - (a.cx - a.x) * reached, y - a.y - (a.cy - a.y) * reached);
}

const lit = makeMutable(-1);
const aiming = makeMutable<Aim | null>(null);
let litIndex: number | null = null;

function setLit(i: number | null) {
  litIndex = i;
  lit.set(i ?? -1);
}

function litFromUI(i: number) {
  litIndex = i < 0 ? null : i;
  if (i >= 0) haptic.tick();
}

function dragOnUI(x: number, y: number, slid: boolean) {
  'worklet';
  const a = aiming.get();
  if (!a || !slid) return;
  const next = aimAt(a, x, y) ?? -1;
  if (next === lit.get()) return;
  lit.set(next);
  scheduleOnRN(litFromUI, next);
}

function aimFor(req: WheelRequest | null): Aim | null {
  if (!req || req.mode !== 'drag') return null;
  const g = geometry(req.spec.shape, req.spec.items.length);
  return { g, x: req.x, y: req.y, ...hubOf(g, req.x, req.y) };
}

function wedgeAt(g: Geo, dx: number, dy: number): number | null {
  const d = Math.hypot(dx, dy);
  if (d > g.R1 + 8 || d < g.R0 - 4 || (!g.full && dy > 4)) return null;
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  return indexAt(g, g.full ? a : Math.max(0, Math.min(180, a)));
}

function wedgePath(g: Geo, a: number) {
  const pt = (r: number, deg: number): [number, number] => [g.R + r * Math.cos((deg * Math.PI) / 180), g.R - r * Math.sin((deg * Math.PI) / 180)];
  const half = g.span / 2;
  const ho = half - ((GAP / 2 / g.R1) * 180) / Math.PI;
  const hi = half - ((GAP / 2 / g.R0) * 180) / Math.PI;
  const [x1, y1] = pt(g.R1, a + ho);
  const [x2, y2] = pt(g.R1, a - ho);
  const [x3, y3] = pt(g.R0, a - hi);
  const [x4, y4] = pt(g.R0, a + hi);
  const large = 2 * ho > 180 ? 1 : 0;
  return `M${x1},${y1} A${g.R1},${g.R1} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${g.R0},${g.R0} 0 ${large} 0 ${x4},${y4} Z`;
}

interface WheelRequest {
  spec: QuickMenu;
  mode: 'drag' | 'tap';
  x: number;
  y: number;
}

interface WheelState {
  req: WheelRequest | null;
  seq: number;
  level: number;
  open: boolean;
  picked: boolean;
}

const wheel = box<WheelState>({ req: null, seq: 0, level: 0, open: false, picked: false });
const patch = (p: Partial<WheelState>) => {
  const next = { ...wheel.get(), ...p };
  aiming.set(next.open ? aimFor(next.req) : null);
  wheel.set(next);
};
let committing: ReturnType<typeof setTimeout> | null = null;

function close(picked: boolean) {
  if (!wheel.get().open) return;
  if (committing) clearTimeout(committing);
  committing = null;
  patch({ open: false, picked });
}

export const holdWheel = {
  isOpen: () => wheel.get().open,
  subscribe: wheel.subscribe,
  open(req: WheelRequest) {
    if (!req.spec.items.length) return;
    setLit(null);
    patch({ req, seq: wheel.get().seq + 1, level: 0, open: true, picked: false });
    haptic.lift();
  },
  openAt(spec: QuickMenu, x: number, y: number) {
    holdWheel.open({ spec, mode: 'tap', x, y });
  },
  highlight(i: number | null) {
    if (i === litIndex) return;
    setLit(i);
    if (i !== null) haptic.tick();
  },
  commit(i: number | null = litIndex) {
    const { req, open, level } = wheel.get();
    if (!req || !open) return;
    const item = i === null ? undefined : req.spec.items[i];
    if (!item) return close(false);
    const { cx, cy } = hubOf(geometry(req.spec.shape, req.spec.items.length), req.x, req.y);
    haptic.light();
    const step = pickItem(req.spec, item.key, (menu) => holdWheel.openAt(menu, cx, cy));
    if (step) {
      setLit(null);
      return patch({ req: { spec: step, mode: 'tap', x: cx, y: cy }, level: level + 1 });
    }
    setLit(i);
    close(true);
  },
  tapCommit(i: number) {
    if (!wheel.get().open || committing) return;
    setLit(i);
    committing = setTimeout(() => {
      committing = null;
      holdWheel.commit(i);
    }, 16);
  },
  cancel: () => close(false),
  release(slid: boolean, at?: { x: number; y: number }) {
    const { req, open } = wheel.get();
    if (!req || !open) return;
    const aim = at && aimFor(req);
    if (slid) return holdWheel.commit(aim ? aimAt(aim, at.x, at.y) : litIndex);
    if (req.mode !== 'tap') {
      setLit(null);
      patch({ req: { ...req, mode: 'tap' } });
    }
  },
};

export function useHoldWheel(spec: () => QuickMenu | null, options: { anchor?: 'element' | 'pointer'; measure?: () => Frame | null; enabled?: boolean } = {}) {
  const anchor = options.anchor ?? 'element';
  return useHoldGesture(
    {
      open: ({ x, y, frame }) => {
        const menu = spec();
        if (!menu?.items.length) return false;
        const at = anchor === 'element' && frame ? { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 } : { x, y };
        holdWheel.open({ spec: menu, mode: 'drag', ...at });
        return true;
      },
      release: holdWheel.release,
      cancel: holdWheel.cancel,
    },
    options.measure,
    options.enabled,
    dragOnUI,
  );
}

export function HoldWheelLayer() {
  const s = wheel.useValue();
  const reduced = useReducedMotion();
  useBackClose(s.open, holdWheel.cancel);
  if (!s.req) return null;
  return <Wheel key={s.seq} req={s.req} level={s.level} open={s.open} picked={s.picked} reduced={reduced} />;
}

let reducedMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (reducedMotion = v));
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reducedMotion = v));
const useReducedMotion = () => reducedMotion;

function Wheel({ req, level, open, picked, reduced }: { req: WheelRequest; level: number; open: boolean; picked: boolean; reduced: boolean }) {
  const { spec } = req;
  const g = geometry(spec.shape, spec.items.length);
  const { cx, cy } = hubOf(g, req.x, req.y);
  const tap = req.mode === 'tap';
  const H = g.full ? 2 * g.R : g.R + HUB + 4;
  const small = g.labelW < 78;
  const [accent, accentSoft, fill3] = useColors(['accent', 'accent-soft', 'fill-3'] as const);
  const rButton = useRadius('button');
  const { width: vw } = screen();

  const shown = useSharedValue(0);
  const fade = useSharedValue(0);
  const scrim = useSharedValue(0);
  useEffect(() => {
    const done = () => {
      if (!wheel.get().open && wheel.get().seq === seqAtMount) patch({ req: null });
    };
    const seqAtMount = wheel.get().seq;
    if (open) {
      shown.set(withTiming(1, reduced ? { duration: 120 } : timing.open));
      fade.set(withTiming(1, { duration: reduced ? 120 : 70, easing: Easing.linear }));
      scrim.set(withTiming(1, { duration: 160 }));
    } else {
      const d = picked ? 150 : 120;
      if (!picked && !reduced) shown.set(withTiming(0.78, { duration: d, easing: Easing.out(Easing.quad) }));
      scrim.set(withTiming(0, { duration: 160 }));
      fade.set(withTiming(0, { duration: d, easing: Easing.out(Easing.quad) }, (f) => f && scheduleOnRN(done)));
    }
  }, [open, picked, reduced, shown, fade, scrim]);

  const ox = req.x - cx;
  const oy = req.y - cy + g.R - H / 2;
  const ringStyle = useAnimatedStyle(() => {
    const p = shown.get();
    const scale = reduced ? 1 : interpolate(p, [0, 1], [0.55, 1]);
    const rotate = reduced ? 0 : interpolate(p, [0, 0.78, 1], [-14, 0, 0]);
    return {
      opacity: fade.get(),
      transform: [{ translateX: ox }, { translateY: oy }, { scale }, { rotate: `${rotate}deg` }, { translateX: -ox }, { translateY: -oy }],
    };
  });
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.get() }));
  const captionStyle = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateY: reduced ? 0 : interpolate(shown.get(), [0.55, 1], [6, 0], 'clamp') }],
  }));

  const levelP = useSharedValue(level && !reduced ? 0 : 1);
  useEffect(() => {
    levelP.set(withTiming(1, timing.open));
  }, [level, levelP]);
  const levelStyle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(levelP.get(), [0, 1], [0.86, 1]) }] }));

  const tapGesture = useTapGesture({
    enabled: tap && open,
    runOnJS: true,
    maxDuration: 100000,
    onActivate: (e) => {
      const i = wedgeAt(g, e.absoluteX - cx, e.absoluteY - cy);
      if (i !== null) holdWheel.tapCommit(i);
      else holdWheel.cancel();
    },
  });

  const captionTop = cy - g.R1 - CAPTION >= MARGIN ? cy - g.R1 - CAPTION + 4 : cy + g.R1 + 12;
  const glassR = g.R1 + 6;

  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents={tap && open ? 'auto' : 'none'}>
      <GestureDetector gesture={tapGesture}>
        <View style={StyleSheet.absoluteFill} accessibilityRole="menu" accessibilityLabel={spec.title} collapsable={false}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} />
          <Animated.View style={[{ position: 'absolute', left: cx - g.R, top: cy - g.R, width: 2 * g.R, height: H }, ringStyle]}>
            <View
              className="border-hairline border-glass-edge bg-glass"
              style={{
                position: 'absolute',
                left: g.R - glassR,
                top: g.R - glassR,
                width: 2 * glassR,
                height: g.full ? 2 * glassR : glassR + 2,
                borderTopLeftRadius: glassR,
                borderTopRightRadius: glassR,
                borderBottomLeftRadius: g.full ? glassR : 0,
                borderBottomRightRadius: g.full ? glassR : 0,
              }}
            />
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [g.R, g.R, 0] }, levelStyle]}>
              {spec.items.map((item, i) => (
                <Wedge key={item.key} g={g} i={i} H={H} item={item} small={small} reduced={reduced} accent={accent} rest={item.active ? accentSoft : fill3} />
              ))}
            </Animated.View>
            <View
              className="items-center justify-center overflow-hidden bg-accent"
              style={[styles.hub, { left: g.R - HUB, top: g.R - HUB, width: 2 * HUB, height: 2 * HUB, borderRadius: Math.min(rButton, HUB) }]}
            >
              <Lit index={-1} style={StyleSheet.absoluteFill} className="items-center justify-center">
                <HubFace tap={tap} hub={spec.hub} />
              </Lit>
              {spec.items.map((item, i) => (
                <Lit key={item.key} index={i} style={StyleSheet.absoluteFill} className="items-center justify-center">
                  <Icon name={item.icon} size={24} color="accent-fg" fill={item.fill} />
                </Lit>
              ))}
            </View>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: Math.max(8, Math.min(vw - 308, cx - 150)), width: 300, top: captionTop, alignItems: 'center' }, captionStyle]}>
            <View className="h-8 w-full">
              <Lit index={-1} style={StyleSheet.absoluteFill} className="items-center">
                <View className="h-8 max-w-full flex-row items-center gap-1.5 rounded-button border-hairline border-glass-edge bg-glass px-3.5">
                  <Text numberOfLines={1} className="text-subhead font-semibold">
                    {spec.title}
                  </Text>
                </View>
              </Lit>
              {spec.items.map((item, i) => (
                <Lit key={item.key} index={i} style={StyleSheet.absoluteFill} className="items-center">
                  <View className="h-8 max-w-full flex-row items-center gap-1.5 rounded-button border-hairline border-glass-edge bg-glass px-3.5">
                    <Text numberOfLines={1} className="shrink text-subhead font-semibold">
                      {item.label}
                    </Text>
                    {item.hint ? <Text className="shrink-0 text-subhead text-label-2">· {item.hint}</Text> : null}
                  </View>
                </Lit>
              ))}
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

function Lit({ index, style, className, children }: { index: number; style: StyleProp<ViewStyle>; className?: string; children: ReactNode }) {
  const shown = useAnimatedStyle(() => ({ opacity: lit.get() === index ? 1 : 0 }));
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[style, shown]} className={className}>
      {children}
    </Animated.View>
  );
}

function HubFace({ tap, hub }: { tap: boolean; hub: ReactNode }) {
  if (tap) return <Icon name="x" size={24} color="accent-fg" strokeWidth={2.4} />;
  return hub ?? null;
}

function Wedge({ g, i, H, item, small, reduced, accent, rest }: { g: Geo; i: number; H: number; item: QuickMenu['items'][number]; small: boolean; reduced: boolean; accent: string; rest: string }) {
  const a = angleOf(g, i);
  const rad = (a * Math.PI) / 180;
  const p = useSharedValue(0);
  useAnimatedReaction(
    () => lit.get() === i,
    (on, before) => {
      if (on !== before) p.set(withTiming(on && !reduced ? 1 : 0, timing.push));
    },
  );
  const dx = PUSH * Math.cos(rad);
  const dy = -PUSH * Math.sin(rad);
  const push = useAnimatedStyle(() => ({ transform: [{ translateX: dx * p.get() }, { translateY: dy * p.get() }] }));
  const on = useAnimatedStyle(() => ({ opacity: lit.get() === i ? 1 : 0 }));
  const r = (g.R0 + g.R1) / 2 + OUT * Math.abs(Math.sin(rad));
  const x = g.R + r * Math.cos(rad);
  const y = g.R - r * Math.sin(rad);
  const face = (lit: boolean) => (
    <>
      <Svg width={2 * g.R} height={H} style={StyleSheet.absoluteFill}>
        <Path d={wedgePath(g, a)} fill={lit ? accent : rest} />
      </Svg>
      <View style={{ position: 'absolute', left: x - g.labelW / 2, top: y - 22, width: g.labelW, height: 44, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <Icon name={item.icon} size={22} color={lit ? 'accent-fg' : item.active ? 'accent-text' : 'label'} fill={item.fill} />
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={Math.min(MAX_FONT_SCALE, 1.15)}
          className={`font-semibold ${small ? 'text-[10px] tracking-[-0.1px]' : 'text-[11px]'} ${lit ? 'text-accent-fg' : 'text-label'}`}
          style={{ lineHeight: small ? 12 : 13 }}
        >
          {item.short ?? item.label}
        </Text>
      </View>
    </>
  );
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, push]} accessibilityRole="menuitem" accessibilityLabel={item.hint ? `${item.label}, ${item.hint}` : item.label}>
      {face(false)}
      <Animated.View style={[StyleSheet.absoluteFill, on]}>{face(true)}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0,0,0,0.3)' },
  hub: {
    position: 'absolute',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
});
