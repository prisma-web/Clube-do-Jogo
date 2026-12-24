import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { formatAverageRating, formatRating, LOG_RATING_MAX, pickStarsForm, ratingFromScale, spokenRating, starParts, starsRowWidth, type StarsForm } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/lib/rating-scale';
import { useRatingStarColor } from '@/theme';
import { haptic, Icon, Press, Text } from './base';
import { useButtonFill } from './button';
import { Paint } from './paint';

function StarGlyph({ fill, size, outlined }: { fill: 'full' | 'half' | 'empty'; size: number; outlined?: boolean }) {
  const star = useRatingStarColor();
  return (
    <View style={{ width: size, height: size }}>
      {outlined ? fill === 'full' ? null : <Icon name="star" size={size} strokeWidth={1.5} color="label-2" /> : fill === 'full' ? null : <Icon name="star" size={size} strokeWidth={0} fill color="label-4" />}
      {fill !== 'empty' ? (
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: fill === 'half' ? size / 2 : size, overflow: 'hidden' }}>
          <Icon name="star" size={size} strokeWidth={0} fill color={star} />
        </View>
      ) : null}
    </View>
  );
}

export function Stars({ rating, size = 'md', form = 'auto' }: { rating: number | null | undefined; size?: 'sm' | 'md'; form?: 'auto' | StarsForm }) {
  const [scale] = useRatingScale();
  const [fits, setFits] = useState<StarsForm>('long');
  if (!rating) return null;
  const px = size === 'sm' ? 14 : 18;
  const { full, half } = starParts(Math.max(1, Math.round(rating)));
  const needed = starsRowWidth(full + (half ? 1 : 0), px);
  const auto = scale !== 10 && form === 'auto';
  const shown = scale === 10 ? 'short' : auto ? fits : form;
  const content =
    shown === 'short' ? (
      <View className="flex-row items-center gap-1">
        <StarGlyph fill="full" size={px} />
        <Text className={`tabular font-semibold ${size === 'sm' ? 'text-footnote' : 'text-body'}`}>{formatRating(rating, scale)}</Text>
      </View>
    ) : (
      <View className="flex-row items-center gap-px">
        {Array.from({ length: full }, (_, i) => (
          <StarGlyph key={i} fill="full" size={px} />
        ))}
        {half ? <StarGlyph fill="half" size={px} /> : null}
      </View>
    );
  if (!auto)
    return (
      <View accessibilityRole="image" accessibilityLabel={spokenRating(rating, scale)} className="shrink-0">
        {content}
      </View>
    );
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={spokenRating(rating, scale)}
      onLayout={(e) => setFits(pickStarsForm(e.nativeEvent.layout.width, needed))}
      style={{ width: needed, maxWidth: '100%', flexShrink: 1, overflow: 'hidden' }}
    >
      {content}
    </View>
  );
}

export function AverageRating({ value, className = '' }: { value: number; className?: string }) {
  const [scale] = useRatingScale();
  const star = useRatingStarColor();
  const shown = formatAverageRating(value, scale);
  return (
    <View accessibilityRole="image" accessibilityLabel={`Nota média ${shown} de ${scale}`} className="flex-row items-center gap-1">
      <Icon name="star" size={15} strokeWidth={0} fill color={star} />
      <Text className={`tabular font-semibold ${className}`}>{shown}</Text>
    </View>
  );
}

function AnimatedStar({ index, value, size }: { index: number; value: { get: () => number }; size: number }) {
  const star = useRatingStarColor();
  const shown = useDerivedValue(() => {
    const v = value.get();
    return v >= (index + 1) * 2 ? 1 : v === index * 2 + 1 ? 0.5 : 0;
  });
  const clip = useAnimatedStyle(() => ({ transform: [{ translateX: (shown.get() - 1) * size }] }));
  const art = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - shown.get()) * size }] }));
  const outline = useAnimatedStyle(() => ({ opacity: value.get() >= (index + 1) * 2 ? 0 : 1 }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={outline}>
        <Icon name="star" size={size} strokeWidth={1.5} color="label-2" />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size, overflow: 'hidden' }, clip]}>
        <Animated.View style={art}>
          <Icon name="star" size={size} strokeWidth={0} fill color={star} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export function RatingInput({ value, onChange, label, compact }: { value: number | null; onChange: (value: number | null) => void; label: string; compact?: boolean }) {
  const [scale] = useRatingScale();
  const numbers = scale === 10;
  const v = useSharedValue(value ?? 0);
  const width = useSharedValue(1);
  useEffect(() => {
    v.set(value ?? 0);
  }, [value, v]);
  const commit = (next: number) => {
    if (next !== value) onChange(next);
  };
  const at = (x: number) => {
    'worklet';
    return Math.min(LOG_RATING_MAX, Math.max(1, Math.ceil((x / width.get()) * LOG_RATING_MAX)));
  };
  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      v.set(at(e.x));
    },
    onUpdate: (e) => {
      const next = at(e.x);
      if (next !== v.get()) {
        v.set(next);
        scheduleOnRN(haptic.tick);
      }
    },
    onDeactivate: () => {
      scheduleOnRN(commit, v.get());
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      const next = at(e.x);
      v.set(next);
      scheduleOnRN(haptic.tick);
      scheduleOnRN(commit, next);
    },
  });
  const gesture = useCompetingGestures(pan, tap);
  const fill = useButtonFill();
  const size = compact ? 24 : 32;
  return (
    <View className={`min-w-0 flex-row items-center gap-1 ${numbers ? 'w-full' : ''}`}>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: scale, now: (value || 0) / ratingFromScale(1, scale), text: value ? spokenRating(value, scale) : 'Sem nota' }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            const cur = value || 0;
            const next = e.nativeEvent.actionName === 'increment' ? cur + 1 : cur - 1;
            onChange(next <= 0 ? null : Math.min(LOG_RATING_MAX, next));
          }}
          onLayout={(e) => width.set(Math.max(1, e.nativeEvent.layout.width))}
          className={`h-11 flex-row items-center ${numbers ? `min-w-0 flex-1 ${compact ? 'max-w-64' : 'max-w-96'}` : 'shrink-0'}`}
        >
          {numbers
            ? Array.from({ length: LOG_RATING_MAX }, (_, i) => {
                const option = i + 1;
                const on = option === value;
                return (
                  <View key={option} className="h-full flex-1 items-center justify-center">
                    <View className={`items-center justify-center rounded-full ${compact ? 'h-7 w-full' : 'size-8'} ${on && !fill.fill ? 'bg-accent' : ''}`}>
                      {on && fill.fill ? <Paint fill={fill.fill} radius={999} /> : null}
                      <Text className={`tabular ${compact ? 'text-footnote' : 'text-body'} ${on || (value && option < value) ? 'font-semibold' : ''} ${on ? '' : value && option < value ? 'text-accent-text' : 'text-label-2'}`} style={on ? { color: fill.ink } : undefined}>
                        {option}
                      </Text>
                    </View>
                  </View>
                );
              })
            : Array.from({ length: 5 }, (_, i) => (
                <View key={i} className={`items-center justify-center ${compact ? 'h-11 w-9' : 'size-11'}`}>
                  <AnimatedStar index={i} value={v} size={size} />
                </View>
              ))}
        </View>
      </GestureDetector>
      <Press label={`Limpar ${label}`} feedback="none" hitSlop={6} onPress={() => onChange(null)} disabled={!value} className={`ml-auto size-8 items-center justify-center rounded-full ${value ? '' : 'opacity-0'}`}>
        <Icon name="x" size={16} color="label-3" />
      </Press>
    </View>
  );
}
