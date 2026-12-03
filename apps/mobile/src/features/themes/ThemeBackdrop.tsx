import { StyleSheet, View } from 'react-native';
import { backdropScrimImage } from '@/theme/backdrop';
import { themedStyles, useNativeTheme } from '@/theme';
import { CosmicScene } from './scenes/CosmicScene';
import { CrossingScene } from './scenes/CrossingScene';
import { OriScene } from './scenes/OriScene';

export function ThemeBackdrop() {
  const { scene } = useNativeTheme();
  const styles = useStyles();

  if (scene === 'none') return null;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {scene === 'crossing' ? <CrossingScene live={false} /> : null}
      {scene === 'ori' ? <OriScene live={false} /> : null}
      {scene === 'cosmic' ? <CosmicScene live={false} /> : null}
      <View style={styles.scrim} />
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  scrim: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: backdropScrimImage(colors.background),
  },
}));
