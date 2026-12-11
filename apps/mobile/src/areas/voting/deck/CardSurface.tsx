import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text } from '@/ui/base';
import { CARD_EDGE, cardRadius } from './geometry';
import type { NativeLayer } from './paint';

function imageStyle(images: NativeLayer['images']): ViewStyle {
  const sized = images.some((entry) => entry.size);
  return {
    experimental_backgroundImage: images.map((entry) => entry.image).join(', '),
    experimental_backgroundSize: sized ? images.map((entry) => entry.size ?? '100% 100%').join(', ') : undefined,
  } as ViewStyle;
}

function StillLayer({ layer, width, height }: { layer: NativeLayer; width: number; height: number }) {
  return <View pointerEvents="none" style={[{ position: 'absolute', left: -width / 2, top: -height / 2, width: width * 2, height: height * 2, opacity: layer.o0, mixBlendMode: layer.blend }, imageStyle(layer.images)]} />;
}

export function CardShell({ width, height, edge, rim = true, children }: { width: number; height: number; edge: NativeLayer | null; rim?: boolean; children: ReactNode }) {
  const radius = cardRadius(width);
  return (
    <View style={[styles.shell, { width, height, borderRadius: radius }]}>
      <View style={[StyleSheet.absoluteFill, styles.ring, { borderRadius: radius }]}>{edge ? <StillLayer layer={edge} width={width} height={height} /> : null}</View>
      <View style={[styles.face, { borderRadius: radius - CARD_EDGE }]}>
        {children}
        {rim ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: radius - CARD_EDGE }]} /> : null}
      </View>
    </View>
  );
}

export function CardGlass({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const radius = cardRadius(width);
  return (
    <View style={{ width, height }}>
      <View style={[styles.glass, { borderRadius: radius - CARD_EDGE }]}>
        {children}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: radius - CARD_EDGE }]} />
      </View>
    </View>
  );
}

const OUTLINE = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]] as const;
const INK = '#07070d';
const DROP = '#06060b';

export function Lettered({ children, size, leading = 1.25, style, numberOfLines, color = '#ffffff', outline = 0.07, align }: {
  children: string;
  size: number;
  leading?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  color?: string;
  outline?: number;
  align?: TextStyle['textAlign'];
}) {
  const d = outline === 0 ? 0 : Math.max(0.6, size * outline);
  const base = [{ fontSize: size, lineHeight: size * leading, letterSpacing: 0, textAlign: align }, style];
  if (outline === 0)
    return (
      <Text numberOfLines={numberOfLines} maxFontSizeMultiplier={1} style={[base, { color, textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: size * 0.1 }, textShadowRadius: size * 0.3 }]}>
        {children}
      </Text>
    );
  return (
    <View>
      <Text aria-hidden numberOfLines={numberOfLines} maxFontSizeMultiplier={1} style={[base, styles.copy, { color: DROP, top: size * 0.075 + d * 0.5, left: 0, right: 0, textShadowColor: 'rgba(0,0,0,0.62)', textShadowOffset: { width: 0, height: size * 0.08 }, textShadowRadius: size * 0.4 }]}>
        {children}
      </Text>
      {OUTLINE.map(([x, y]) => (
        <Text key={`${x}:${y}`} aria-hidden numberOfLines={numberOfLines} maxFontSizeMultiplier={1} style={[base, styles.copy, { color: INK, left: x * d, right: -x * d, top: y * d }]}>
          {children}
        </Text>
      ))}
      <Text numberOfLines={numberOfLines} maxFontSizeMultiplier={1} style={[base, { color }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { boxShadow: '0 9px 24px -7px rgba(0,0,0,0.75), 0 2px 5px rgba(0,0,0,0.45)' },
  ring: { overflow: 'hidden', backgroundColor: '#8d929c' },
  face: { position: 'absolute', left: CARD_EDGE, top: CARD_EDGE, right: CARD_EDGE, bottom: CARD_EDGE, overflow: 'hidden', backgroundColor: '#0c0c11' },
  glass: { position: 'absolute', left: CARD_EDGE, top: CARD_EDGE, right: CARD_EDGE, bottom: CARD_EDGE, overflow: 'hidden' },
  rim: { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.16)' },
  copy: { position: 'absolute' },
});
