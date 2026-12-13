import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { initialRoll, rememberRoll, ROLL_MS, rollDirection, rollSlots, rollState, type RollDirection, type RollState } from '@clube-do-jogo/domain';
import { easeOutExpo } from '@/theme/motion';
import { MAX_FONT_SCALE, Text } from './base';
import { useCalm } from './feedback';

interface Look {
  className?: string;
  color?: string;
}

function Digit({ char, className = '', color }: Look & { char: string }) {
  return (
    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} className={`tabular ${className}`} color={color}>
      {char}
    </Text>
  );
}

function Column({ strip, direction, ...look }: Look & { strip: readonly string[]; direction: RollDirection }) {
  const up = direction === 'up';
  const items = up ? strip : [...strip].reverse();
  const steps = items.length - 1;
  const progress = useSharedValue(0);
  const height = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, { duration: ROLL_MS, easing: easeOutExpo }));
  }, [progress]);
  const style = useAnimatedStyle(() => ({ opacity: height.get() ? 1 : 0, transform: [{ translateY: -height.get() * steps * (up ? progress.get() : 1 - progress.get()) }] }));
  return (
    <View style={{ overflow: 'hidden' }}>
      <View style={{ opacity: 0 }}>
        <Digit char={strip[strip.length - 1]} {...look} />
      </View>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' }, style]} onLayout={(e) => height.set(e.nativeEvent.layout.height / items.length)}>
        {items.map((item, index) => (
          <Digit key={index} char={item || ' '} {...look} />
        ))}
      </Animated.View>
    </View>
  );
}

export function RollingNumber({ value, id, format = String, ...look }: Look & { value: number; id?: string | number; format?: (value: number) => string }) {
  const calm = useCalm();
  const [state, setState] = useState<RollState>(() => initialRoll(id, value));
  const next = rollState(state, id, value);
  if (next !== state) setState(next);
  useEffect(() => rememberRoll(id, value), [id, value]);
  const text = format(value);
  if (calm || next.from === null) return <Digit char={text} {...look} />;
  const direction = rollDirection(next.from, value);
  return (
    <View accessible accessibilityLabel={text} className="flex-row">
      {rollSlots(format(next.from), text, direction).map((slot) =>
        slot.strip.length > 1 ? <Column key={`${next.run}:${slot.key}`} strip={slot.strip} direction={direction} {...look} /> : <Digit key={slot.key} char={slot.char} {...look} />,
      )}
    </View>
  );
}
