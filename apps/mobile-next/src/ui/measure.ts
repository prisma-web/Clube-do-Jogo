import { useRef, type ComponentRef } from 'react';
import type { View } from 'react-native';
import type { Frame } from './hold-press';

export function useFrame() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const frame = useRef<Frame | null>(null);
  const measure = () => ref.current?.measureInWindow((x, y, width, height) => (frame.current = { x, y, width, height }));
  return { ref, measure, onLayout: measure, get: () => frame.current };
}
