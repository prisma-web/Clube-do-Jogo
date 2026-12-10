import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { QUICK_DECK_ENTRANCE as E, quickCardSeed, type RankingItem } from '@clube-do-jogo/domain';
import type { CardArt } from '../quick-voting';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';
import { cardRadius } from './CardSurface';
import { flipPose, frontShowing, mixPose, offPose, phase, pileDepthOffset, PILE_PERSPECTIVE, stackDim, stackPose, tightPose, type CardPose } from './entrance';

const dealEasing = Easing.bezierFn(0.18, 0.9, 0.28, 1.04);
const fanEasing = Easing.bezierFn(0.3, 1.25, 0.5, 1);
const fadeEasing = Easing.bezierFn(0, 0, 0.58, 1);

export interface EntranceCard {
  item: RankingItem;
  art: CardArt;
}

function cardPose(t: number, depth: number, seed: number): CardPose {
  'worklet';
  const tight = tightPose(seed);
  const dealt = mixPose(offPose(seed), tight, dealEasing(phase(t, E.dealStart + depth * E.dealStagger, E.dealDuration)));
  return mixPose(dealt, stackPose(depth), fanEasing(phase(t, E.fanAt, E.fanDuration)));
}

function PileSide({ card, depth, side, width, height, clock }: { card: EntranceCard; depth: number; side: 'front' | 'back'; width: number; height: number; clock: SharedValue<number> }) {
  const seed = quickCardSeed(card.item.game.id);
  const pivot = height / 2;
  const sideStyle = useAnimatedStyle(() => {
    const t = clock.get();
    const flip = flipPose(phase(t, E.flipAt, E.flipDuration));
    const thick = pileDepthOffset(depth, flip.angle);
    const pose = cardPose(t, depth, seed);
    const showing = frontShowing(flip.angle) === (side === 'front');
    return {
      opacity: showing ? 1 : 0,
      transform: [
        { perspective: PILE_PERSPECTIVE },
        { translateY: -flip.lift },
        { rotate: `${flip.tilt}deg` },
        { scale: flip.scale * thick.scale },
        { translateX: thick.x },
        { rotateY: `${flip.angle + (side === 'back' ? 180 : 0)}deg` },
        { translateX: pose.x },
        { translateY: pose.y + pivot },
        { rotate: `${pose.r}deg` },
        { scale: pose.s },
        { translateY: -pivot },
      ],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({ opacity: fadeEasing(phase(clock.get(), E.fanAt, E.fanDuration)) * stackDim(depth) }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 100 - depth }, sideStyle]}>
      {side === 'front' ? (
        <>
          <CardFace item={card.item} cover={card.art.cover} layout={card.art.layout} ratio={card.art.ratio} width={width} tilt={null} foil={depth === 0} />
          {depth > 0 ? <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { borderRadius: cardRadius(width) }, dimStyle]} /> : null}
        </>
      ) : (
        <CardBack width={width} tilt={null} foil={false} />
      )}
    </Animated.View>
  );
}

export function DeckEntrance({ cards, width, height, clock }: { cards: readonly EntranceCard[]; width: number; height: number; clock: SharedValue<number> }) {
  return (
    <Animated.View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {cards.map((card, depth) => (
        <PileSide key={`back:${card.item.game.id}`} card={card} depth={depth} side="back" width={width} height={height} clock={clock} />
      ))}
      {cards.map((card, depth) => (
        <PileSide key={`front:${card.item.game.id}`} card={card} depth={depth} side="front" width={width} height={height} clock={clock} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: '#000000' },
});
