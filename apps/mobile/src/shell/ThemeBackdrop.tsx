import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { usePathname } from 'expo-router';
import { SvgXml } from 'react-native-svg';
import { useColor } from '@/theme';
import { cssPixels, ThemeSection, useThemeShape } from '@/theme/surfaces';
import { themePatterns, type ThemePatternImage } from '@/theme/theme-patterns.generated';
import { Paint } from '@/ui/paint';
import { sectionOfPath } from './sections';
import { GroveScene, HearthScene } from './scenes';

export function SectionScope({ children }: { children: ReactNode }) {
  return <ThemeSection value={sectionOfPath(usePathname())}>{children}</ThemeSection>;
}

function patternXml(image: ThemePatternImage, size: string): string | null {
  const tile = themePatterns[image];
  const [width, height] = size.split(' ').map(cssPixels);
  if (!width || !height) return null;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">',
    `<defs>${tile.defs}<pattern id="tile" patternUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" viewBox="${tile.viewBox}">${tile.body}</pattern></defs>`,
    '<rect width="100%" height="100%" fill="url(#tile)"/>',
    '</svg>',
  ].join('');
}

export function ThemeBackdrop({ live }: { live: boolean }) {
  const shape = useThemeShape();
  const bg = useColor('bg');
  const { image, size, opacity } = shape.pattern;
  const xml = image && image in themePatterns && opacity > 0 ? patternXml(image as ThemePatternImage, size) : null;
  const ambient = shape.paints['theme-ambient'];
  const screen = useWindowDimensions();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>
      {shape.scene === 'luminous-grove' ? <GroveScene live={live} /> : null}
      {shape.scene === 'cosmic-campfire' ? <HearthScene live={live} /> : null}
      {xml ? (
        <View style={[StyleSheet.absoluteFill, { opacity }]}>
          <SvgXml xml={xml} width="100%" height="100%" />
        </View>
      ) : null}
      {ambient && !shape.scene ? <Paint fill={ambient} size={{ width: screen.width, height: screen.height }} /> : null}
    </View>
  );
}
