import { useEffect } from 'react';
import { Keyboard, Platform } from 'react-native';
import {
  Easing,
  KeyboardState,
  useAnimatedKeyboard,
  useSharedValue,
  withTiming,
  type AnimatedKeyboardInfo,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export { KeyboardState };
export type KeyboardInfo = AnimatedKeyboardInfo;

const KEYBOARD_TIMING = { duration: 250, easing: Easing.bezier(0.2, 0, 0, 1) } as const;

function useKeyboardEvents(): KeyboardInfo {
  const navigationBar = useSafeAreaInsets().bottom;
  const height = useSharedValue(0);
  const state = useSharedValue<KeyboardState>(KeyboardState.UNKNOWN);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', event => {
      state.set(KeyboardState.OPENING);
      height.set(withTiming(event.endCoordinates.height + navigationBar, KEYBOARD_TIMING, finished => {
        if (finished) state.set(KeyboardState.OPEN);
      }));
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      state.set(KeyboardState.CLOSING);
      height.set(withTiming(0, KEYBOARD_TIMING, finished => {
        if (finished) state.set(KeyboardState.CLOSED);
      }));
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [height, navigationBar, state]);
  return { height, state };
}

export function useKeyboardHeight(): KeyboardInfo {
  return useAnimatedKeyboard();
}

export const useModalKeyboardHeight: () => KeyboardInfo = Platform.OS === 'android' ? useKeyboardEvents : useAnimatedKeyboard;
