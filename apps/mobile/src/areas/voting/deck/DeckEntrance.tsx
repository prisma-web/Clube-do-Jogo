import { memo, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { QUICK_DECK_ENTRANCE as E, quickCardSeed, type RankingItem } from '@clube-do-jogo/domain';
import { Image, type ImageRef } from 'expo-image';
import type { CardArt } from '../quick-voting';
import { BACK_ROOM, useBackSnapshot } from './BackSnapshot';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';
import { cardRadius } from './CardSurface';
import { flipPose, frontShowing, mixPose, offPose, phase, pileDepthOffset, PILE_PERSPECTIVE, sideOpacity, stackDim, stackPose, tightPose, type CardPose } from './entrance';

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

function Raster({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    <View
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      pointerEvents="none"
      style={{ position: 'absolute', left: -BACK_ROOM, top: -BACK_ROOM, width: width + BACK_ROOM * 2, height: height + BACK_ROOM * 2, padding: BACK_ROOM }}
    >
      {children}
    </View>
  );
}

const PileSide = memo(function PileSide({ item, art, depth, side, width, height, clock, shot }: {
  item: RankingItem;
  art: CardArt;
  depth: number;
  side: 'front' | 'back';
  width: number;
  height: number;
  clock: SharedValue<number>;
  shot: ImageRef | null;
}) {
  const seed = quickCardSeed(item.game.id);
  const pivot = height / 2;
  const sideStyle = useAnimatedStyle(() => {
    const t = clock.get();
    const flip = flipPose(phase(t, E.flipAt, E.flipDuration));
    const thick = pileDepthOffset(depth, flip.angle);
    const pose = cardPose(t, depth, seed);
    const showing = frontShowing(flip.angle) === (side === 'front');
    return {
      opacity: sideOpacity(t, depth, side, showing),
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
        <Raster width={width} height={height}>
          <CardFace item={item} cover={art.cover} layout={art.layout} ratio={art.ratio} width={width} tilt={null} foil={depth === 0} />
        </Raster>
      ) : shot ? (
        <Image source={shot} style={{ position: 'absolute', left: -BACK_ROOM, top: -BACK_ROOM, width: width + BACK_ROOM * 2, height: height + BACK_ROOM * 2 }} contentFit="fill" transition={0} />
      ) : (
        <Raster width={width} height={height}>
          <CardBack width={width} tilt={null} foil={false} />
        </Raster>
      )}
      {side === 'front' && depth > 0 ? <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { borderRadius: cardRadius(width) }, dimStyle]} /> : null}
    </Animated.View>
  );
});

export function DeckEntrance({ cards, width, height, clock }: {
  cards: readonly EntranceCard[];
  width: number;
  height: number;
  clock: SharedValue<number>;
}) {
  const shot = useBackSnapshot(width);
  const [fronts, setFronts] = useState(0);
  useEffect(() => {
    if (fronts >= cards.length) return;
    const frame = requestAnimationFrame(() => setFronts((count) => count + 1));
    return () => cancelAnimationFrame(frame);
  }, [cards.length, fronts]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {cards.map((card, depth) => (
        <PileSide key={`back:${card.item.game.id}`} item={card.item} art={card.art} depth={depth} side="back" width={width} height={height} clock={clock} shot={shot} />
      ))}
      {cards.slice(0, fronts).map((card, depth) => (
        <PileSide key={`front:${card.item.game.id}`} item={card.item} art={card.art} depth={depth} side="front" width={width} height={height} clock={clock} shot={null} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: '#000000' },
});
