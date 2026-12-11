import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useRadius } from '@/theme';
import { cssBorder, useFill, useThemeTokens, type CssBorder } from '@/theme/surfaces';

export interface CardRowLook {
  color: string | undefined;
  radius: number;
  edge: CssBorder | undefined;
}

export function useCardRowLook(): CardRowLook {
  const token = useThemeTokens();
  const fill = useFill('surface-card');
  const radius = useRadius('card');
  return { color: typeof fill === 'string' ? fill : undefined, radius, edge: cssBorder(token('main-card-border')) };
}

export type RowSeparator = 'inset' | 'full' | 'none';

function rowStyle({ color, radius, edge }: CardRowLook, first: boolean, last: boolean): ViewStyle {
  const width = edge?.width ?? 0;
  return {
    overflow: 'hidden',
    backgroundColor: color,
    borderTopLeftRadius: first ? radius : 0,
    borderTopRightRadius: first ? radius : 0,
    borderBottomLeftRadius: last ? radius : 0,
    borderBottomRightRadius: last ? radius : 0,
    borderColor: edge?.color,
    borderLeftWidth: width,
    borderRightWidth: width,
    borderTopWidth: first ? width : 0,
    borderBottomWidth: last ? width : 0,
  };
}

export function CardRow({ look, first, last, separator = 'inset', children }: { look: CardRowLook; first: boolean; last: boolean; separator?: RowSeparator; children: ReactNode }) {
  return (
    <View className={look.color ? undefined : 'bg-surface-card'} style={rowStyle(look, first, last)}>
      {!first && separator !== 'none' ? <View className={separator === 'inset' ? 'ml-4 h-hairline bg-separator' : 'h-hairline bg-separator'} /> : null}
      {children}
    </View>
  );
}

export function cardEdges<T>(items: readonly T[]): Array<{ item: T; first: boolean; last: boolean }> {
  return items.map((item, index) => ({ item, first: index === 0, last: index === items.length - 1 }));
}
