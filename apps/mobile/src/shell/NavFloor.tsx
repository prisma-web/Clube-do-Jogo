import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColor, useDark } from '@/theme';
import { IMMERSIVE } from './route';

export function NavFloor() {
  const { bottom } = useSafeAreaInsets();
  const bg = useColor('bg');
  const dark = useDark();
  const open = IMMERSIVE.has(usePathname());
  return (
    <>
      <NavigationBar style={open || dark ? 'dark' : 'light'} />
      {!open && bottom > 0 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bottom, backgroundColor: bg }} /> : null}
    </>
  );
}
