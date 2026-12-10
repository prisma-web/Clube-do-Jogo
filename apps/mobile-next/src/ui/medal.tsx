import { useId, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { useColors, useThemeId, type ThemeId } from '@/theme';
import { Text } from './base';

type Stops = readonly (readonly [number, string])[];
type MedalFill =
  | { kind: 'solid'; color: string }
  | { kind: 'linear'; angle: number; stops: Stops }
  | { kind: 'radial'; at: readonly [number, number]; stops: Stops };

interface Corners {
  x: readonly [number, number, number, number];
  y: readonly [number, number, number, number];
}

interface MedalLook {
  fills: readonly [MedalFill, MedalFill, MedalFill];
  corners: 'pill' | 'square' | Corners;
  edge?: { width: number; color: string };
  shadow?: string;
  ring?: string;
}

const sharedEdge = { width: 1, color: 'rgba(255,255,255,0.38)' } as const;

export const medalLooks: Readonly<Record<ThemeId, MedalLook>> = {
  original: {
    fills: [
      { kind: 'linear', angle: 145, stops: [[0, '#fff0b3'], [0.55, '#f5b82e'], [1, '#c97f0a']] },
      { kind: 'linear', angle: 145, stops: [[0, '#ffffff'], [0.55, '#bcc4d4'], [1, '#858fa3']] },
      { kind: 'linear', angle: 145, stops: [[0, '#ffc79a'], [0.55, '#d9793a'], [1, '#a34f1c']] },
    ],
    corners: 'pill',
    edge: sharedEdge,
    shadow: '0 4px 12px rgba(0,0,0,0.38)',
  },
  deluxe: {
    fills: [
      { kind: 'linear', angle: 145, stops: [[0, '#f8e7ab'], [0.55, '#cfa147'], [1, '#8a611d']] },
      { kind: 'linear', angle: 145, stops: [[0, '#f4f3ec'], [0.58, '#acada5'], [1, '#74756f']] },
      { kind: 'linear', angle: 145, stops: [[0, '#ecb683'], [0.58, '#b87b46'], [1, '#6b3f1e']] },
    ],
    corners: { x: [32, 32, 50, 50], y: [28, 28, 60, 60] },
  },
  'retro-tech': {
    fills: [{ kind: 'solid', color: '#4b413d' }, { kind: 'solid', color: '#665c55' }, { kind: 'solid', color: '#805746' }],
    corners: 'square',
    edge: { width: 2, color: 'rgba(244,239,220,0.34)' },
    shadow: '3px 3px 0 rgba(75,65,61,0.22)',
  },
  'peaceful-island': {
    fills: [
      { kind: 'linear', angle: 145, stops: [[0, '#ffe781'], [1, '#efb83b']] },
      { kind: 'linear', angle: 145, stops: [[0, '#f5f4ec'], [1, '#b3c2bb']] },
      { kind: 'linear', angle: 145, stops: [[0, '#f3bd88'], [1, '#cf8650']] },
    ],
    corners: { x: [45, 55, 48, 52], y: [45, 55, 48, 52] },
    edge: { width: 3, color: '#fff9e8' },
    shadow: '0 4px 0 rgba(105,92,55,0.22)',
  },
  'luminous-grove': {
    fills: [
      { kind: 'radial', at: [0.34, 0.26], stops: [[0, '#ffffff'], [0.3, '#bff7ff'], [0.68, '#4cc4de'], [1, '#1a6f90']] },
      { kind: 'radial', at: [0.34, 0.26], stops: [[0, '#eef5ff'], [0.46, '#a5c0ee'], [1, '#5f7bb5']] },
      { kind: 'radial', at: [0.34, 0.26], stops: [[0, '#e6e2ff'], [0.46, '#a397ea'], [1, '#5c50a8']] },
    ],
    corners: { x: [52, 48, 55, 45], y: [43, 57, 46, 54] },
    shadow: '0 0 16px rgba(85,221,244,0.34)',
  },
  'cosmic-campfire': {
    fills: [
      { kind: 'radial', at: [0.22, 0.14], stops: [[0, '#ffd79a'], [0.11, '#cf6a28'], [0.27, '#94401c'], [0.66, '#5e2116'], [1, '#1d0a0a']] },
      { kind: 'radial', at: [0.22, 0.14], stops: [[0, '#c4f5e2'], [0.11, '#2b9090'], [0.27, '#0f5a6c'], [0.66, '#0b3a52'], [1, '#061a2b']] },
      { kind: 'radial', at: [0.22, 0.14], stops: [[0, '#d5e8a0'], [0.11, '#56884e'], [0.27, '#30593c'], [0.66, '#22484a'], [1, '#0d2230']] },
    ],
    corners: 'pill',
    ring: 'rgba(190,220,222,0.26)',
  },
};

function shapePath(width: number, height: number, corners: MedalLook['corners']) {
  const half = Math.min(width, height) / 2;
  const [tl, tr, br, bl] =
    corners === 'pill'
      ? [[half, half], [half, half], [half, half], [half, half]]
      : corners === 'square'
        ? [[0, 0], [0, 0], [0, 0], [0, 0]]
        : [0, 1, 2, 3].map((i) => [(corners.x[i] / 100) * width, (corners.y[i] / 100) * height]);
  return [
    `M${tl[0]} 0`,
    `H${width - tr[0]}`,
    `A${tr[0]} ${tr[1]} 0 0 1 ${width} ${tr[1]}`,
    `V${height - br[1]}`,
    `A${br[0]} ${br[1]} 0 0 1 ${width - br[0]} ${height}`,
    `H${bl[0]}`,
    `A${bl[0]} ${bl[1]} 0 0 1 0 ${height - bl[1]}`,
    `V${tl[1]}`,
    `A${tl[0]} ${tl[1]} 0 0 1 ${tl[0]} 0`,
    'Z',
  ].join(' ');
}

function Paint({ id, fill, width, height }: { id: string; fill: Exclude<MedalFill, { kind: 'solid' }>; width: number; height: number }) {
  const stops = fill.stops.map(([offset, color]) => <Stop key={offset} offset={offset} stopColor={color} />);
  if (fill.kind === 'radial') {
    const cx = fill.at[0] * width;
    const cy = fill.at[1] * height;
    const r = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
    return (
      <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r}>
        {stops}
      </RadialGradient>
    );
  }
  const rad = (fill.angle * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const reach = (Math.abs(width * sin) + Math.abs(height * cos)) / 2;
  const mx = width / 2;
  const my = height / 2;
  return (
    <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={mx - sin * reach} y1={my + cos * reach} x2={mx + sin * reach} y2={my - cos * reach}>
      {stops}
    </LinearGradient>
  );
}

const SIZES = {
  md: { box: 'h-11 min-w-11 px-2', text: 'text-title3', side: 44 },
  sm: { box: 'h-8 min-w-8 px-1', text: 'text-footnote', side: 32 },
} as const;

export function PlacementMedal({ value, size = 'md', className = '' }: { value: number; size?: 'sm' | 'md'; className?: string }) {
  const look = medalLooks[useThemeId()];
  const [ink1, ink2, ink3, rest, restInk] = useColors(['medal-1-ink', 'medal-2-ink', 'medal-3-ink', 'medal-rest', 'medal-rest-ink'] as const);
  const gradientId = `medal${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { box, text, side } = SIZES[size];
  const [frame, setFrame] = useState<{ width: number; height: number }>({ width: side, height: side });
  const placed = value >= 1 && value <= 3;
  const fill: MedalFill = placed ? look.fills[value - 1] : { kind: 'solid', color: rest };
  const ink = placed ? [ink1, ink2, ink3][value - 1] : restInk;
  const { width, height } = frame;
  const paint = fill.kind === 'solid' ? fill.color : `url(#${gradientId})`;
  const radius = look.corners === 'pill' ? Math.min(width, height) / 2 : look.corners === 'square' ? 0 : '50%';
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w !== width || h !== height) setFrame({ width: w, height: h });
  };
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${value}º lugar`}
      collapsable={false}
      onLayout={onLayout}
      className={`shrink-0 items-center justify-center ${box} ${className}`}
      style={placed && look.shadow ? { borderRadius: radius, boxShadow: look.shadow } : undefined}
    >
      <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, overflow: 'hidden' }}>
        {fill.kind === 'solid' ? null : (
          <Defs>
            <Paint id={gradientId} fill={fill} width={width} height={height} />
          </Defs>
        )}
        <Path d={shapePath(width, height, look.corners)} fill={paint} />
        {placed && look.edge ? <Path d={shapePath(width, height, look.corners)} fill="none" stroke={look.edge.color} strokeWidth={look.edge.width * 2} /> : null}
      </Svg>
      {placed && look.ring ? <View pointerEvents="none" className="absolute -inset-1 border-hairline" style={{ borderRadius: radius, borderColor: look.ring }} /> : null}
      <Text display color={ink} className={`tabular font-bold ${text}`}>
        {value}º
      </Text>
    </View>
  );
}
