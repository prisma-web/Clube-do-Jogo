import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useColor, useHeartColor } from '@/theme';
import { easeOutExpo } from '@/theme/motion';
import { scheduleOnRN } from 'react-native-worklets';
import { feedback, Icon, Press, Text } from './base';

const SPARKS = [0, 60, 120, 180, 240, 300];

export function LikeHeart({ liked, burst = 0, size = 22, idle = 'label' }: { liked: boolean; burst?: number; size?: number; idle?: string }) {
  const heart = useHeartColor();
  const orange = useColor('sys-orange');
  const pop = useSharedValue(1);
  const fly = useSharedValue(1);
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    if (!burst) return;
    pop.set(0.55);
    pop.set(withTiming(1, { duration: 320, easing: easeOutExpo }));
    fly.set(0);
    fly.set(withTiming(1, { duration: 500, easing: easeOutExpo }, (finished) => finished && scheduleOnRN(setSettled, burst)));
  }, [burst, pop, fly]);
  const scale = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.9 * (1 - fly.get()), transform: [{ scale: 0.3 + 1.5 * fly.get() }] }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={scale}>
        <Icon name="heart" size={size} color={liked ? heart : idle} fill={liked} />
      </Animated.View>
      {burst > settled && liked ? (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Animated.View style={[{ position: 'absolute', inset: -size * 0.15, borderRadius: size, borderWidth: size * 0.14, borderColor: heart }, ring]} />
          {SPARKS.map((angle, i) => (
            <Spark key={angle} angle={angle} size={size} color={i % 2 ? orange : heart} fly={fly} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Spark({ angle, size, color, fly }: { angle: number; size: number; color: string; fly: { get: () => number } }) {
  const r = (angle * Math.PI) / 180;
  const d = size * 1.3;
  const style = useAnimatedStyle(() => {
    const p = fly.get();
    return { opacity: 1 - p, transform: [{ translateX: Math.cos(r) * d * p }, { translateY: Math.sin(r) * d * p }, { scale: 1 - 0.8 * p }] };
  });
  const dot = size * 0.24;
  return <Animated.View style={[{ position: 'absolute', left: size / 2 - dot / 2, top: size / 2 - dot / 2, width: dot, height: dot, borderRadius: dot, backgroundColor: color }, style]} />;
}

export function LikeButton({ liked, onLikedChange, label = 'Favorito', children, className = '', size = 22 }: { liked: boolean; onLikedChange: (next: boolean) => void; label?: string; children?: ReactNode; className?: string; size?: number }) {
  const [burst, setBurst] = useState(0);
  return (
    <Press
      feedback="scale"
      label={label}
      accessibilityState={{ selected: liked }}
      onPress={() => {
        if (!liked) {
          setBurst((b) => b + 1);
          feedback('toggle');
        }
        onLikedChange(!liked);
      }}
      className={className}
    >
      <LikeHeart liked={liked} burst={burst} size={size} />
      {typeof children === 'string' ? <Text className="text-caption text-label-2">{children}</Text> : children}
    </Press>
  );
}
