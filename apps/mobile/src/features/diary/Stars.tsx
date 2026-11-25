import { useLayoutEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatStarsNumber, starParts } from '@clube-do-jogo/domain';
import { spacing, themedStyles, useThemeColors } from '@/theme';

/** Five stars for a half-star rating (1–10). Nothing for no rating. */
export function Stars({ rating, size = 13, color }: { rating: number | null | undefined; size?: number; color?: string }) {
  const colors = useThemeColors();
  if (!rating) return null;
  const { full, half } = starParts(rating);
  const tint = color || colors.amber400;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}
      accessible
      accessibilityLabel={`${formatStarsNumber(rating)} de 5 estrelas`}
    >
      {Array.from({ length: full }, (_, index) => <Ionicons key={index} name="star" size={size} color={tint} />)}
      {half ? <Ionicons name="star-half" size={size} color={tint} /> : null}
    </View>
  );
}

/**
 * Half-star input: tap a star's left half for ½, its right half for a whole star, or slide the finger
 * across the row. Tapping the current value again clears it. Accessible as an adjustable control.
 */
export function StarRatingInput({ value, onChange, size = 34, label = 'Nota' }: {
  value: number | null;
  onChange: (value: number | null) => void;
  size?: number;
  label?: string;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const width = useRef(0);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const current = dragValue ?? value;
  const latest = useRef({ value, onChange });
  useLayoutEffect(() => {
    latest.current = { value, onChange };
  });

  const valueAt = (x: number) => {
    if (!width.current) return null;
    const step = width.current / 10;
    return Math.max(1, Math.min(10, Math.ceil(Math.max(0.01, x) / step)));
  };

  // eslint-disable-next-line react-hooks/refs -- the handlers read the refs only during a gesture, never while rendering
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: event => {
      moved.current = false;
      start.current = valueAt(event.nativeEvent.locationX);
      setDragValue(start.current);
    },
    onPanResponderMove: (event, gesture) => {
      if (Math.abs(gesture.dx) > 6) moved.current = true;
      setDragValue(valueAt(event.nativeEvent.locationX));
    },
    onPanResponderRelease: event => {
      const next = valueAt(event.nativeEvent.locationX);
      setDragValue(null);
      const { value: previous, onChange: change } = latest.current;
      if (next === null) return;
      change(!moved.current && next === previous ? null : next);
    },
    onPanResponderTerminate: () => setDragValue(null),
  }));

  const { full, half } = starParts(current);
  return (
    <View style={styles.row}>
      <View
        {...responder.panHandlers}
        onLayout={(event: LayoutChangeEvent) => { width.current = event.nativeEvent.layout.width; }}
        style={styles.stars}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: current ? `${formatStarsNumber(current)} de 5 estrelas` : 'Sem nota' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={event => {
          const base = value ?? 0;
          if (event.nativeEvent.actionName === 'increment') onChange(Math.min(10, base + 1));
          if (event.nativeEvent.actionName === 'decrement') onChange(base - 1 >= 1 ? base - 1 : null);
        }}
      >
        {Array.from({ length: 5 }, (_, index) => {
          const name = index < full ? 'star' : index === full && half ? 'star-half' : 'star-outline';
          return (
            <View key={index} pointerEvents="none" style={{ width: size + 6, alignItems: 'center' }}>
              <Ionicons name={name} size={size} color={name === 'star-outline' ? colors.zinc600 : colors.amber400} />
            </View>
          );
        })}
      </View>
      <Text style={styles.value}>{current ? formatStarsNumber(current) : '–'}</Text>
      {value ? (
        <Pressable onPress={() => onChange(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Limpar nota">
          <Ionicons name="close-circle" size={18} color={colors.zinc500} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stars: { flexDirection: 'row', paddingVertical: spacing.xs },
  value: { minWidth: 28, fontSize: 14, fontWeight: '800', color: colors.zinc300, fontVariant: ['tabular-nums'] },
}));
