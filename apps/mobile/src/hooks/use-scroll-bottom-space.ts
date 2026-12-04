import { createContext, useContext } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tabBarSpace } from '@/components/tab-bar-core';
import { spacing } from '@/theme';

export const UnderTabBarContext = createContext(false);

export function useScrollBottomSpace(): number {
  const { bottom } = useSafeAreaInsets();
  return useContext(UnderTabBarContext) ? tabBarSpace(bottom) + spacing.xxxl : spacing.xxxl * 2;
}
