import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { QUICK_DECK_ENTRANCE as E, quickCardSeed, type RankingItem } from '@clube-do-jogo/domain';
import { Image } from 'expo-image';
import { gameCoverUrl } from '@/lib/media';
import { cardRadius, CARD_EDGE } from './CardSurface';
import { QuickVoteCardBack } from './QuickVoteCardBack';
import { QuickVoteCardFace, type CardArt } from './QuickVoteCardFace';
import {
  flipPose,
  frontShowing,
  mixPose,
  offPose,
  phase,
  pileDepthOffset,
  PILE_PERSPECTIVE,
  stackDim,
  stackPose,
  tightPose,
  type CardPose,
} from './deck-entrance';

const dealEasing = Easing.bezierFn(0.18, 0.9, 0.28, 1.04);
const fanEasing = Easing.bezierFn(0.3, 1.25, 0.5, 1);
const FULL_FACES = 3;
const fadeEasing = Easing.bezierFn(0, 0, 0.58, 1);

export interface EntranceCard {
  item: RankingItem;
  art: CardArt;
}

function localPose(t: number, depth: number, index: number, seed: number, drop: number): CardPose {
  'worklet';
  const tight = tightPose(seed);
  const dealt = mixPose(offPose(seed, drop), tight, dealEasing(phase(t, E.dealStart + index * E.dealStagger, E.dealDuration)));
  if (depth === 0) return mixPose(dealt, stackPose(0), phase(t, E.fanAt, E.fanDuration));
  return mixPose(dealt, stackPose(depth), fanEasing(phase(t, E.fanAt, E.fanDuration)));
}

function PileSide({ card, depth, index, side, width, height, clock, reduced }: {
  card: EntranceCard;
  depth: number;
  index: number;
  side: 'front' | 'back';
  width: number;
  height: number;
  clock: SharedValue<number>;
  reduced: boolean;
}) {
  const seed = quickCardSeed(card.item.game.id);
  const pivot = height * 0.4;
  const sideStyle = useAnimatedStyle(() => {
    const t = clock.get();
    if (reduced) {
      const pose = stackPose(depth);
      return {
        opacity: side === 'front' ? 1 : 0,
        transform: [{ translateY: pose.y + pivot }, { rotate: `${pose.r}deg` }, { scale: pose.s }, { translateY: -pivot }],
      };
    }
    const flip = flipPose(phase(t, E.flipAt, E.flipDuration));
    const thick = pileDepthOffset(depth, flip.angle);
    const pose = localPose(t, depth, index, seed, height * 1.4);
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
  const dimStyle = useAnimatedStyle(() => ({
    opacity: reduced ? stackDim(depth) : fadeEasing(phase(clock.get(), E.fanAt, E.fanDuration)) * stackDim(depth),
  }));
  const radius = cardRadius(width);
  return (
    <Animated.View pointerEvents="none" style={[styles.side, sideStyle]}>
      {side === 'front' && depth >= FULL_FACES ? (
        <View style={[styles.plain, { borderRadius: radius }]}>
          <Image source={{ uri: gameCoverUrl(card.item.game.image_url) }} style={[styles.plainCover, { borderRadius: radius - CARD_EDGE }]} contentFit="cover" transition={0} />
        </View>
      ) : side === 'front' ? (
        <>
          <QuickVoteCardFace
            item={card.item}
            layout={card.art.kind === 'ready' ? card.art.layout : 'full'}
            ratio={card.art.kind === 'ready' ? card.art.ratio : 0}
            width={width}
            tilt={null}
            foil={depth === 0}
          />
          {depth > 0 ? <Animated.View style={[styles.dim, { borderRadius: radius }, dimStyle]} /> : null}
        </>
      ) : (
        <QuickVoteCardBack width={width} tilt={null} foil={false} />
      )}
    </Animated.View>
  );
}

export function DeckEntrance({ cards, width, height, clock, reduced }: {
  cards: readonly EntranceCard[];
  width: number;
  height: number;
  clock: SharedValue<number>;
  reduced: boolean;
}) {
  const fadeStyle = useAnimatedStyle(() => ({ opacity: reduced ? phase(clock.get(), 0, E.reducedDuration) : 1 }));
  const backs = cards.map((card, depth) => ({ card, depth }));
  const fronts = [...backs].reverse();
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fadeStyle]}>
      {reduced
        ? null
        : backs.map(({ card, depth }) => (
            <PileSide key={`back:${card.item.game.id}`} card={card} depth={depth} index={depth} side="back" width={width} height={height} clock={clock} reduced={reduced} />
          ))}
      {fronts.map(({ card, depth }) => (
        <PileSide key={`front:${card.item.game.id}`} card={card} depth={depth} index={depth} side="front" width={width} height={height} clock={clock} reduced={reduced} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  side: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  plain: { flex: 1, backgroundColor: '#8d929c', overflow: 'hidden' },
  plainCover: { ...StyleSheet.absoluteFill, margin: CARD_EDGE },
});
