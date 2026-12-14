import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { REM, useColor, useDark, useRadius } from '@/theme';
import { MAX_FONT_SCALE, Press, Text } from './base';
import { IconButton } from './button';
import { confirm, sheetsShown } from './overlayStore';
import { ScreenScroll } from './screen';

export const InSheet = createContext(false);
export const useInSheet = () => use(InSheet);

const DirtyReport = createContext<((key: object, dirty: boolean) => void) | null>(null);

export function useDiscardGuard(value: unknown) {
  const report = use(DirtyReport);
  const current = JSON.stringify(value) ?? '';
  const [opening] = useState(current);
  const [key] = useState(() => ({}));
  const dirty = current !== opening;
  useEffect(() => {
    report?.(key, dirty);
  }, [dirty, key, report]);
  useEffect(() => () => report?.(key, false), [key, report]);
  return dirty;
}

export function DiscardGuard({ value }: { value: unknown }) {
  useDiscardGuard(value);
  return null;
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  hideTitle?: boolean;
  trailing?: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
  cancel?: boolean;
  size?: 'auto' | 'half' | 'full';
  scroll?: boolean;
  draggable?: boolean;
  children: ReactNode;
  onClosed?: () => void;
  scrollKey?: unknown;
}

const DETENTS = { auto: ['auto'], half: [0.55, 1], full: [1] } as const;

export function Sheet({ open, onClose, title, description, hideTitle, trailing, footer, dirty = false, cancel, size = 'auto', scroll = true, draggable = true, children, onClosed, scrollKey }: SheetProps) {
  const sheet = useRef<TrueSheet>(null);
  const up = useRef(false);
  const own = useAnimatedRef<Animated.ScrollView>();
  const bg = useColor('sheet');
  const grabber = useColor('fill');
  const dark = useDark();
  const radius = useRadius('sheet');
  const parts = useRef(new Set<object>());
  const [dirtyParts, setDirtyParts] = useState(0);
  const report = useCallback((key: object, isDirty: boolean) => {
    if (isDirty) parts.current.add(key);
    else parts.current.delete(key);
    setDirtyParts(parts.current.size);
  }, []);
  const guarded = dirty || dirtyParts > 0;

  const lastKey = useRef(scrollKey);
  useEffect(() => {
    if (Object.is(lastKey.current, scrollKey)) return;
    lastKey.current = scrollKey;
    own.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey, own]);

  const shown = useRef(false);
  const showing = useCallback((now: boolean) => {
    if (shown.current === now) return;
    shown.current = now;
    sheetsShown.set(sheetsShown.get() + (now ? 1 : -1));
  }, []);
  useEffect(() => () => showing(false), [showing]);

  useEffect(() => {
    if (open === up.current) return;
    up.current = open;
    if (open) {
      showing(true);
      void sheet.current?.present();
    } else void sheet.current?.dismiss();
  }, [open, showing]);

  const leave = async () => {
    if (!guarded || (await confirm({ title: 'Descartar alterações?', message: 'O que você mudou não será salvo.', confirm: 'Descartar', cancel: 'Continuar', destructive: true }))) onClose();
  };

  const header = hideTitle ? null : (
    <View className="min-h-14 flex-row items-center gap-3 px-4 pt-2">
      {cancel ? (
        <View className="flex-1 items-start">
          <Press feedback="none" label="Cancelar" onPress={() => void leave()} className="-ml-3 h-8 justify-center px-3">
            <Text className="text-subhead text-accent-text">Cancelar</Text>
          </Press>
        </View>
      ) : null}
      <View className={`min-w-0 ${cancel ? 'items-center' : 'flex-1'}`}>
        <Text heading="heading" numberOfLines={1} maxFontSizeMultiplier={1.15} className="text-headline">
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} className="text-footnote text-label-2">
            {description}
          </Text>
        ) : null}
      </View>
      {cancel ? <View className="flex-1 items-end">{trailing}</View> : trailing}
      {!cancel ? <IconButton icon="x" label="Fechar" size="sm" onPress={() => void leave()} /> : null}
    </View>
  );

  const inside = (node: ReactNode, style = plain) => (
    <InSheet value={true}>
      <ScreenScroll value={scroll ? own : null}>
        <DirtyReport value={report}>
          <GestureHandlerRootView style={style}>{node}</GestureHandlerRootView>
        </DirtyReport>
      </ScreenScroll>
    </InSheet>
  );

  return (
    <TrueSheet
      ref={sheet}
      detents={[...DETENTS[size]]}
      cornerRadius={radius}
      backgroundColor={bg}
      dimColor="#000000"
      dimOpacity={dark ? 0.5 : 0.28}
      grabberOptions={{ width: 36, height: 6, topMargin: 8, color: grabber, adaptive: false }}
      accessibilityOptions={{ paneTitle: title, grabberLabel: 'Puxador' }}
      dismissible={!guarded}
      draggable={draggable}
      onDismissAttempt={() => void leave()}
      onDidDismiss={() => {
        showing(false);
        if (up.current) {
          up.current = false;
          onClose();
        }
        onClosed?.();
      }}
      scrollableRef={(scroll ? own : undefined) as never}
      scrollableOptions={KEYBOARD}
      header={header ? (inside(header) as never) : undefined}
      footer={footer ? (inside(<View className="bg-sheet px-4 pb-4 pt-3">{footer}</View>) as never) : undefined}
      footerStyle={{ backgroundColor: bg }}
      style={size === 'auto' ? undefined : fill}
    >
      {inside(
        scroll ? (
          <Animated.ScrollView ref={own} nestedScrollEnabled keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={footer ? styles.body : styles.bodyEnd}>
            {children}
          </Animated.ScrollView>
        ) : (
          children
        ),
        size === 'auto' ? grow : fill,
      )}
    </TrueSheet>
  );
}

const KEYBOARD = { keyboardScrollOffset: 6 * REM };
const plain = {};
const fill = { flex: 1 } as const;
const grow = { flexShrink: 1 } as const;
const styles = StyleSheet.create({ body: { paddingHorizontal: 16 }, bodyEnd: { paddingHorizontal: 16, paddingBottom: 20 } });
