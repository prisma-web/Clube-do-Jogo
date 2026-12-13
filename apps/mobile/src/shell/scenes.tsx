import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { interpolate, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { advanceMotionClock, loopPhase, MOTION_CLOCK_MAX_STEP_MS, pingPongPhase } from '@clube-do-jogo/domain';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from '@/lib/motion';
import type { PaintSpec } from '@/theme/surfaces';
import { Paint } from '@/ui/paint';
import { useAnyLayerOpen } from '@/ui/presence';
import forestMobile from '../../assets/themes/luminous-grove/forest-mobile.webp';
import hearthMobile from '../../assets/themes/cosmic-campfire/hearth-mobile-v2.webp';
import hearthPlanet from '../../assets/themes/cosmic-campfire/hearth-planet.webp';
import flameBack from '../../assets/themes/cosmic-campfire/hearth-flame-back.webp';
import flameMain from '../../assets/themes/cosmic-campfire/hearth-flame-main.webp';
import flameFront from '../../assets/themes/cosmic-campfire/hearth-flame-front.webp';

const WEB_REM = 16;

export function useSceneMotion(live: boolean): boolean {
  const system = useReducedMotion();
  const [preference] = useReduceMotion();
  return live && !system && !preference;
}

function useSceneClock(moving: boolean): SharedValue<number> {
  const covered = useAnyLayerOpen();
  const clock = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    clock.set(advanceMotionClock(clock.get(), info.timeSincePreviousFrame, MOTION_CLOCK_MAX_STEP_MS));
  }, false);
  const running = moving && !covered;
  useEffect(() => {
    frame.setActive(running);
    return () => frame.setActive(false);
  }, [frame, running]);
  return clock;
}

function stop(color: string, ...positions: string[]) {
  return { color, positions };
}

function cover(width: number, height: number, image: { width: number; height: number }) {
  const scale = Math.max(width / image.width, height / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

const groveVeil: PaintSpec = {
  color: null,
  layers: [
    { type: 'linear', repeating: false, angle: 180, stops: [stop('#01071085'), stop('#01081299', '50%'), stop('#020914cc')], placement: null },
  ],
};

const fireflies = [
  { left: 0.02, top: 0.2, size: 4, duration: 16000, delay: 0, drift: 'right' },
  { left: 0.92, top: 0.56, size: 3, duration: 20000, delay: 7000, drift: 'left' },
  { left: 0.01, top: 0.48, size: 5, duration: 24000, delay: 13000, drift: 'right' },
  { left: 0.93, top: 0.3, size: 3, duration: 16000, delay: 0, drift: 'right' },
  { left: 0.2, top: 0.8, size: 3, duration: 20000, delay: 7000, drift: 'left' },
  { left: 0.72, top: 0.84, size: 4, duration: 24000, delay: 13000, drift: 'right' },
] as const;

const fireflyGlow: PaintSpec = {
  color: null,
  layers: [
    {
      type: 'radial',
      repeating: false,
      shape: 'circle',
      size: ['farthest-corner'],
      at: ['50%', '50%'],
      stops: [stop('#f2fdff', '0', '7%'), stop('#96eaffd9', '11%'), stop('#40bef04d', '26%'), stop('#40bef014', '44%'), stop('#40bef000', '70%')],
      placement: null,
    },
  ],
};

const STEPS = [0, 0.25, 0.5, 0.75, 1];
const DRIFT = {
  right: { opacity: [0.25, 0.95, 0.45, 0.9, 0.25], x: [0, 18, -8, 12, 0], y: [10, -14, -30, -40, 10] },
  left: { opacity: [0.3, 0.9, 0.4, 0.95, 0.3], x: [0, -16, 10, -14, 0], y: [8, -12, -28, -42, 8] },
} as const;

function Firefly({ firefly, moving, clock }: { firefly: (typeof fireflies)[number]; moving: boolean; clock: SharedValue<number> }) {
  const { width, height } = useWindowDimensions();
  const path = DRIFT[firefly.drift];
  const style = useAnimatedStyle(() => {
    if (!moving) return { opacity: 0.7, transform: [] };
    const p = loopPhase(clock.get(), firefly.duration, firefly.delay / firefly.duration);
    return {
      opacity: interpolate(p, STEPS, path.opacity),
      transform: [{ translateX: interpolate(p, STEPS, path.x) }, { translateY: interpolate(p, STEPS, path.y) }],
    };
  });
  const side = firefly.size * 7;
  return (
    <Animated.View style={[{ position: 'absolute', left: firefly.left * width, top: firefly.top * height, width: side, height: side }, style]}>
      <Paint fill={fireflyGlow} />
    </Animated.View>
  );
}

export function GroveScene({ live }: { live: boolean }) {
  const { width, height } = useWindowDimensions();
  const moving = useSceneMotion(live);
  const clock = useSceneClock(moving);
  const art = cover(width, height, { width: 768, height: 1152 });
  const glowRadius = 0.6 * Math.max(width, height);
  const glow: PaintSpec = {
    color: null,
    layers: [
      {
        type: 'radial',
        repeating: false,
        shape: 'ellipse',
        size: [`${glowRadius}px`, `${(glowRadius * 2) / 3}px`],
        at: ['50%', '100%'],
        stops: [stop('#40beeb17'), stop('#40beeb00', '70%')],
        placement: null,
      },
    ],
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={forestMobile} contentFit="fill" style={{ position: 'absolute', left: (width - art.width) / 2, top: height - art.height, width: art.width, height: art.height }} />
      <Paint fill={groveVeil} />
      <Paint fill={glow} />
      {fireflies.map((firefly, i) => (
        <Firefly key={i} firefly={firefly} moving={moving} clock={clock} />
      ))}
    </View>
  );
}

const PLANET_MS = 160000;

function Planet({ moving, clock }: { moving: boolean; clock: SharedValue<number> }) {
  const { width, height } = useWindowDimensions();
  const size = 0.19 * width;
  const style = useAnimatedStyle(() => {
    if (!moving) return { transform: [{ translateX: 0.68 * width }] };
    const p = loopPhase(clock.get(), PLANET_MS, 72000 / PLANET_MS);
    return { transform: [{ translateX: interpolate(p, [0, 0.16, 0.76, 1], [-0.24 * width, -0.24 * width, 1.12 * width, 1.12 * width]) }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0.16 * height, width: size, height: size, opacity: 0.65 }, style]}>
      <Image source={hearthPlanet} contentFit="contain" style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

const FIRE = { width: 112, height: 126 };

const fireGlow: PaintSpec = {
  color: null,
  layers: [{ type: 'radial', repeating: false, shape: 'ellipse', size: ['farthest-corner'], at: ['50%', '72%'], stops: [stop('#ff8c324d'), stop('#d654141a', '42%'), stop('#d6541400', '70%')], placement: null }],
};

const smokeFill: PaintSpec = {
  color: null,
  layers: [{ type: 'radial', repeating: false, shape: 'ellipse', size: ['farthest-corner'], at: ['55%', '78%'], stops: [stop('#babcb217'), stop('#babcb20a', '34%'), stop('#babcb200', '62%')], placement: null }],
};

const logFill: PaintSpec = {
  color: null,
  layers: [{ type: 'linear', repeating: false, angle: 180, stops: [stop('#45241a'), stop('#190f0c', '70%')], placement: null }],
};

const flames = [
  { source: flameBack, width: 64, height: 88, duration: 1200, from: { rotate: -5, x: 0.92, y: 0.88 }, to: { rotate: 5, x: 1.08, y: 1.07 }, reverse: false },
  { source: flameMain, width: 44, height: 72, duration: 800, from: { rotate: 3, x: 0.94, y: 1.02 }, to: { rotate: -4, x: 1.05, y: 0.91 }, reverse: false },
  { source: flameFront, width: 24, height: 49, duration: 650, from: { rotate: -4, x: 0.92, y: 0.95 }, to: { rotate: 5, x: 1.06, y: 1.08 }, reverse: true },
] as const;

function Flame({ flame, moving, clock }: { flame: (typeof flames)[number]; moving: boolean; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    if (!moving) return { transform: [] };
    const wave = pingPongPhase(clock.get(), flame.duration);
    const p = flame.reverse ? 1 - wave : wave;
    return {
      transform: [
        { rotate: `${interpolate(p, [0, 1], [flame.from.rotate, flame.to.rotate])}deg` },
        { scaleX: interpolate(p, [0, 1], [flame.from.x, flame.to.x]) },
        { scaleY: interpolate(p, [0, 1], [flame.from.y, flame.to.y]) },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 13, left: (FIRE.width - flame.width) / 2, width: flame.width, height: flame.height, opacity: 0.9, transformOrigin: 'bottom' }, style]}>
      <Image source={flame.source} contentFit="fill" style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

function Glow({ moving, clock }: { moving: boolean; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: moving ? interpolate(pingPongPhase(clock.get(), 2800), [0, 0.5, 1], [0.62, 0.86, 0.72]) : 0.78 }));
  return (
    <Animated.View style={[{ position: 'absolute', left: FIRE.width / 2 - 130, bottom: -38, width: 260, height: 190 }, style]}>
      <Paint fill={fireGlow} />
    </Animated.View>
  );
}

function Smoke({ moving, clock }: { moving: boolean; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    if (!moving) return { opacity: 1, transform: [] };
    const p = loopPhase(clock.get(), 6400);
    return {
      opacity: interpolate(p, [0, 0.25, 1], [0, 0.38, 0]),
      transform: [{ translateX: interpolate(p, [0, 0.25, 1], [0, 2.94, 10.92]) }, { translateY: interpolate(p, [0, 0.25, 1], [12, -8, -58]) }, { scale: interpolate(p, [0, 0.25, 1], [0.7, 0.88, 1.35]) }],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: FIRE.width / 2 - 21, bottom: 84, width: 42, height: 88 }, style]}>
      <Paint fill={smokeFill} />
    </Animated.View>
  );
}

const embers = [
  { x: -34, delay: 1800 },
  { x: -24, delay: 3700 },
  { x: -13, delay: 500 },
  { x: -3, delay: 4200 },
  { x: 8, delay: 2600 },
  { x: 20, delay: 1100 },
  { x: 31, delay: 5200 },
] as const;

const EMBER_MS = 5000;
const EMBER_STEPS = [0, 0.15, 0.25, 0.75, 1];

const EMBER = 3;
const EMBER_SPRITE = EMBER + 2 * 7.5;
const emberGlow: PaintSpec = {
  color: null,
  layers: [
    {
      type: 'radial',
      repeating: false,
      shape: 'circle',
      size: ['closest-side'],
      at: ['50%', '50%'],
      stops: [stop('#ffc469', '0', '15%'), stop('#ff771e26', '19%'), stop('#ff771e12', '40%'), stop('#ff771e05', '68%'), stop('#ff771e00', '100%')],
      placement: null,
    },
  ],
};

function Ember({ x, delay, left, moving, clock }: { x: number; delay: number; left: boolean; moving: boolean; clock: SharedValue<number> }) {
  const side = left ? -1 : 1;
  const style = useAnimatedStyle(() => {
    if (!moving) return { opacity: 0 };
    const p = loopPhase(clock.get(), EMBER_MS, delay / EMBER_MS);
    return {
      opacity: interpolate(p, EMBER_STEPS, [0, 0, 0.9, 0.32, 0]),
      transform: [
        { translateX: side * interpolate(p, EMBER_STEPS, [0, 0, 3, 12, 15]) },
        { translateY: interpolate(p, EMBER_STEPS, [0, 0, -26, -82, -96]) },
        { scale: interpolate(p, EMBER_STEPS, [0.5, 0.5, 0.46, 0.22, 0.15]) },
      ],
    };
  });
  const pad = (EMBER_SPRITE - EMBER) / 2;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: 65 - pad, left: FIRE.width / 2 - x - EMBER - pad, width: EMBER_SPRITE, height: EMBER_SPRITE }, style]}>
      <Paint fill={emberGlow} />
    </Animated.View>
  );
}

function Log({ rotate }: { rotate: number }) {
  return (
    <View
      style={{
        position: 'absolute',
        bottom: 4,
        left: (FIRE.width - 84) / 2,
        width: 84,
        height: 13,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: '#de894838',
        boxShadow: '0 5px 11px #0000009e',
        transform: [{ rotate: `${rotate}deg` }],
      }}
    >
      <Paint fill={logFill} radius={2} />
      <View style={[StyleSheet.absoluteFill, { borderRadius: 2, boxShadow: 'inset 0 2px 0 #f697451a' }]} />
    </View>
  );
}

export function HearthScene({ live }: { live: boolean }) {
  const { width, height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const moving = useSceneMotion(live);
  const clock = useSceneClock(moving);
  const art = cover(width, height, { width: 941, height: 1672 });
  const glowY = height - 3.4 * WEB_REM - 0.081 * height - bottom;
  const light: PaintSpec = {
    color: '#01020542',
    layers: [
      { type: 'radial', repeating: false, shape: 'ellipse', size: ['farthest-corner'], at: ['50%', '76%'], stops: [stop('#00000000', '0', '25%'), stop('#0000001a', '59%'), stop('#0000007a', '100%')], placement: null },
      { type: 'linear', repeating: false, angle: 180, stops: [stop('#03091038'), stop('#00000008', '46%'), stop('#00000029', '68%'), stop('#2c110347')], placement: null },
      { type: 'radial', repeating: false, shape: 'ellipse', size: [`${0.79 * width}px`, `${0.41 * height}px`], at: ['50%', `${glowY}px`], stops: [stop('#ec73203d'), stop('#ae3e0d17', '38%'), stop('#ae3e0d00', '70%')], placement: null },
    ],
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={hearthMobile} contentFit="fill" style={{ position: 'absolute', left: (width - art.width) / 2, top: height - art.height - 58, width: art.width, height: art.height }} />
      <Paint fill={light} />
      <Planet moving={moving} clock={clock} />
      <View style={{ position: 'absolute', left: (width - FIRE.width) / 2, bottom: 7.4 * WEB_REM + bottom, width: FIRE.width, height: FIRE.height, transform: [{ scale: 0.82 }] }}>
        <Glow moving={moving} clock={clock} />
        <Log rotate={17} />
        <Log rotate={-16} />
        {flames.map((flame, i) => (
          <Flame key={i} flame={flame} moving={moving} clock={clock} />
        ))}
        <Smoke moving={moving} clock={clock} />
        {embers.map((ember, i) => (
          <Ember key={i} x={ember.x} delay={ember.delay} left={i % 2 === 0} moving={moving} clock={clock} />
        ))}
      </View>
    </View>
  );
}
