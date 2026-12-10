import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';
import { usePref } from '@/lib/prefs';

const REDUCE_MOTION_KEY = 'clube-do-jogo:reduce-motion';

export const useReduceMotion = () => usePref<boolean>(REDUCE_MOTION_KEY, false);

export function MotionConfig() {
  const [reduce] = useReduceMotion();
  return <ReducedMotionConfig mode={reduce ? ReduceMotion.Always : ReduceMotion.System} />;
}
