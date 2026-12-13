import { View } from 'react-native';
import { calendarTile } from '@clube-do-jogo/domain/when';
import { Text } from './base';

export function DateTile({ date, small }: { date: string | null; small?: boolean }) {
  const tile = date ? calendarTile(date) : null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`${small ? 'min-h-11 min-w-11' : 'min-h-12 min-w-12'} shrink-0 items-center justify-center rounded-control px-1.5 py-1 ${tile ? 'bg-fill-3' : 'border-[1.5px] border-separator'}`}>
      {tile ? (
        <>
          <Text className="text-[0.625rem] font-semibold leading-3 text-accent-text">{tile.month}</Text>
          <Text className="tabular text-[1.0625rem] font-semibold leading-5 text-label">{String(tile.day)}</Text>
        </>
      ) : (
        <Text className="text-title3 text-label-3">?</Text>
      )}
    </View>
  );
}
