import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { decorPanel, pressedStyle, radii, spacing, themedStyles, useNativeTheme } from '@/theme';
import { tabBarSpace } from './tab-bar-core';

const VISIBLE_MS = 6000;

export interface SnackbarMessage {
  text: string;
  action?: { label: string; onPress: () => void };
}

export function Snackbar({ message, onClose, bottom }: { message: SnackbarMessage; onClose: () => void; bottom?: number }) {
  const styles = useStyles();
  const { reduceMotion } = useNativeTheme();
  const insets = useSafeAreaInsets();
  const { text, action } = message;

  useEffect(() => {
    const timer = setTimeout(onClose, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message, onClose]);

  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: bottom ?? tabBarSpace(insets.bottom) + spacing.md }]}>
      <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(180)} style={styles.bar}>
        <Text style={styles.text} numberOfLines={3} accessibilityRole="alert" accessibilityLiveRegion="polite">{text}</Text>
        {action ? (
          <Pressable
            onPress={() => {
              onClose();
              action.onPress();
            }}
            accessibilityRole="button"
            style={pressedStyle(styles.action)}
          >
            <Text style={styles.actionLabel}>{action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  dock: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center' },
  bar: {
    width: '100%',
    maxWidth: 420,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
    ...decorPanel(decor, 'dialog'),
  },
  text: { flex: 1, paddingVertical: spacing.sm, fontSize: 14, fontWeight: '600', color: colors.foreground },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  actionLabel: { fontSize: 14, fontWeight: '800', color: colors.violet300 },
}));
