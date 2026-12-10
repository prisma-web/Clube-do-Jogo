import { createContext } from 'react';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBarVisible } from './route';

export const BAR = 52;
export const BAR_GAP = 8;
export const BAR_MAX_WIDTH = 340;

export const InTabs = createContext(false);

export function useTyping(): boolean {
  return useKeyboardState((s) => s.isVisible);
}

export function useBarSpace(): number {
  const { bottom } = useSafeAreaInsets();
  return bottom + BAR + BAR_GAP;
}

export function useBottomRoom(): number {
  const { bottom } = useSafeAreaInsets();
  const bar = useBarSpace();
  return (useBarVisible() ? bar : bottom) + 32;
}
