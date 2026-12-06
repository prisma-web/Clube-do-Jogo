import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type FlatListProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, type ButtonProps } from '@/components/Button';
import { GameDetourProvider, useGameDetour } from '@/components/game-link';
import { useUiSignal } from '@/features/themes/scene-context';
import { revealOffset } from '@/hooks/keyboard-core';
import { KeyboardState, useModalKeyboardHeight } from '@/hooks/use-keyboard-height';
import { RELEASE_SPRING } from '@/lib/motion';
import { createSheetScrollMemory, type SheetScrollMemory } from '@/lib/sheet-scroll-memory';
import { SHEET_CONTENT_ACTIVATE, contentDragsSheet, sheetDragOffset, shouldDismissSheet } from '@/hooks/sheet-drag';
import { decorPanel, decorSquare, radii, spacing, themedStyles, typography, useNativeTheme } from '@/theme';

const CLOSE_MS = 400;

export type SheetAppearance = {
  backdrop?: StyleProp<ViewStyle>;
  sheet?: StyleProp<ViewStyle>;
  handle?: StyleProp<ViewStyle>;
  header?: StyleProp<ViewStyle>;
  title?: StyleProp<TextStyle>;
  description?: StyleProp<TextStyle>;
  close?: StyleProp<ViewStyle>;
  footer?: StyleProp<ViewStyle>;
  iconColor?: string;
};

export function confirmDiscard(onDiscard: () => void) {
  Alert.alert('Descartar alterações?', 'O que você mudou não será salvo.', [
    { text: 'Continuar editando', style: 'cancel' },
    { text: 'Descartar', style: 'destructive', onPress: onDiscard },
  ]);
}

type SheetDrag = {
  drag: SharedValue<number>;
  sheetHeight: SharedValue<number>;
  keyboardHeight: SharedValue<number>;
  reduceMotion: boolean;
  requestClose: () => void;
};

const SheetDragContext = createContext<SheetDrag | null>(null);

const SheetScrollMemoryContext = createContext<SheetScrollMemory | null>(null);

function useRememberedScroll(key: string) {
  const memory = useContext(SheetScrollMemoryContext);
  const [initial] = useState(() => memory?.initial(key) ?? 0);
  useEffect(() => () => memory?.leave(key), [key, memory]);
  const remember = useCallback((y: number) => memory?.record(key, y), [key, memory]);
  return { initial, remember };
}

function useSheetPan(sheet: SheetDrag | null) {
  const start = useSharedValue(0);
  const pan = Gesture.Pan();
  if (!sheet) return pan;
  const { drag, sheetHeight, reduceMotion, requestClose } = sheet;
  return pan
    .onStart(event => {
      'worklet';
      start.set(drag.get() - event.translationY);
    })
    .onUpdate(event => {
      'worklet';
      drag.set(sheetDragOffset(start.get() + event.translationY));
    })
    .onEnd(event => {
      'worklet';
      if (shouldDismissSheet(start.get() + event.translationY, event.velocityY, sheetHeight.get())) {
        scheduleOnRN(requestClose);
        return;
      }
      drag.set(reduceMotion ? withTiming(0, { duration: 120 }) : withSpring(0, RELEASE_SPRING));
    });
}

function useSheetContentDrag(enabled = true, initialOffset = 0) {
  const sheet = useContext(SheetDragContext);
  const keyboardHeight = sheet?.keyboardHeight;
  const offset = useSharedValue(initialOffset);
  const pan = useSheetPan(sheet)
    .enabled(enabled && sheet !== null)
    .activeOffsetY(SHEET_CONTENT_ACTIVATE)
    .failOffsetY(-SHEET_CONTENT_ACTIVATE)
    .failOffsetX([-SHEET_CONTENT_ACTIVATE, SHEET_CONTENT_ACTIVATE])
    .onTouchesDown((event, manager) => {
      'worklet';
      if (event.numberOfTouches > 1 || !contentDragsSheet(offset.get(), keyboardHeight?.get() ?? 0)) manager.fail();
    });
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => offset.set(event.nativeEvent.contentOffset.y);
  return { pan, offset, onScroll };
}

export function Sheet({
  visible,
  title,
  description,
  onClose,
  onBack,
  action,
  children,
  footer,
  dirty = false,
  fullHeight = false,
  appearance,
}: {
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onBack?: () => void;
  action?: Pick<ButtonProps, 'label' | 'onPress' | 'loading' | 'disabled'>;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
  fullHeight?: boolean;
  appearance?: SheetAppearance;
}) {
  const theme = useNativeTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const playSignal = useUiSignal();
  const keyboard = useModalKeyboardHeight();
  const drag = useSharedValue(0);
  const sheetHeight = useSharedValue(0);
  const wasVisible = useRef(visible);
  const [scrollMemory] = useState(createSheetScrollMemory);
  const detour = useGameDetour(onClose);
  const detourOpenGame = detour.openGame;
  const openGame = useCallback((gameId: string) => {
    scrollMemory.hold();
    detourOpenGame(gameId);
  }, [detourOpenGame, scrollMemory]);
  const iconColor = appearance?.iconColor ?? theme.colors.zinc400;
  const bottomInset = insets.bottom;

  useEffect(() => {
    if (wasVisible.current === visible) return;
    wasVisible.current = visible;
    playSignal(visible ? 'open' : 'close');
    if (visible) drag.set(0);
    else scrollMemory.clear();
  }, [drag, playSignal, scrollMemory, visible]);

  useEffect(() => {
    if (!detour.away) scrollMemory.settle();
  }, [detour.away, scrollMemory]);

  const requestClose = useCallback(() => {
    if (!dirty) {
      onClose();
      drag.set(withDelay(CLOSE_MS, withTiming(0, { duration: 120 })));
      return;
    }
    drag.set(theme.reduceMotion ? withTiming(0, { duration: 120 }) : withSpring(0, RELEASE_SPRING));
    confirmDiscard(onClose);
  }, [dirty, drag, onClose, theme.reduceMotion]);

  const reduceMotion = theme.reduceMotion;
  const keyboardHeight = keyboard.height;
  const sheetDrag = useMemo(
    () => ({ drag, sheetHeight, keyboardHeight, reduceMotion, requestClose }),
    [drag, keyboardHeight, reduceMotion, requestClose, sheetHeight],
  );
  const pan = useSheetPan(sheetDrag).activeOffsetY([-8, 8]).failOffsetX([-24, 24]);

  const keyboardStyle = useAnimatedStyle(() => ({ paddingBottom: Math.max(0, keyboard.height.get() - bottomInset) }));
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));

  return (
    <Modal visible={visible && !detour.away} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onBack ?? requestClose}>
      <GameDetourProvider openGame={openGame}>
        <SheetScrollMemoryContext.Provider value={scrollMemory}>
          <GestureHandlerRootView style={styles.flex}>
            <Animated.View style={[styles.backdrop, theme.isLight && styles.backdropLight, appearance?.backdrop, keyboardStyle]}>
              <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} accessible={false} />
              <Animated.View
                onLayout={event => sheetHeight.set(event.nativeEvent.layout.height)}
                style={[
                  styles.sheet,
                  fullHeight && styles.sheetFull,
                  { paddingBottom: footer ? 0 : Math.max(spacing.xxl, insets.bottom + spacing.sm) },
                  appearance?.sheet,
                  dragStyle,
                ]}
              >
                <GestureDetector gesture={pan}>
                  <View collapsable={false}>
                    <View style={styles.handleArea} accessible={false}>
                      <View style={[styles.handle, appearance?.handle]} />
                    </View>
                    <View style={[styles.header, appearance?.header]}>
                      {onBack ? (
                        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={styles.iconButton}>
                          <Ionicons name="chevron-back" size={22} color={iconColor} />
                        </Pressable>
                      ) : null}
                      {action ? (
                        <Pressable onPress={requestClose} accessibilityRole="button" hitSlop={12} style={styles.cancel}>
                          <Text style={styles.cancelLabel}>Cancelar</Text>
                        </Pressable>
                      ) : null}
                      <View style={styles.titleBlock}>
                        <Text style={[styles.title, action && styles.titleCentered, appearance?.title]} numberOfLines={action ? 1 : undefined} accessibilityRole="header">{title}</Text>
                        {description ? <Text style={[styles.description, appearance?.description]}>{description}</Text> : null}
                      </View>
                      {action ? <Button {...action} style={styles.action} /> : (
                        <Pressable onPress={requestClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12} style={[styles.iconButton, appearance?.close]}>
                          <Ionicons name="close" size={22} color={iconColor} />
                        </Pressable>
                      )}
                    </View>
                  </View>
                </GestureDetector>
                <View style={fullHeight ? styles.flex : styles.body}>
                  <SheetDragContext.Provider value={sheetDrag}>{children}</SheetDragContext.Provider>
                </View>
                {footer ? (
                  <View style={[styles.footer, { paddingBottom: Math.max(spacing.md, insets.bottom + spacing.xs) }, appearance?.footer]}>{footer}</View>
                ) : null}
              </Animated.View>
            </Animated.View>
          </GestureHandlerRootView>
        </SheetScrollMemoryContext.Provider>
      </GameDetourProvider>
    </Modal>
  );
}

export function SheetScrollView({ children, style, scrollKey = 'main', ...props }: Omit<ScrollViewProps, 'children'> & { children: ReactNode; scrollKey?: string }) {
  const keyboard = useModalKeyboardHeight();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const scroll = useRememberedScroll(scrollKey);
  const { pan, offset, onScroll } = useSheetContentDrag(props.scrollEnabled !== false, scroll.initial);

  const reveal = useCallback(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const scroll = scrollRef.current;
      const content = contentRef.current;
      const target = TextInput.State.currentlyFocusedInput() as Pick<ViewInstance, 'measureLayout'> | null;
      if (!scroll || !content || !target) return;
      scroll.measureInWindow((_left, _top, _scrollWidth, viewport) => {
        target.measureLayout(content, (_x, y, _width, height) => {
          const next = revealOffset({ offset: offset.get(), viewport, overlap: 0, top: y, bottom: y + height });
          if (next !== null) scrollRef.current?.scrollTo({ y: next, animated: true });
        }, () => undefined);
      });
    }));
  }, [offset]);

  useAnimatedReaction(
    () => keyboard.state.get(),
    (state, previous) => {
      if (state !== previous && state === KeyboardState.OPEN) scheduleOnRN(reveal);
    },
  );

  const revealWhileTyping = () => {
    if (keyboard.state.get() === KeyboardState.OPEN) reveal();
  };

  return (
    <GestureDetector gesture={pan}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: scroll.initial }}
        {...props}
        ref={scrollRef}
        innerViewRef={contentRef}
        style={[sheetScrollStyles.shrink, style]}
        onScroll={event => {
          onScroll(event);
          scroll.remember(event.nativeEvent.contentOffset.y);
          props.onScroll?.(event);
        }}
        onLayout={event => {
          revealWhileTyping();
          props.onLayout?.(event);
        }}
        onContentSizeChange={(width, height) => {
          revealWhileTyping();
          props.onContentSizeChange?.(width, height);
        }}
      >
        {children}
      </ScrollView>
    </GestureDetector>
  );
}

export function SheetFlatList<T>({ scrollKey = 'main', ...props }: FlatListProps<T> & { scrollKey?: string }) {
  const scroll = useRememberedScroll(scrollKey);
  const { pan, onScroll } = useSheetContentDrag(true, scroll.initial);
  return (
    <GestureDetector gesture={pan}>
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: scroll.initial }}
        {...props}
        onScroll={event => {
          onScroll(event);
          scroll.remember(event.nativeEvent.contentOffset.y);
        }}
      />
    </GestureDetector>
  );
}

const sheetScrollStyles = StyleSheet.create({ shrink: { flexShrink: 1 } });

const useStyles = themedStyles((colors, { decor }) => ({
  flex: { flex: 1 },
  body: { flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  backdropLight: { backgroundColor: 'rgba(24,24,27,0.35)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    maxHeight: '85%',
    overflow: 'hidden',
    ...decorPanel(decor, 'dialog'),
  },
  sheetFull: { height: '90%', maxHeight: '90%' },
  handleArea: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.xs, ...(decor && { backgroundColor: decor.panelDeep }) },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.zinc600 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    ...(decor && { backgroundColor: decor.panelDeep }),
  },
  titleBlock: { flex: 1, minWidth: 0 },
  title: { ...typography.h3, color: colors.foreground },
  description: { ...typography.small, color: colors.zinc500, marginTop: 2 },
  titleCentered: { fontSize: 16, textAlign: 'center' },
  cancel: { width: 84, height: 40, justifyContent: 'center' },
  cancelLabel: { fontSize: 15, color: colors.violet300 },
  action: { minWidth: 84, height: 40, paddingHorizontal: spacing.sm, borderRadius: radii.full, ...decorSquare(decor) },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  footer: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
}));
