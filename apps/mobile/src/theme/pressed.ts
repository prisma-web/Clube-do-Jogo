import type { PressableStateCallbackType, StyleProp, ViewStyle } from 'react-native';

export const PRESSED_OPACITY = 0.8;

const pressedLook: ViewStyle = { opacity: PRESSED_OPACITY };

export function pressedStyle(...styles: StyleProp<ViewStyle>[]) {
  return ({ pressed }: PressableStateCallbackType): StyleProp<ViewStyle> => [...styles, pressed && pressedLook];
}
