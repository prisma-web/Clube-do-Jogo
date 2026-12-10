import { useId, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { ClipPath, Defs, Path } from 'react-native-svg';
import { useColors } from '@/theme';
import { cssBorder, nativeShadow, splitTopLevel, useFill, useThemeShape } from '@/theme/surfaces';
import { Text } from './base';
import { cssLength, Paint, svgColor, type Box, type Corners } from './paint';

type Radii = readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];

function corners(values: string[]): [string, string, string, string] {
  const [a, b = a, c = a, d = b] = values;
  return [a, b, c, d];
}

export function cssRadii(value: string, { width, height }: Box): Radii {
  const [xs, ys = xs] = value.split('/').map((part) => corners(splitTopLevel(part.trim(), ' ')));
  const radii = [0, 1, 2, 3].map((i) => [cssLength(xs[i], width), cssLength(ys[i], height)] as const);
  const [tl, tr, br, bl] = radii;
  const scale = Math.min(1, width / (tl[0] + tr[0] || 1), width / (bl[0] + br[0] || 1), height / (tl[1] + bl[1] || 1), height / (tr[1] + br[1] || 1));
  const s = (r: readonly [number, number]) => [r[0] * scale, r[1] * scale] as const;
  return [s(tl), s(tr), s(br), s(bl)];
}

function radiiPath({ width, height }: Box, [tl, tr, br, bl]: Radii): string {
  return [
    `M${tl[0]} 0H${width - tr[0]}`,
    `A${tr[0]} ${tr[1]} 0 0 1 ${width} ${tr[1]}V${height - br[1]}`,
    `A${br[0]} ${br[1]} 0 0 1 ${width - br[0]} ${height}H${bl[0]}`,
    `A${bl[0]} ${bl[1]} 0 0 1 0 ${height - bl[1]}V${tl[1]}`,
    `A${tl[0]} ${tl[1]} 0 0 1 ${tl[0]} 0Z`,
  ].join('');
}

function approx(radii: Radii, grow = 0): Corners {
  const r = (i: number) => Math.min(radii[i][0], radii[i][1]) + grow;
  return [r(0), r(1), r(2), r(3)];
}

function cornerStyle([tl, tr, br, bl]: Corners) {
  return { borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomRightRadius: br, borderBottomLeftRadius: bl };
}

interface Edge {
  width: number;
  color: string;
}

function splitInner(inner: string | undefined): { edges: Edge[]; soft: string | undefined } {
  const edges: Edge[] = [];
  const soft: string[] = [];
  for (const part of inner ? splitTopLevel(inner) : []) {
    const words = splitTopLevel(part, ' ').filter((w) => w !== 'inset');
    const [x = 0, y = 0, blur = 0, spread = 0] = words.filter((w) => /^-?\.?\d/.test(w)).map(parseFloat);
    const color = words.find((w) => w.startsWith('#'));
    if (!x && !y && !blur && spread > 0 && color) edges.push({ width: spread, color });
    else soft.push(part);
  }
  return { edges, soft: soft.join(', ') || undefined };
}

const SIZES = {
  md: { box: 'h-11 min-w-11 px-2', text: 'text-title3', side: 44 },
  sm: { box: 'h-8 min-w-8 px-1', text: 'text-footnote', side: 32 },
} as const;

export function PlacementMedal({ value, size = 'md', className = '' }: { value: number; size?: 'sm' | 'md'; className?: string }) {
  const { surfaces } = useThemeShape();
  const placed = value >= 1 && value <= 3;
  const medal = useFill(`medal-${placed ? value : 1}`);
  const [ink1, ink2, ink3, rest, restInk] = useColors(['medal-1-ink', 'medal-2-ink', 'medal-3-ink', 'medal-rest', 'medal-rest-ink'] as const);
  const clipId = `medal${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { box, text, side } = SIZES[size];
  const [frame, setFrame] = useState<Box>({ width: side, height: side });
  const fill = placed && medal ? medal : rest;
  const ink = placed ? [ink1, ink2, ink3][value - 1] : restInk;
  const radii = cssRadii(surfaces['medal-radius'] ?? '999px', frame);
  const outline = radiiPath(frame, radii);
  const shadow = placed ? nativeShadow(surfaces['medal-shadow']) : {};
  const inner = splitInner(shadow.inner);
  const ring = placed ? cssBorder(surfaces['medal-ring']) : undefined;
  const round = approx(radii);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== frame.width || height !== frame.height) setFrame({ width, height });
  };
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${value}º lugar`}
      collapsable={false}
      onLayout={onLayout}
      className={`shrink-0 items-center justify-center ${box} ${className}`}
      style={[cornerStyle(round), shadow.outer ? { boxShadow: shadow.outer } : null]}
    >
      <Paint fill={fill} shape={() => outline} />
      {inner.edges.length ? (
        <Svg key={outline} width={frame.width} height={frame.height} style={StyleSheet.absoluteFill}>
          <Defs>
            <ClipPath id={clipId}>
              <Path d={outline} />
            </ClipPath>
          </Defs>
          {inner.edges.map((edge, i) => (
            <Path key={i} d={outline} fill="none" stroke={svgColor(edge.color).hex} strokeOpacity={svgColor(edge.color).alpha} strokeWidth={edge.width * 2} clipPath={`url(#${clipId})`} />
          ))}
        </Svg>
      ) : null}
      {inner.soft ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, cornerStyle(round), { boxShadow: inner.soft }]} /> : null}
      {ring ? <View pointerEvents="none" style={[{ position: 'absolute', left: -4, top: -4, right: -4, bottom: -4, borderWidth: ring.width, borderColor: ring.color }, cornerStyle(approx(radii, 4))]} /> : null}
      <Text display color={ink} className={`tabular font-bold ${text}`}>
        {value}º
      </Text>
    </View>
  );
}
