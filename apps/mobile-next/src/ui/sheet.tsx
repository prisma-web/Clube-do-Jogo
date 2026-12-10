import { createContext, use, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useColor, useDark, useRadius } from '@/theme';
import { MAX_FONT_SCALE, Press, Text } from './base';
import { IconButton } from './button';
import { confirm } from './overlayStore';

export const InSheet = createContext(false);
export const useInSheet = () => use(InSheet);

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
  children: ReactNode;
  onClosed?: () => void;
}

const DETENTS = { auto: ['auto'], half: [0.55, 1], full: [1] } as const;

export function Sheet({ open, onClose, title, description, hideTitle, trailing, footer, dirty = false, cancel, size = 'auto', scroll = true, children, onClosed }: SheetProps) {
  const sheet = useRef<TrueSheet>(null);
  const up = useRef(false);
  const own = useRef<ComponentRef<typeof ScrollView>>(null);
  const bg = useColor('sheet');
  const grabber = useColor('fill');
  const dark = useDark();
  const radius = useRadius('sheet');

  useEffect(() => {
    if (open === up.current) return;
    up.current = open;
    if (open) void sheet.current?.present();
    else void sheet.current?.dismiss();
  }, [open]);

  const leave = async () => {
    if (!dirty || (await confirm({ title: 'Descartar alterações?', message: 'O que você mudou não será salvo.', confirm: 'Descartar', cancel: 'Continuar', destructive: true }))) onClose();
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
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.15} className="text-headline">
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
      <GestureHandlerRootView style={style}>{node}</GestureHandlerRootView>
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
      dismissible={!dirty}
      onDismissAttempt={() => void leave()}
      onDidDismiss={() => {
        if (up.current) {
          up.current = false;
          onClose();
        }
        onClosed?.();
      }}
      scrollableRef={(scroll ? own : undefined) as never}
      header={header ? (inside(header) as never) : undefined}
      footer={footer ? (inside(<View className="bg-sheet px-4 pb-4 pt-3">{footer}</View>) as never) : undefined}
      footerStyle={{ backgroundColor: bg }}
      style={size === 'auto' ? undefined : fill}
    >
      {inside(
        scroll ? (
          <ScrollView ref={own} nestedScrollEnabled keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={footer ? styles.body : styles.bodyEnd}>
            {children}
          </ScrollView>
        ) : (
          children
        ),
        size === 'auto' ? grow : fill,
      )}
    </TrueSheet>
  );
}

const plain = {};
const fill = { flex: 1 } as const;
const grow = { flexShrink: 1 } as const;
const styles = StyleSheet.create({ body: { paddingHorizontal: 16 }, bodyEnd: { paddingHorizontal: 16, paddingBottom: 20 } });
