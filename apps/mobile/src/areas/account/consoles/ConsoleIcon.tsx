import Svg, { Path } from 'react-native-svg';
import { consoleIcon } from '@clube-do-jogo/domain';
import { useTint } from '@/theme';
import { bounded, FEW_MAX } from '@/ui/bounded';

export interface ConsolePlatform {
  igdb_platform_id?: number | null;
  name?: string | null;
}

export function ConsoleIcon({ platform, size = 24, color = 'label' }: { platform: ConsolePlatform; size?: number; color?: string }) {
  const icon = consoleIcon(platform);
  const fill = useTint(color);
  return (
    <Svg width={size} height={size} viewBox={icon.viewBox} fill={fill} accessible={false} importantForAccessibility="no-hide-descendants">
      {bounded(icon.paths, FEW_MAX).map((path, index) => (
        <Path key={index} d={path.d} fillRule={path.evenOdd ? 'evenodd' : undefined} clipRule={path.evenOdd ? 'evenodd' : undefined} />
      ))}
    </Svg>
  );
}
