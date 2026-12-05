import { Image, StyleSheet, View } from 'react-native';
import { backdropScrimImage } from '@/theme/backdrop';
import { themedStyles, useNativeTheme } from '@/theme';
import { themeImages } from './assets';
import { CosmicScene } from './scenes/CosmicScene';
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
      {scene === 'ori' ? <OriScene live={false} /> : null}
      {scene === 'cosmic' ? <CosmicScene live={false} /> : null}
      {scene === 'crossing'
        ? <Image source={themeImages.islandWaves} resizeMode="repeat" style={styles.pattern} />
        : <View style={styles.scrim} />}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  pattern: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  scrim: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: backdropScrimImage(colors.background),
  },
}));
