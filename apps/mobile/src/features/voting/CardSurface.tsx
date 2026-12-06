import { type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Image } from 'expo-image';
import stars from '../../../assets/cards/stars.webp';
import hatchA from '../../../assets/cards/hatch-a.webp';
import hatchB from '../../../assets/cards/hatch-b.webp';
import back from '../../../assets/cards/back.webp';
import gemRimSilver from '../../../assets/cards/gem-rim-silver.webp';
import gemRimGold from '../../../assets/cards/gem-rim-gold.webp';
import gemFill from '../../../assets/cards/gem-fill.webp';
import gemGlow from '../../../assets/cards/gem-glow.webp';
import gemShine from '../../../assets/cards/gem-shine.webp';
import { GLARE, tiltMagnitude, type FoilLayer } from './card-paint';

export const CARD_EDGE = 1.5;
const INK = '#07070d';
const DROP = '#06060b';

export const cardTextures = { stars, hatchA, hatchB, back, gemRimSilver, gemRimGold, gemFill, gemGlow, gemShine } as const;

export interface Tilt {
  nx: SharedValue<number>;
  ny: SharedValue<number>;
}

export function cardRadius(width: number): number {
  return width * 0.046;
}

function LayerPaint({ layer }: { layer: FoilLayer }) {
  if (layer.texture === 'stars') {
    return <Image source={cardTextures.stars} style={StyleSheet.absoluteFill} contentFit="fill" tintColor={layer.tint} transition={0} />;
  }
  if (layer.texture === 'hatch') {
    return (
      <>
        <Image source={cardTextures.hatchA} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} />
        <Image source={cardTextures.hatchB} style={[StyleSheet.absoluteFill, styles.hatchB]} contentFit="fill" tintColor={layer.tint} transition={0} />
      </>
    );
  }
  return null;
}

export function FoilLayerView({ layer, width, height, tilt, offsetX = 0, offsetY = 0 }: {
  layer: FoilLayer;
  width: number;
  height: number;
  tilt: Tilt | null;
  offsetX?: number;
  offsetY?: number;
}) {
  const nx = tilt?.nx;
  const ny = tilt?.ny;
  const motion = useAnimatedStyle(() => {
    const x = nx ? nx.get() : 0;
    const y = ny ? ny.get() : 0;
    return {
      opacity: layer.o0 + (layer.o1 - layer.o0) * tiltMagnitude(x, y),
      transform: [{ translateX: (layer.mx / 100) * width * 2 * x }, { translateY: (layer.my / 100) * height * 2 * y }],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: -width / 2 - offsetX,
          top: -height / 2 - offsetY,
          width: width * 2,
          height: height * 2,
          mixBlendMode: layer.blend,
          experimental_backgroundImage: layer.gradient,
        },
        motion,
      ]}
    >
      <LayerPaint layer={layer} />
    </Animated.View>
  );
}

export function FoilStack({ layers, width, height, tilt }: { layers: readonly FoilLayer[]; width: number; height: number; tilt: Tilt | null }) {
  return layers.map((layer, index) => <FoilLayerView key={index} layer={layer} width={width} height={height} tilt={tilt} />);
}

export function Glare({ width, height, tilt }: { width: number; height: number; tilt: Tilt | null }) {
  return <FoilStack layers={GLARE} width={width} height={height} tilt={tilt} />;
}

export function CardShell({ width, height, edge, tilt, children }: {
  width: number;
  height: number;
  edge: FoilLayer;
  tilt: Tilt | null;
  children: ReactNode;
}) {
  const radius = cardRadius(width);
  return (
    <View style={[styles.shell, { borderRadius: radius }]}>
      <View style={[StyleSheet.absoluteFill, styles.ring, { borderRadius: radius }]}>
        <FoilLayerView layer={edge} width={width} height={height} tilt={tilt} />
      </View>
      <View style={[styles.face, { borderRadius: radius - CARD_EDGE }]}>
        {children}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderRadius: radius - CARD_EDGE }]} />
      </View>
    </View>
  );
}

const OUTLINE_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]] as const;

export function Lettered({ children, size, style, numberOfLines, color = '#ffffff', outline = 0.07 }: {
  children: string;
  size: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  color?: string;
  outline?: number;
}) {
  const d = outline === 0 ? 0 : Math.max(0.6, size * outline);
  const base = [style, { fontSize: size }];
  return (
    <View>
      <Text
        style={[base, styles.copy, { color: DROP, top: size * 0.075 + d * 0.5, left: 0, right: 0, textShadowColor: 'rgba(0,0,0,0.62)', textShadowOffset: { width: 0, height: size * 0.08 }, textShadowRadius: size * 0.4 }]}
        numberOfLines={numberOfLines}
        aria-hidden
      >
        {children}
      </Text>
      {d === 0 ? null : OUTLINE_DIRECTIONS.map(([x, y]) => (
        <Text key={`${x}:${y}`} style={[base, styles.copy, { color: INK, left: x * d, right: -x * d, top: y * d }]} numberOfLines={numberOfLines} aria-hidden>
          {children}
        </Text>
      ))}
      <Text style={[base, { color }]} numberOfLines={numberOfLines}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, boxShadow: '0 10px 26px -8px rgba(0,0,0,0.75), 0 2px 6px rgba(0,0,0,0.45)' },
  ring: { overflow: 'hidden', backgroundColor: '#8d929c' },
  face: { position: 'absolute', left: CARD_EDGE, top: CARD_EDGE, right: CARD_EDGE, bottom: CARD_EDGE, overflow: 'hidden', backgroundColor: '#0c0c11' },
  rim: { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.16)' },
  hatchB: { opacity: 0.3 },
  copy: { position: 'absolute' },
});
