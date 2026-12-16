import { memo, type ComponentProps } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { BRAND_BUBBLE, BRAND_BUTTONS, BRAND_HALF, BRAND_INK, BRAND_SHAPE } from '@clube-do-jogo/domain';

export const BrandBubble = memo(function BrandBubble({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`${-BRAND_HALF} ${-BRAND_HALF} ${BRAND_HALF * 2} ${BRAND_HALF * 2}`}>
      <Path d={BRAND_BUBBLE} fill="#fff" stroke="#fff" strokeWidth={BRAND_SHAPE.outline * 2} strokeLinejoin="round" />
      <Path d={BRAND_BUBBLE} fill={BRAND_INK} />
    </Svg>
  );
});

export function BrandMark({ size, dotStyles }: { size: number; dotStyles: readonly ComponentProps<typeof Animated.View>['style'][] }) {
  const unit = size / (BRAND_HALF * 2);
  const dot = BRAND_SHAPE.radius * 2 * unit;
  return (
    <View style={{ width: size, height: size }}>
      <BrandBubble size={size} />
      {BRAND_BUTTONS.map((button, index) => (
        <Animated.View
          key={button.color}
          style={[
            {
              position: 'absolute',
              left: (BRAND_HALF + button.x * BRAND_SHAPE.offset) * unit - dot / 2,
              top: (BRAND_HALF + button.y * BRAND_SHAPE.offset) * unit - dot / 2,
              width: dot,
              height: dot,
              borderRadius: dot / 2,
              backgroundColor: button.color,
            },
            dotStyles[index],
          ]}
        />
      ))}
    </View>
  );
}
