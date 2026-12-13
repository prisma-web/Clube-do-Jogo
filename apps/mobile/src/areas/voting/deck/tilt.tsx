import { useEffect } from 'react';
import { SensorType, useAnimatedReaction, useAnimatedSensor, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { DECK_STYLE } from './style';

const GRAVITY = 9.81;

export interface Tilt {
  x: SharedValue<number>;
  y: SharedValue<number>;
}

export function useTiltValues(): Tilt {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  return { x, y };
}

export function tiltStep(out: number, sample: number, base: number, full: number, smoothing: number, deadband: number): number {
  'worklet';
  const target = Math.max(-1, Math.min(1, (sample - base) / full));
  if (Math.abs(target - out) < deadband) return out;
  return out + (target - out) * smoothing;
}

export function TiltSensor({ tilt }: { tilt: Tilt }) {
  const gravity = useAnimatedSensor(SensorType.GRAVITY, { interval: 16 });
  const baseX = useSharedValue(Number.NaN);
  const baseY = useSharedValue(Number.NaN);
  const { x, y } = tilt;
  useAnimatedReaction(
    () => gravity.sensor.value,
    (value) => {
      if (value.x === 0 && value.y === 0 && value.z === 0) return;
      const { range, recenter, smoothing, deadband } = DECK_STYLE.tilt;
      const full = GRAVITY * Math.sin((range * Math.PI) / 180);
      const fromX = Number.isNaN(baseX.get()) ? value.x : baseX.get();
      const fromY = Number.isNaN(baseY.get()) ? value.y : baseY.get();
      baseX.set(fromX + (value.x - fromX) * recenter);
      baseY.set(fromY + (value.y - fromY) * recenter);
      x.set(tiltStep(x.get(), value.x, baseX.get(), full, smoothing, deadband));
      y.set(tiltStep(y.get(), value.y, baseY.get(), full, smoothing, deadband));
    },
  );
  useEffect(
    () => () => {
      x.set(withTiming(0, { duration: 240 }));
      y.set(withTiming(0, { duration: 240 }));
    },
    [x, y],
  );
  return null;
}
