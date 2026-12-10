import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Text } from '@/ui/base';
import { GLARE, type NativeLayer } from './paint';

export const CARD_RATIO = 88 / 63;
export const CARD_EDGE = 1.5;
const HOT_DAMPING = 0.6;

export interface CardTilt {
  nx: SharedValue<number>;
  ny: SharedValue<number>;
}

export const cardRadius = (width: number) => width * 0.046;

export function tiltMagnitude(nx: number, ny: number): number {
  'worklet';
  return Math.min(1, Math.hypot(nx, ny) * 1.25);
}

function imageStyle(images: NativeLayer['images']): ViewStyle {
  const sized = images.some((entry) => entry.size);
  return {
    experimental_backgroundImage: images.map((entry) => entry.image).join(', '),
    experimental_backgroundSize: sized ? images.map((entry) => entry.size ?? '100% 100%').join(', ') : undefined,
  } as ViewStyle;
}

function LayerPaint({ layer }: { layer: NativeLayer }) {
  if (!layer.paintBlend) return <View style={[StyleSheet.absoluteFill, imageStyle(layer.images)]} />;
  return (
    <View style={[StyleSheet.absoluteFill, { isolation: 'isolate' }]}>
      {layer.images.map((entry, index) => (
        <View key={index} style={[StyleSheet.absoluteFill, imageStyle([entry]), index > 0 ? { mixBlendMode: layer.paintBlend } : null]} />
      ))}
    </View>
  );
}

export function FoilLayer({ layer, width, height, tilt, hot = false, offsetX = 0, offsetY = 0 }: {
  layer: NativeLayer;
  width: number;
  height: number;
  tilt: CardTilt | null;
  hot?: boolean;
  offsetX?: number;
  offsetY?: number;
}) {
  const nx = tilt?.nx;
  const ny = tilt?.ny;
  const damping = hot ? HOT_DAMPING : 1;
  const motion = useAnimatedStyle(() => {
    if (!nx || !ny) return { opacity: layer.o0 * damping, transform: [{ translateX: 0 }, { translateY: 0 }] };
    const x = nx.get();
    const y = ny.get();
    return {
      opacity: (layer.o0 + (layer.o1 - layer.o0) * tiltMagnitude(x, y)) * damping,
      transform: [{ translateX: (layer.mx / 100) * width * 2 * x }, { translateY: (layer.my / 100) * height * 2 * y }],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: -width / 2 - offsetX, top: -height / 2 - offsetY, width: width * 2, height: height * 2, mixBlendMode: layer.blend }, motion]}
    >
      <LayerPaint layer={layer} />
    </Animated.View>
  );
}

export function FoilStack({ layers, width, height, tilt, hotFirst = true }: { layers: readonly NativeLayer[]; width: number; height: number; tilt: CardTilt | null; hotFirst?: boolean }) {
  return layers.map((layer, index) => <FoilLayer key={index} layer={layer} width={width} height={height} tilt={tilt} hot={hotFirst && index === 0} />);
}

export function Glare({ width, height, tilt }: { width: number; height: number; tilt: CardTilt | null }) {
  return <FoilStack layers={GLARE} width={width} height={height} tilt={tilt} hotFirst={false} />;
}

export function CardShell({ width, height, edge, tilt, children }: { width: number; height: number; edge: NativeLayer; tilt: CardTilt | null; children: ReactNode }) {
  const radius = cardRadius(width);
  return (
    <View style={[styles.shell, { width, height, borderRadius: radius }]}>
      <View style={[StyleSheet.absoluteFill, styles.ring, { borderRadius: radius }]}>
        <FoilLayer layer={edge} width={width} height={height} tilt={tilt} />
      </View>
      <View style={[styles.face, { borderRadius: radius - CARD_EDGE }]}>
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
  face: { position: 'absolute', left: CARD_EDGE, top: CARD_EDGE, right: CARD_EDGE, bottom: CARD_EDGE, overflow: 'hidden', backgroundColor: '#0c0c11', isolation: 'isolate' },
  rim: { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.16)' },
  copy: { position: 'absolute' },
});
