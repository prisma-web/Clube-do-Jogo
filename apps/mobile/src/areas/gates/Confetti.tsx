import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useReduceMotion } from '@/lib/motion';
import { useColors } from '@/theme';

const PIECES = [
  { x: '8%', delay: 0, tone: 0 },
  { x: '18%', delay: 180, tone: 1 },
  { x: '31%', delay: 80, tone: 0 },
  { x: '45%', delay: 280, tone: 1 },
  { x: '59%', delay: 120, tone: 0 },
  { x: '72%', delay: 340, tone: 1 },
  { x: '84%', delay: 50, tone: 0 },
  { x: '93%', delay: 240, tone: 1 },
] as const;

const FALLS = 3;
const REST_MS = 800;

function Piece({ index, color }: { index: number; color: string }) {
  const { x, delay } = PIECES[index];
  const duration = 2400 + (index % 3) * 300;
  const turn = 260 + index * 34;
  const progress = useSharedValue(0);
  useEffect(() => {
    const fall = withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration, easing: Easing.bezier(0, 0, 0.58, 1) }), withDelay(REST_MS, withTiming(1, { duration: 0 })));
    progress.set(withDelay(delay, withRepeat(fall, FALLS)));
  }, [delay, duration, progress]);
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [0, 0.33, 0.67, 1], [0, 1, 1, 0]),
      transform: [{ translateY: -12 + p * 172 }, { rotate: `${p * turn}deg` }],
    };
  });
  return <Animated.View style={[styles.piece, { left: x, backgroundColor: color }, style]} />;
}

export function Confetti() {
  const colors = useColors(['accent', 'sys-yellow'] as const);
  const systemStill = useReducedMotion();
  const [appStill] = useReduceMotion();
  if (systemStill || appStill) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.field}>
      {PIECES.map((piece, index) => (
        <Piece key={piece.x} index={index} color={colors[piece.tone]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { position: 'absolute', left: -16, right: -16, top: 0, height: 187, overflow: 'hidden' },
  piece: { position: 'absolute', top: -12, width: 6, height: 13, borderRadius: 3 },
});
