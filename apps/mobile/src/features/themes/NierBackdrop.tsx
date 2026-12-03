import { Image, StyleSheet, View } from 'react-native';
import { themeImages } from './assets';

export function NierBackdrop() {
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image source={themeImages.retroTechGrid} resizeMode="repeat" style={styles.grid} />
      <View style={styles.ambient} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  ambient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 320,
    experimental_backgroundImage: 'linear-gradient(180deg, rgba(244, 239, 216, 0.38), rgba(244, 239, 216, 0) 38%)',
  },
});
