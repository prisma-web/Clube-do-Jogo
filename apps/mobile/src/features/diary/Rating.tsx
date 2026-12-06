import { useLayoutEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatRating, logRatingFromTenPoint, spokenRating, starParts } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

const STEPS = 10;

export function Stars({ rating, size = 13 }: { rating: number | null | undefined; size?: number }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [scale] = useRatingScale();
  const value = logRatingFromTenPoint(rating);
  if (!value) return null;
  const { full, half } = starParts(value);
  return (
    <View style={styles.marks} accessible accessibilityLabel={spokenRating(value, scale)}>
      {scale === 10 ? (
        <>
          <Ionicons name="star" size={size} color={colors.amber400} />
          <Text style={[styles.number, { fontSize: size }]}>{formatRating(value, scale)}</Text>
        </>
      ) : (
        <>
          {Array.from({ length: full }, (_, index) => <Ionicons key={index} name="star" size={size} color={colors.amber400} />)}
          {half ? <Ionicons name="star-half" size={size} color={colors.amber400} /> : null}
        </>
      )}
    </View>
  );
}

export function RatingInput({ value, onChange, label, compact = false }: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  compact?: boolean;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [scale] = useRatingScale();
  const width = useRef(0);
  const moved = useRef(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const current = dragValue ?? value;
  const latest = useRef({ value, onChange });
  useLayoutEffect(() => {
    latest.current = { value, onChange };
  });

  const valueAt = (x: number) => (width.current ? Math.max(1, Math.min(STEPS, Math.ceil((x / width.current) * STEPS))) : null);

  // eslint-disable-next-line react-hooks/refs -- the handlers read the refs only during a gesture, never while rendering
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: event => {
      moved.current = false;
      setDragValue(valueAt(event.nativeEvent.locationX));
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
  const starSize = compact ? 20 : 34;
  return (
    <View style={styles.row}>
      <View
        {...responder.panHandlers}
        onLayout={(event: LayoutChangeEvent) => { width.current = event.nativeEvent.layout.width; }}
        style={styles.input}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: current ? spokenRating(current, scale) : 'Sem nota' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const next = (value ?? 0) + (nativeEvent.actionName === 'increment' ? 1 : -1);
          onChange(next < 1 ? null : Math.min(STEPS, next));
        }}
      >
        {scale === 10
          ? Array.from({ length: STEPS }, (_, index) => {
              const chosen = current === index + 1;
              return (
                <View key={index} pointerEvents="none" style={[styles.step, compact && styles.stepCompact, chosen && styles.stepChosen]}>
                  <Text style={[styles.stepLabel, compact && styles.stepLabelCompact, chosen && styles.stepLabelChosen]} allowFontScaling={false}>{index + 1}</Text>
                </View>
              );
            })
          : Array.from({ length: 5 }, (_, index) => {
              const name = index < full ? 'star' : index === full && half ? 'star-half' : 'star-outline';
              return (
                <View key={index} pointerEvents="none" style={{ width: starSize + 6, alignItems: 'center' }}>
                  <Ionicons name={name} size={starSize} color={name === 'star-outline' ? colors.zinc600 : colors.amber400} />
                </View>
              );
            })}
      </View>
      {scale === 5 ? <Text style={styles.value}>{current ? formatRating(current, scale) : '–'}</Text> : null}
      <Pressable
        onPress={() => onChange(null)}
        disabled={!value}
        hitSlop={10}
        accessible={Boolean(value)}
        accessibilityRole="button"
        accessibilityLabel={`Limpar: ${label}`}
        style={!value && styles.hidden}
      >
        <Ionicons name="close-circle" size={18} color={colors.zinc500} />
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  marks: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  number: { marginLeft: 2, fontWeight: '800', color: colors.amber300, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  step: { width: 26, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radii.sm },
  stepCompact: { width: 17, height: 28 },
  stepChosen: { backgroundColor: colors.violet600 },
  stepLabel: { fontSize: 16, fontWeight: '700', color: colors.zinc400, fontVariant: ['tabular-nums'] },
  stepLabelCompact: { fontSize: 12 },
  stepLabelChosen: { color: colors.primaryOn },
  value: { minWidth: 28, fontSize: 14, fontWeight: '800', color: colors.zinc300, fontVariant: ['tabular-nums'] },
  hidden: { opacity: 0 },
}));
