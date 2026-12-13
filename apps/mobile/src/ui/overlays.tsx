import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { TrueSheetOverlay } from '@lodev09/react-native-true-sheet';
import { GestureDetector, GestureHandlerRootView, useCompetingGestures, usePanGesture } from 'react-native-gesture-handler';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { swipeDismissDirection, UNDO_TOAST_SPRING, UNDO_TOAST_TRAVEL } from '@clube-do-jogo/domain';
import { BAR, BAR_GAP } from '@/shell/insets';
import { useBarVisible } from '@/shell/route';
import { spring, timing } from '@/theme/motion';
import { useBackClose } from './back-close';
import { useCalm } from './feedback';
import { Icon, MAX_FONT_SCALE, Press, Text } from './base';
import { Poster } from './media';
import { achievementBeat } from './haptics';
import { SparkLayer } from './sparks';
import { HoldListLayer } from './hold-list';
import { HoldWheelLayer } from './hold-wheel';
import { useRadius } from '@/theme';
import { alertBox, closeMenu, dismissToast, menuBox, popoverBox, toastBox, type MenuEntry, type MenuItem } from './overlayStore';

let hosts = 0;

export function OverlayHost() {
  useEffect(() => {
    hosts += 1;
    if (__DEV__ && hosts > 1) console.error('OverlayHost is mounted twice: menus, popovers, alerts and toasts would render in both. Mount it once, in src/app/_layout.tsx.');
    return () => void (hosts -= 1);
  }, []);
  return (
    <TrueSheetOverlay>
      <SparkLayer />
      <ToastHost />
      <MenuHost />
      <PopoverHost />
      <HoldListLayer />
      <HoldWheelLayer />
      <AlertHost />
    </TrueSheetOverlay>
  );
}

export function usePresence(open: boolean, gone: () => void) {
  const p = useSharedValue(0);
  const latest = useRef(gone);
  useEffect(() => {
    latest.current = gone;
  });
  useEffect(() => {
    const end = () => latest.current();
    if (open) p.set(withTiming(1, timing.open));
    else p.set(withTiming(0, timing.quick, (done) => done && scheduleOnRN(end)));
  }, [open, p]);
  return p;
}

const ROW = 44;
const LABEL = 30;
const GAP = 9;
const EDGE = 12;

const isItem = (e: MenuEntry): e is MenuItem => !!e && e !== '-' && 'title' in e;

function MenuHost() {
  const menu = menuBox.useValue();
  return menu && <MenuSurface key={menu.id} {...menu} />;
}

function MenuSurface({ id, anchor, items, open }: NonNullable<ReturnType<typeof menuBox.get>>) {
  const p = usePresence(open, () => menuBox.get()?.id === id && menuBox.set(null));
  useBackClose(open, closeMenu);
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const scale = Math.min(MAX_FONT_SCALE, Math.max(1, screen.fontScale));
  const list = items.filter(Boolean);
  const longest = Math.max(...list.map((e) => (isItem(e) ? e.title.length + (e.hint ? e.hint.length + 2 : 0) + 4 : e !== '-' && e ? e.label.length : 0)));
  const width = Math.min(screen.width - 2 * EDGE, Math.max(224, Math.min(320, longest * 8.6 * scale + 56)));
  const marks = list.some((e) => isItem(e) && e.checked !== undefined);
  const height = list.reduce((h: number, e) => h + (e === '-' ? GAP : isItem(e) ? ROW * scale : LABEL * scale), 8);
  const top = insets.top + EDGE;
  const bottom = screen.height - Math.max(insets.bottom, keyboard) - EDGE;
  const below = anchor.y + anchor.height + 6;
  const under = below + height <= bottom || bottom - below >= anchor.y - top;
  const room = under ? bottom - below : anchor.y - 6 - top;
  const h = Math.min(height, Math.max(room, 3 * ROW));
  const y = Math.max(top, Math.min(under ? below : anchor.y - 6 - h, bottom - h));
  const center = anchor.x + anchor.width / 2;
  const x = Math.max(EDGE, Math.min(center > screen.width / 2 ? anchor.x + anchor.width - width : anchor.x, screen.width - EDGE - width));
  const pop = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get() * 1.6), transform: [{ scale: interpolate(p.get(), [0, 1], [open ? 0.9 : 0.96, 1]) }] }));
  const radius = useRadius('control') + 4;
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      <Pressable accessibilityLabel="Fechar" style={StyleSheet.absoluteFill} onPressIn={closeMenu} />
      <Animated.View
        accessibilityViewIsModal
        style={[{ position: 'absolute', left: x, top: y, width, height: h, borderRadius: radius, transformOrigin: [center - x, under ? 0 : h, 0] }, pop]}
        className="overflow-hidden border-hairline border-glass-edge bg-raised p-1 shadow-xl"
      >
        <ScrollView scrollEnabled={h < height} showsVerticalScrollIndicator={false}>
          {list.map((e, i) =>
            e === '-' ? (
              <View key={i} className="mx-1 my-1 h-hairline bg-separator" />
            ) : !isItem(e) ? (
              <View key={i} style={{ height: LABEL * scale }} className="justify-end px-3 pb-1">
                <Text className="text-footnote text-label-2">{(e as { label: string }).label}</Text>
              </View>
            ) : (
              <Press
                key={i}
                feedback="row"
                disabled={e.disabled}
                accessibilityRole="menuitem"
                accessibilityState={{ checked: e.checked, disabled: e.disabled }}
                onPress={() => {
                  closeMenu();
                  e.onPress();
                }}
                style={{ height: ROW * scale }}
                className={`flex-row items-center gap-3 rounded-control px-3 ${e.disabled ? 'opacity-40' : ''}`}
              >
                {marks && <View className="w-4">{e.checked && <Icon name="check" size={16} strokeWidth={2.6} />}</View>}
                <Text numberOfLines={1} className={`min-w-0 flex-1 ${e.destructive ? 'text-sys-red' : ''}`}>
                  {e.title}
                </Text>
                {e.hint && (
                  <Text numberOfLines={1} className="shrink-0 tabular text-footnote text-label-2">
                    {e.hint}
                  </Text>
                )}
                {e.icon && <Icon name={e.icon} size={19} color={e.destructive ? 'sys-red' : 'label-2'} />}
              </Press>
            ),
          )}
        </ScrollView>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

function PopoverHost() {
  const popover = popoverBox.useValue();
  return popover && <PopoverSurface key={popover.id} {...popover} />;
}

function PopoverSurface({ id, anchor, content, align, label, minWidth = 0, open, onClose }: NonNullable<ReturnType<typeof popoverBox.get>>) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const p = usePresence(open && !!size, () => popoverBox.get()?.id === id && !popoverBox.get()?.open && popoverBox.set(null));
  useBackClose(open, onClose);
  const screen = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const radius = useRadius('control') + 4;
  const top = insets.top + EDGE;
  const bottom = screen.height - Math.max(insets.bottom, keyboard) - EDGE;
  const below = anchor.y + anchor.height + 6;
  const above = anchor.y - 6;
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  const under = below + height <= bottom || bottom - below >= above - top;
  const room = under ? bottom - below : above - top;
  const h = Math.min(height, room);
  const y = under ? below : above - h;
  const start = align === 'end' ? anchor.x + anchor.width - width : align === 'center' ? anchor.x + anchor.width / 2 - width / 2 : anchor.x;
  const x = Math.max(EDGE, Math.min(start, screen.width - EDGE - width));
  const originX = Math.max(0, Math.min(width, anchor.x + anchor.width / 2 - x));
  const pop = useAnimatedStyle(() => ({ opacity: Math.min(1, p.get() * 1.6), transform: [{ scale: interpolate(p.get(), [0, 1], [0.92, 1]) }] }));
  return (
    <GestureHandlerRootView style={StyleSheet.absoluteFill}>
      <Pressable accessibilityLabel="Fechar" style={StyleSheet.absoluteFill} onPressIn={onClose} />
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={label}
        onLayout={(e) => {
          const { width: w, height: hh } = e.nativeEvent.layout;
          if (!size) setSize({ width: w, height: hh });
        }}
        style={[
          size
            ? { position: 'absolute', left: x, top: y, maxHeight: room, maxWidth: screen.width - 2 * EDGE, borderRadius: radius, minWidth, transformOrigin: [originX, under ? 0 : h, 0] }
            : { position: 'absolute', left: 0, top: 0, opacity: 0, maxWidth: screen.width - 2 * EDGE, minWidth, borderRadius: radius },
          size ? pop : null,
        ]}
        className="overflow-hidden border-hairline border-glass-edge bg-raised shadow-xl"
      >
        {size && height > room ? (
          <ScrollView bounces={false} style={{ maxHeight: room }}>
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </Animated.View>
    </GestureHandlerRootView>
  );
}

function AlertHost() {
  const alert = alertBox.useValue();
  return alert && <AlertSurface key={alert.id} {...alert} />;
}

function AlertSurface({ id, title, message, confirm = 'Confirmar', cancel, destructive, choices, open, done }: NonNullable<ReturnType<typeof alertBox.get>>) {
  const p = usePresence(open, () => alertBox.get()?.id === id && alertBox.set(null));
  useBackClose(open, () => done(false));
  const dim = useAnimatedStyle(() => ({ opacity: p.get() }));
  const zoom = useAnimatedStyle(() => ({ opacity: p.get(), transform: [{ scale: open ? interpolate(p.get(), [0, 1], [1.08, 1]) : 1 }] }));
  const { width } = useWindowDimensions();
  const button = (text: string, yes: boolean, strong: boolean, ink: string, edge: string, onPress = () => done(yes)) => (
    <Press key={text} feedback="row" onPress={onPress} className={`min-h-11 flex-1 items-center justify-center px-3 ${edge}`}>
      <Text numberOfLines={2} className={`text-center ${strong ? 'font-semibold' : ''} ${ink}`}>
        {text}
      </Text>
    </Press>
  );
  return (
    <GestureHandlerRootView style={styles.center}>
      <Animated.View style={[StyleSheet.absoluteFill, dim]} className="bg-scrim">
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => {}} />
      </Animated.View>
      <Animated.View accessibilityRole="alert" accessibilityViewIsModal style={[zoom, { width: Math.min(300, width - 48) }]} className="overflow-hidden rounded-[22px] border-hairline border-glass-edge bg-raised shadow-2xl">
        <View className="px-5 pb-4 pt-5">
          <Text className="text-center text-headline">{title}</Text>
          {message ? <Text className="mt-1 text-center text-footnote text-label-2">{message}</Text> : null}
        </View>
        {choices ? (
          <View>
            {choices.map((c) => (
              <View key={c.label} className="flex-row border-t-hairline border-separator">
                {button(c.label, true, false, c.destructive ? 'text-sys-red' : 'text-accent-text', '', () => {
                  if (!alertBox.get()?.open) return;
                  done(true);
                  c.onSelect();
                })}
              </View>
            ))}
            <View className="flex-row border-t-hairline border-separator">{button('Cancelar', false, true, 'text-accent-text', '')}</View>
          </View>
        ) : (
          <View className="flex-row border-t-hairline border-separator">
            {cancel !== null && button(cancel ?? 'Cancelar', false, false, 'text-accent-text', '')}
            {button(confirm, true, true, destructive ? 'text-sys-red' : 'text-accent-text', cancel !== null ? 'border-l-hairline border-separator' : '')}
          </View>
        )}
      </Animated.View>
    </GestureHandlerRootView>
  );
}

function AchievementBody({ message, game, image }: { message: string; game: string; image: string | null }) {
  return (
    <View className="flex-row items-center gap-3">
      <View>
        <Poster thumb src={image} title={game} width={36} />
        <View className="absolute -bottom-1 -right-2 size-5 items-center justify-center rounded-full bg-accent">
          <Icon name="trophy" size={12} color="accent-fg" />
        </View>
      </View>
      <View className="min-w-0 shrink">
        <Text numberOfLines={1} className="text-subhead font-semibold">
          {message}
        </Text>
        <Text numberOfLines={1} className="text-caption text-label-2">
          {game}
        </Text>
      </View>
    </View>
  );
}

function ToastHost() {
  const item = toastBox.useValue();
  const [last, setLast] = useState(item);
  if (item && item !== last && item.open) setLast(item);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const tabs = useBarVisible();
  const open = !!item?.open;
  useEffect(() => {
    if (item?.open) AccessibilityInfo.announceForAccessibility(item.message);
  }, [item]);
  const calm = useCalm();
  const { width: screen } = useWindowDimensions();
  const p = useSharedValue(0);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const size = useSharedValue(0);
  useEffect(() => {
    if (open) {
      dragX.set(0);
      dragY.set(0);
    }
    const entrance = item?.achievement ? spring.release : item?.undo ? UNDO_TOAST_SPRING : spring.bouncy;
    p.set(!open ? withTiming(0, timing.fade) : calm ? withTiming(1, timing.fade) : withSpring(1, entrance));
  }, [open, calm, p, dragX, dragY, item?.id, item?.achievement, item?.undo]);
  const celebrated = item?.open && item.achievement ? item.id : null;
  useEffect(() => (celebrated === null ? undefined : achievementBeat()), [celebrated]);
  const travel = calm ? 0 : last?.undo && !last.achievement ? UNDO_TOAST_TRAVEL : 20;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.get() * 2),
    transform: [{ translateX: dragX.get() }, { translateY: (1 - p.get()) * travel + dragY.get() }, { scale: calm ? 1 : 0.96 + 0.04 * p.get() }],
  }));
  const close = () => last && dismissToast(last.id);
  const sideways = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    onUpdate: (e) => dragX.set(e.translationX),
    onDeactivate: (e) => {
      const side = swipeDismissDirection(e.translationX, e.velocityX, size.get());
      if (side === 0) dragX.set(calm ? 0 : withSpring(0, spring.snappy));
      else if (calm) scheduleOnRN(close);
      else dragX.set(withTiming(side * screen, timing.quick, () => scheduleOnRN(close)));
    },
  });
  const downward = usePanGesture({
    activeOffsetY: [-10, 10],
    failOffsetX: [-10, 10],
    onUpdate: (e) => dragY.set(e.translationY > 0 ? e.translationY : e.translationY / 5),
    onDeactivate: (e) => {
      if (e.translationY > 24 || e.velocityY > 500) scheduleOnRN(close);
      else dragY.set(calm ? 0 : withSpring(0, spring.snappy));
    },
  });
  const pan = useCompetingGestures(sideways, downward);
  const [gone, setGone] = useState(true);
  if (open && gone) setGone(false);
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setGone(true), 220);
    return () => clearTimeout(t);
  }, [open]);
  if (!last || gone) return null;
  const label = last.undo ? 'Desfazer' : last.action?.label;
  const bottom = keyboard ? keyboard + 8 : insets.bottom + (tabs ? BAR + BAR_GAP : 0) + 12;
  return (
    <GestureHandlerRootView style={[styles.toast, { bottom }]}>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessibilityLiveRegion="polite"
          onLayout={(event) => size.set(event.nativeEvent.layout.width)}
          style={style}
          className={`min-h-12 max-w-full flex-row items-center gap-3 rounded-[24px] border-hairline border-glass-edge bg-raised py-1.5 shadow-lg ${last.achievement ? 'pl-2' : 'pl-5'} ${label ? 'pr-1.5' : 'pr-5'}`}
        >
          <Animated.View key={last.id} entering={FadeIn.duration(150)} exiting={FadeOut.duration(0)} className="min-w-0 shrink">
            {last.achievement ? (
              <AchievementBody message={last.message} {...last.achievement} />
            ) : (
              <Text numberOfLines={last.tone === 'error' ? 3 : 1} className={`text-subhead ${last.tone === 'error' ? 'text-sys-red' : ''}`}>
                {last.message}
              </Text>
            )}
          </Animated.View>
          {label && (
            <Press
              hitSlop={6}
              onPress={() => {
                if (last.undo) last.undo();
                else last.action?.onAction();
                close();
              }}
              className="h-9 shrink-0 justify-center rounded-button bg-accent-soft px-4"
            >
              <Text className="text-subhead font-semibold text-accent-text">{label}</Text>
            </Press>
          )}
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', alignSelf: 'center', maxWidth: '92%' },
});
