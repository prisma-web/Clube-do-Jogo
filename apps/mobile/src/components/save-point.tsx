import { useEffect } from 'react';
import { View } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { SAVE_POINT_MS, SAVE_POINT_REDUCED_MS } from '@clube-do-jogo/domain';
import { easeOutSoft } from '@/theme/motion';
import { Icon } from '@/ui/base';
import { useColor } from '@/theme';
import { useCalm } from '@/ui/feedback';
import { TrackFill } from '@/ui/track-fill';

export const useSavePointMs = () => (useCalm() ? SAVE_POINT_REDUCED_MS : SAVE_POINT_MS);

export function SavePoint({ primary }: { primary: boolean }) {
  const calm = useCalm();
  const ink = useColor(primary ? 'accent-fg' : 'label');
  const filled = useSharedValue(calm ? 1 : 0);
  useEffect(() => {
    if (!calm) filled.set(withTiming(1, { duration: SAVE_POINT_MS * 0.8, easing: easeOutSoft }));
  }, [calm, filled]);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="items-center gap-1">
      <Icon name="save" size={18} color={ink} />
      <TrackFill ratio={filled} className="h-1 w-14 rounded-full bg-fill-2" fillClassName={`rounded-full ${primary ? 'bg-accent-fg' : 'bg-accent'}`} />
    </View>
  );
}
