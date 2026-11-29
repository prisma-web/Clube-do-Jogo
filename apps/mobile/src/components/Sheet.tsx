import { useEffect, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useUiSignal } from '@/features/themes/scene-context';
import { decorPanel, radii, spacing, themedStyles, typography, useNativeTheme } from '@/theme';

export function Sheet({ visible, title, onClose, onBack, children, avoidKeyboard = false }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
  avoidKeyboard?: boolean;
}) {
  const theme = useNativeTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const playSignal = useUiSignal();
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (wasVisible.current === visible) return;
    wasVisible.current = visible;
    playSignal(visible ? 'open' : 'close');
  }, [playSignal, visible]);
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onBack ?? onClose}>
      <GestureHandlerRootView style={styles.keyboardAvoider}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          enabled={avoidKeyboard}
          style={styles.keyboardAvoider}
        >
          <View style={[styles.backdrop, theme.isLight && styles.backdropLight]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
            <View style={[styles.sheet, { paddingBottom: Math.max(spacing.xxl, insets.bottom + spacing.sm) }]}>
              <View style={styles.header}>
                {onBack ? (
                  <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12}>
                    <Ionicons name="chevron-back" size={22} color={theme.colors.zinc400} />
                  </Pressable>
                ) : null}
                <Text style={styles.title} accessibilityRole="header">{title}</Text>
                <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12}>
                  <Ionicons name="close" size={22} color={theme.colors.zinc400} />
                </Pressable>
              </View>
              {children}
            </View>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  backdropLight: { backgroundColor: 'rgba(24,24,27,0.35)' },
  keyboardAvoider: { flex: 1 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    maxHeight: '85%',
    overflow: 'hidden',
    ...(decor && { ...decorPanel(decor, 'dialog'), borderLeftWidth: decor.dialogAccentWidth, borderLeftColor: decor.ink }),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    ...(decor && { backgroundColor: decor.panelDeep }),
  },
  title: { ...typography.h3, color: colors.foreground, flex: 1 },
}));
