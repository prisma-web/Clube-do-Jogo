import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { useScrollToTop } from 'expo-router';
import { HeaderShownContext } from 'expo-router/react-navigation';
import { RefreshControl, TextInput, View, type ScrollViewProps, type ScrollViewInstance, type ViewInstance } from 'react-native';
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView, useSafeAreaFrame } from 'react-native-safe-area-context';
import { spacing, themedStyles, useNativeTheme } from '@/theme';
import { NierBackdrop } from '@/features/themes/NierBackdrop';
import { keyboardOverlap, revealOffset } from '@/hooks/keyboard-core';
import { panelStartOffset } from './swipe-tabs-core';
import { useScrollBottomSpace } from '@/hooks/use-scroll-bottom-space';
import { usePressCancelledByDrag } from '@/hooks/use-press-cancelled-by-drag';
import { KeyboardState, useKeyboardHeight } from '@/hooks/use-keyboard-height';

type FormTarget = RefObject<ViewInstance | null>;
type Measurable = Pick<ViewInstance, 'measureLayout'>;

const KeyboardFormContext = createContext<(form: FormTarget | null) => void>(() => {});

export type ScreenScroll = {
  offset: SharedValue<number>;
  viewportHeight: SharedValue<number>;
  scrollTo: (y: number) => void;
  revealPanel: (panel: ViewInstance | null) => void;
  setFocusScrollPaused: (paused: boolean) => void;
};

const ScreenScrollContext = createContext<ScreenScroll | null>(null);

export function useScreenScroll(): ScreenScroll | null {
  return useContext(ScreenScrollContext);
}

export function useKeepFormAboveKeyboard(form: FormTarget) {
  const setFocusedForm = useContext(KeyboardFormContext);
  return { onFocus: () => setFocusedForm(form), onBlur: () => setFocusedForm(null) };
}

export function Screen({ children, scroll = true, contentContainerStyle, onRefresh, refreshing, edges }: {
  children: ReactNode;
  scroll?: boolean;
  contentContainerStyle?: ScrollViewProps['contentContainerStyle'];
  onRefresh?: () => void;
  refreshing?: boolean;
  edges?: Array<'top' | 'bottom' | 'left' | 'right'>;
}) {
  const theme = useNativeTheme();
  const styles = useStyles();
  const headerShown = useContext(HeaderShownContext);
  const safeEdges = edges ?? (headerShown ? [] : ['top' as const]);
  const pressGuard = usePressCancelledByDrag();
  const safeArea = [styles.safeArea, theme.scene !== 'none' && styles.safeAreaScenic];
  const shapeKey = `${theme.shape.font}-${theme.shape.decor ? 'decor' : 'plain'}`;
  const backdrop = theme.id === 'retro-tech' ? <NierBackdrop /> : null;

  if (!scroll) {
    return (
      <SafeAreaView key={shapeKey} {...pressGuard} style={safeArea} edges={safeEdges}>
        {backdrop}
        <View style={[styles.content, contentContainerStyle as object]}>{children}</View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView key={shapeKey} {...pressGuard} style={safeArea} edges={safeEdges}>
      {backdrop}
      <ScreenScrollBody contentContainerStyle={contentContainerStyle} onRefresh={onRefresh} refreshing={refreshing}>
        {children}
      </ScreenScrollBody>
    </SafeAreaView>
  );
}

function ScreenScrollBody({ children, contentContainerStyle, onRefresh, refreshing }: {
  children: ReactNode;
  contentContainerStyle?: ScrollViewProps['contentContainerStyle'];
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const theme = useNativeTheme();
  const styles = useStyles();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const paddingBottom = useScrollBottomSpace();
  useScrollToTop(scrollRef);
  return (
    <KeyboardAwareScrollView
      ref={scrollRef}
      contentContainerStyle={[styles.content, { paddingBottom }, contentContainerStyle as object]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={theme.colors.violet400} /> : undefined}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}

export function KeyboardAwareScrollView({ ref, children, ...props }: Omit<ScrollViewProps, 'children'> & {
  ref?: Ref<ScrollViewInstance | null>;
  children: ReactNode;
}) {
  const frame = useSafeAreaFrame();
  const keyboard = useKeyboardHeight();
  const animatedRef = useAnimatedRef<Animated.ScrollView>();
  const scrollRef = useRef<Animated.ScrollView | null>(null);
  const contentRef = useRef<ViewInstance>(null) as RefObject<ViewInstance>;
  const offset = useScrollOffset(animatedRef);
  const viewportHeight = useSharedValue(0);
  const viewBottom = useSharedValue(0);
  const targetTop = useSharedValue(-1);
  const targetBottom = useSharedValue(-1);
  const focusedForm = useRef<FormTarget | null>(null);
  const [focusScrollPaused, setFocusScrollPaused] = useState(false);
  const windowHeight = frame.y + frame.height;

  const overlap = useDerivedValue(() => keyboardOverlap(keyboard.height.get(), windowHeight, viewBottom.get()));
  const spacerStyle = useAnimatedStyle(() => ({ height: overlap.get() }));

  const attachScroll = useCallback((node: Animated.ScrollView | null) => {
    scrollRef.current = node;
    animatedRef(node);
    if (typeof ref === 'function') ref(node as unknown as ScrollViewInstance | null);
    else if (ref) ref.current = node as unknown as ScrollViewInstance | null;
  }, [animatedRef, ref]);

  const measureViewport = useCallback(() => {
    const node = scrollRef.current;
    node?.measureInWindow((_x, y, _width, height) => {
      viewportHeight.set(height);
      viewBottom.set(y + height);
    });
  }, [viewBottom, viewportHeight]);

  const clearTarget = useCallback(() => {
    targetTop.set(-1);
    targetBottom.set(-1);
  }, [targetBottom, targetTop]);

  const measureTarget = useCallback(() => {
    const content = contentRef.current;
    const target: Measurable | null = focusedForm.current?.current ?? (TextInput.State.currentlyFocusedInput() as Measurable | null);
    if (!content || !target) {
      clearTarget();
      return;
    }
    target.measureLayout(content, (_x, y, _width, height) => {
      targetTop.set(y);
      targetBottom.set(y + height);
    }, clearTarget);
  }, [clearTarget, targetBottom, targetTop]);

  useAnimatedReaction(
    () => keyboard.state.get(),
    (state, previous) => {
      if (state === previous) return;
      if (state === KeyboardState.OPENING) scheduleOnRN(measureTarget);
      if (state === KeyboardState.CLOSED) {
        targetTop.set(-1);
        targetBottom.set(-1);
      }
    },
  );

  useAnimatedReaction(
    () => [overlap.get(), targetTop.get(), targetBottom.get(), keyboard.state.get()] as const,
    ([currentOverlap, top, bottom, state]) => {
      if (bottom < 0 || currentOverlap <= 0) return;
      const next = revealOffset({ offset: offset.get(), viewport: viewportHeight.get(), overlap: currentOverlap, top, bottom });
      if (next !== null) scrollTo(animatedRef, 0, next, state === KeyboardState.OPEN);
    },
  );

  const setFocusedForm = useCallback((form: FormTarget | null) => {
    focusedForm.current = form;
    measureTarget();
  }, [measureTarget]);

  const screenScroll = useMemo<ScreenScroll>(() => ({
    offset,
    viewportHeight,
    scrollTo: y => scrollRef.current?.scrollTo({ y, animated: true }),
    revealPanel: panel => {
      if (!panel) return;
      panel.measureLayout(contentRef.current, (_x, top) => {
        const next = panelStartOffset(offset.get(), top);
        if (next !== null) scrollRef.current?.scrollTo({ y: next, animated: false });
      }, () => undefined);
    },
    setFocusScrollPaused,
  }), [offset, viewportHeight]);

  return (
    <Animated.ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      {...props}
      ref={attachScroll}
      innerViewRef={contentRef}
      onLayout={event => {
        measureViewport();
        props.onLayout?.(event);
      }}
      onContentSizeChange={(width, height) => {
        if (keyboard.state.get() === KeyboardState.OPEN) measureTarget();
        props.onContentSizeChange?.(width, height);
      }}
      scrollsChildToFocus={!focusScrollPaused}
    >
      <ScreenScrollContext.Provider value={screenScroll}>
        <KeyboardFormContext.Provider value={setFocusedForm}>{children}</KeyboardFormContext.Provider>
      </ScreenScrollContext.Provider>
      <Animated.View style={spacerStyle} />
    </Animated.ScrollView>
  );
}

const useStyles = themedStyles(colors => ({
  safeArea: { flex: 1, backgroundColor: colors.background },
  safeAreaScenic: { backgroundColor: 'transparent' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, flexGrow: 1 },
}));
