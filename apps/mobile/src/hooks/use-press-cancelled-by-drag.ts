import { useMemo, useRef } from 'react';
import type { GestureResponderEvent, GestureResponderHandlers } from 'react-native';
import { isSidewaysDrag } from '@/components/swipe-tabs-core';

export function usePressCancelledByDrag(): GestureResponderHandlers {
  const start = useRef({ x: 0, y: 0 });
  return useMemo(() => ({
    onStartShouldSetResponderCapture: ({ nativeEvent }: GestureResponderEvent) => {
      start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
      return false;
    },
    onMoveShouldSetResponderCapture: ({ nativeEvent }: GestureResponderEvent) =>
      isSidewaysDrag(nativeEvent.pageX - start.current.x, nativeEvent.pageY - start.current.y),
    onShouldBlockNativeResponder: () => false,
  }), []);
}
