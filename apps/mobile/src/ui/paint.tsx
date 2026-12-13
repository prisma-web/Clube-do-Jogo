import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { cssBorder, nativeShadow, type CssBorder, type Fill, type PaintLayer, type PaintStop } from '@/theme/surfaces';

export interface Box {
  width: number;
  height: number;
}

export type Corners = readonly [number, number, number, number];

interface Rgba {
  hex: string;
  alpha: number;
}

interface At {
  at: number;
  color: Rgba;
}

export function svgColor(color: string): Rgba {
  const s = color.replace('#', '');
  const full = s.length <= 4 ? [...s].map((c) => c + c).join('') : s;
  return { hex: `#${full.slice(0, 6)}`, alpha: full.length >= 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1 };
}

function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const channel = (c: Rgba, i: number) => parseInt(c.hex.slice(1 + i * 2, 3 + i * 2), 16);
  const hex = [0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, '0'));
  return { hex: `#${hex.join('')}`, alpha: a.alpha + (b.alpha - a.alpha) * t };
}

const KEYWORDS: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };

export function cssLength(value: string, total: number): number {
  const v = value.trim();
  if (v in KEYWORDS) return KEYWORDS[v] * total;
  if (v.endsWith('%')) return (parseFloat(v) / 100) * total;
  return parseFloat(v) || 0;
}

function placeStops(stops: readonly PaintStop[], length: number): At[] {
  const list: { at: number | null; color: Rgba }[] = [];
  for (const stop of stops) {
    const color = svgColor(stop.color);
    if (!stop.positions.length) list.push({ at: null, color });
    for (const position of stop.positions) list.push({ at: cssLength(position, length), color });
  }
  if (!list.length) return [];
  if (list[0].at === null) list[0].at = 0;
  const last = list[list.length - 1];
  if (last.at === null) last.at = length;
  let floor = -Infinity;
  for (const stop of list) {
    if (stop.at === null) continue;
    stop.at = Math.max(stop.at, floor);
    floor = stop.at;
  }
  for (let i = 1; i < list.length; i++) {
    if (list[i].at !== null) continue;
    let j = i;
    while (list[j].at === null) j++;
    const from = list[i - 1].at ?? 0;
    const to = list[j].at ?? length;
    for (let k = i; k < j; k++) list[k].at = from + ((to - from) * (k - i + 1)) / (j - i + 1);
    i = j;
  }
  return list.map((stop) => ({ at: stop.at ?? 0, color: stop.color }));
}

function colorAt(stops: At[], at: number): Rgba {
  if (at <= stops[0].at) return stops[0].color;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    if (at <= b.at) return b.at === a.at ? b.color : mix(a.color, b.color, (at - a.at) / (b.at - a.at));
  }
  return stops[stops.length - 1].color;
}

function within(stops: At[], from: number, to: number): At[] {
  const inside = stops.filter((s) => s.at > from && s.at < to);
  return [{ at: from, color: colorAt(stops, from) }, ...inside, { at: to, color: colorAt(stops, to) }];
}

function repeated(stops: At[], length: number): At[] {
  const first = stops[0].at;
  const period = stops[stops.length - 1].at - first;
  if (period <= 0) return stops;
  const out: At[] = [];
  for (let k = Math.floor(-first / period); k <= Math.ceil((length - first) / period); k++) {
    for (const stop of stops) out.push({ at: stop.at + k * period, color: stop.color });
  }
  return out;
}

function gradientStops(layer: PaintLayer, length: number): ReactElement[] {
  const placed = placeStops(layer.stops, length);
  if (!placed.length || length <= 0) return [];
  const stops = within(layer.repeating ? repeated(placed, length) : placed, 0, length);
  return stops.map((stop, i) => <Stop key={i} offset={stop.at / length} stopColor={stop.color.hex} stopOpacity={stop.color.alpha} />);
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

function layerArea(layer: PaintLayer, box: Box): Area {
  const place = layer.placement;
  if (!place) return { x: 0, y: 0, ...box };
  const width = place.size[0] && place.size[0] !== 'auto' ? cssLength(place.size[0], box.width) : box.width;
  const height = place.size[1] && place.size[1] !== 'auto' ? cssLength(place.size[1], box.height) : box.height;
  const offset = (value: string | undefined, room: number) => (value ? (value.endsWith('%') || value in KEYWORDS ? cssLength(value, room) : cssLength(value, 0)) : 0);
  return { x: offset(place.position[0], box.width - width), y: offset(place.position[1], box.height - height), width, height };
}

function radialRadii(layer: PaintLayer, area: Area, cx: number, cy: number): [number, number] {
  const size = layer.size ?? ['farthest-corner'];
  const circle = layer.shape === 'circle';
  if (!/-(side|corner)$/.test(size[0])) {
    const rx = cssLength(size[0], area.width);
    return [rx, circle ? rx : cssLength(size[1] ?? size[0], area.height)];
  }
  const dx = [cx - area.x, area.x + area.width - cx];
  const dy = [cy - area.y, area.y + area.height - cy];
  const pick = size[0].startsWith('closest') ? Math.min : Math.max;
  const [x, y] = [pick(...dx), pick(...dy)];
  const corner = size[0].endsWith('corner');
  if (circle) {
    const r = corner ? Math.hypot(x, y) : pick(x, y);
    return [r, r];
  }
  return corner ? [x * Math.SQRT2, y * Math.SQRT2] : [x, y];
}

function Gradient({ id, layer, area, height }: { id: string; layer: PaintLayer; area: Area; height: number }) {
  if (layer.type === 'radial') {
    const cx = area.x + cssLength(layer.at?.[0] ?? '50%', area.width);
    const cy = area.y + cssLength(layer.at?.[1] ?? '50%', area.height);
    const [rx, ry] = radialRadii(layer, area, cx, cy);
    return (
      <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={radialCenterY(cy, height)} fx={cx} fy={radialCenterY(cy, height)} rx={rx} ry={ry}>
        {gradientStops(layer, rx)}
      </RadialGradient>
    );
  }
  const rad = ((layer.angle ?? 180) * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const length = Math.abs(area.width * dx) + Math.abs(area.height * dy);
  const mx = area.x + area.width / 2;
  const my = area.y + area.height / 2;
  return (
    <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={mx - (dx * length) / 2} y1={my - (dy * length) / 2} x2={mx + (dx * length) / 2} y2={my + (dy * length) / 2}>
      {gradientStops(layer, length)}
    </LinearGradient>
  );
}

export function radialCenterY(cy: number, height: number): `${number}%` {
  return `${(cy / height) * 100}%`;
}

export function roundedRect({ width, height }: Box, radius: number | Corners): string {
  const limit = Math.min(width, height) / 2;
  const [tl, tr, br, bl] = (typeof radius === 'number' ? [radius, radius, radius, radius] : radius).map((r) => Math.max(0, Math.min(r, limit)));
  return `M${tl} 0H${width - tr}A${tr} ${tr} 0 0 1 ${width} ${tr}V${height - br}A${br} ${br} 0 0 1 ${width - br} ${height}H${bl}A${bl} ${bl} 0 0 1 0 ${height - bl}V${tl}A${tl} ${tl} 0 0 1 ${tl} 0Z`;
}

function hash(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export interface PaintProps {
  fill: Fill;
  radius?: number | Corners;
  shape?: (box: Box) => string;
  style?: StyleProp<ViewStyle>;
  size?: Box;
}

export function Paint({ fill, radius = 0, shape, style, size }: PaintProps) {
  const [measured, setBox] = useState<Box | null>(null);
  const box = size ?? measured;
  const scope = useId().replace(/[^a-zA-Z0-9]/g, '');
  const corner = typeof radius === 'number' ? radius : radius[0];
  const base = typeof fill === 'string' ? fill : fill.color;
  const fallback = { backgroundColor: base ?? 'transparent', borderRadius: corner };
  if (typeof fill === 'string' && !shape) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, fallback, style]} />;
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box?.width || height !== box?.height) setBox({ width, height });
  };
  const layers = typeof fill === 'string' ? [] : [...fill.layers].reverse();
  const outline = box ? (shape ? shape(box) : radius ? roundedRect(box, radius) : null) : null;
  const id = `${scope}${hash(`${outline}${JSON.stringify(fill)}`)}`;
  return (
    <View pointerEvents="none" onLayout={size ? undefined : onLayout} style={[StyleSheet.absoluteFill, box ? null : fallback, style]}>
      {box && box.width > 0 && box.height > 0 ? (
        <Svg key={id} width={box.width} height={box.height}>
          <Defs>
            {outline ? (
              <ClipPath id={`${id}c`}>
                <Path d={outline} />
              </ClipPath>
            ) : null}
            {layers.map((layer, i) => (
              <Gradient key={i} id={`${id}g${i}`} layer={layer} area={layerArea(layer, box)} height={box.height} />
            ))}
          </Defs>
          <G clipPath={outline ? `url(#${id}c)` : undefined}>
            {base ? <Rect width={box.width} height={box.height} fill={svgColor(base).hex} fillOpacity={svgColor(base).alpha} /> : null}
            {layers.map((layer, i) => {
              const area = layerArea(layer, box);
              return <Rect key={i} x={area.x} y={area.y} width={area.width} height={area.height} fill={`url(#${id}g${i})`} />;
            })}
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

function shrink(radius: number | Corners, by: number): number | Corners {
  const cut = (r: number) => Math.max(0, r - by);
  return typeof radius === 'number' ? cut(radius) : [cut(radius[0]), cut(radius[1]), cut(radius[2]), cut(radius[3])];
}

function cornerStyle(radius: number | Corners): ViewStyle {
  return typeof radius === 'number'
    ? { borderRadius: radius }
    : { borderTopLeftRadius: radius[0], borderTopRightRadius: radius[1], borderBottomRightRadius: radius[2], borderBottomLeftRadius: radius[3] };
}

export interface SurfaceProps extends ViewProps {
  fill?: Fill;
  shadow?: string | null;
  border?: CssBorder | string;
  radius?: number | Corners;
  className?: string;
  children?: ReactNode;
}

export function Surface({ fill, shadow, border, radius = 0, className = '', style, children, ...props }: SurfaceProps) {
  const { outer, inner } = nativeShadow(shadow);
  const edge = typeof border === 'string' ? cssBorder(border) : border;
  const inside = edge ? shrink(radius, edge.width) : radius;
  return (
    <View className={className} style={[cornerStyle(radius), outer ? { boxShadow: outer } : null, edge ? { borderWidth: edge.width, borderColor: edge.color } : null, style]} {...props}>
      {fill ? <Paint fill={fill} radius={inside} /> : null}
      {inner ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, cornerStyle(inside), { boxShadow: inner }]} /> : null}
      {children}
    </View>
  );
}
