import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { REVEAL_PACK, revealDuration, revealFlip, revealPackLabels, type RevealCard } from '@clube-do-jogo/domain';
import { useColor } from '@/theme';
import { feedback, Text } from '@/ui/base';
import { BrandMark } from '@/ui/brand-mark';
import { Button } from '@/ui/button';
import { bounded } from '@/ui/bounded';
import { useCalm } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';

const WIDTH = 56;

function PackCard({ card, index, elapsed, glow }: { card: RevealCard; index: number; elapsed: SharedValue<number>; glow: SharedValue<number> }) {
  const accent = useColor('accent');
  const back = useAnimatedStyle(() => {
    const p = revealFlip(elapsed.get(), index);
    return { opacity: p < 0.5 ? 1 : 0, transform: [{ perspective: 600 }, { rotateY: `${p * 180}deg` }] };
  });
  const face = useAnimatedStyle(() => {
    const p = revealFlip(elapsed.get(), index);
    return { opacity: p < 0.5 ? 0 : 1, transform: [{ perspective: 600 }, { rotateY: `${(p - 1) * 180}deg` }] };
  });
  const halo = useAnimatedStyle(() => ({ opacity: glow.get() }));
  return (
    <View accessible accessibilityLabel={card.title} style={{ width: WIDTH }} className="items-center gap-1">
      <View style={{ width: WIDTH, aspectRatio: 3 / 4 }}>
        {card.glows ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 8, boxShadow: `0 0 18px 4px ${accent}` }, halo]} /> : null}
        <Animated.View style={[StyleSheet.absoluteFill, face]}>
          <Poster thumb src={card.image} title={card.title} width={WIDTH} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, back]} className="items-center justify-center rounded-[8px] border-hairline border-separator bg-fill-3">
          <BrandMark size={32} dotStyles={[]} />
        </Animated.View>
      </View>
      <Text numberOfLines={1} className="text-caption2 text-label-2">
        {card.title}
      </Text>
    </View>
  );
}

export function RevealPack({ cards }: { cards: readonly RevealCard[] }) {
  const calm = useCalm();
  const [open, setOpen] = useState(false);
  const elapsed = useSharedValue(0);
  const glow = useSharedValue(0);
  const toggle = () => {
    const next = !open;
    const total = revealDuration(cards.length);
    setOpen(next);
    if (next) feedback('complete');
    elapsed.set(next ? (calm ? total : withTiming(total, { duration: total, easing: Easing.linear })) : 0);
    glow.set(next ? withDelay(calm ? 0 : total, withTiming(1, { duration: REVEAL_PACK.glowMs })) : 0);
  };
  return (
    <Card>
      <View className="gap-3 p-3">
        <Text className="text-headline">{revealPackLabels.title}</Text>
        <View className="flex-row justify-center gap-2">
          {bounded(cards, REVEAL_PACK.cards).map((card, index) => (
            <PackCard key={card.id} card={card} index={index} elapsed={elapsed} glow={glow} />
          ))}
        </View>
        <Button size="sm" title={open ? revealPackLabels.close : revealPackLabels.open} onPress={toggle} />
      </View>
    </Card>
  );
}
