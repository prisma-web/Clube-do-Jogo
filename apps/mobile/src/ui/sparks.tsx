import { useEffect, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { BURST_PARTICLES, particlePose, themeBurst, type Burst, type BurstParticle } from '@clube-do-jogo/domain';
import { useThemeId } from '@/theme';
import { useCalm } from './feedback';

type Listener = (x: number, y: number) => void;

const listeners = new Set<Listener>();

export function emitSparks(x: number, y: number) {
  for (const listener of listeners) listener(x, y);
}

function Sprite({ color, shape, size }: { color: string; shape: Burst['shape']; size: number }) {
  const id = useId();
  const rx = size / 2;
  const ry = shape === 'spark' ? size / 6 : size / 2;
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
          <Stop offset="0.35" stopColor={color} stopOpacity={1} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={size / 2} cy={size / 2} rx={rx} ry={ry} fill={`url(#${id})`} />
    </Svg>
  );
}

function Particle({ burst, particle, progress, originX, originY }: { burst: Burst; particle: BurstParticle; progress: SharedValue<number>; originX: SharedValue<number>; originY: SharedValue<number> }) {
  const size = particle.size * (burst.shape === 'spark' ? 1.8 : 1.4);
  const style = useAnimatedStyle(() => {
    const pose = particlePose(particle, burst.shape, burst.fall, progress.get());
    return {
      opacity: pose.opacity,
      transform: [{ translateX: originX.get() + pose.x - size / 2 }, { translateY: originY.get() + pose.y - size / 2 }, { rotate: `${pose.angle}rad` }, { scale: pose.scale }],
    };
  });
  return (
    <Animated.View renderToHardwareTextureAndroid style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, style]}>
      <Sprite color={burst.colors[particle.tone]} shape={burst.shape} size={size} />
    </Animated.View>
  );
}

function Burster({ burst }: { burst: Burst }) {
  const calm = useCalm();
  const progress = useSharedValue(1);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  useEffect(() => {
    if (calm) return undefined;
    const burstAt: Listener = (x, y) => {
      originX.set(x);
      originY.set(y);
      cancelAnimation(progress);
      progress.set(0);
      progress.set(withTiming(1, { duration: burst.duration, easing: Easing.linear }));
    };
    listeners.add(burstAt);
    return () => {
      listeners.delete(burstAt);
      cancelAnimation(progress);
      progress.set(1);
    };
  }, [burst, calm, originX, originY, progress]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {burst.particles.slice(0, BURST_PARTICLES).map((particle, index) => (
        <Particle key={index} burst={burst} particle={particle} progress={progress} originX={originX} originY={originY} />
      ))}
    </View>
  );
}

export function SparkLayer() {
  const theme = useThemeId();
  const burst = themeBurst(theme);
  return burst ? <Burster key={theme} burst={burst} /> : null;
}
