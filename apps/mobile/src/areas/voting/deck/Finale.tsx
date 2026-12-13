import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { BlendMode, Canvas, FilterMode, MipmapMode, Picture, Skia } from '@shopify/react-native-skia';
import { Easing, useAnimatedReaction, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '@/ui/base';
import type { BackSprite } from './card-ink';
import { phase } from './entrance';
import { placeConfetti, placePops, tossedCard } from './finale-motion';
import type { Burst } from './particles';
import { DECK_FINALE } from './style';

const tick = () => haptic.tick();

export function Finale({ burst, back, width, height, cardWidth, cardHeight, markX, markY }: {
  burst: Burst;
  back: BackSprite | null;
  width: number;
  height: number;
  cardWidth: number;
  cardHeight: number;
  markX: number;
  markY: number;
}) {
  const clock = useSharedValue(0);
  const [over, setOver] = useState(false);
  const tools = useMemo(() => ({ recorder: Skia.PictureRecorder(), bounds: Skia.XYWHRect(0, 0, width, height) }), [height, width]);

  useEffect(() => {
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(setOver, true);
    };
    clock.set(withTiming(DECK_FINALE.life, { duration: DECK_FINALE.life, easing: Easing.linear }, done));
  }, [clock]);

  useAnimatedReaction(
    () => clock.get(),
    (now, before) => {
      for (const pop of DECK_FINALE.pops) {
        if (pop.at > 0 && (before ?? 0) < pop.at && now >= pop.at) scheduleOnRN(tick);
      }
    },
  );

  const picture = useDerivedValue(() => {
    const t = clock.get();
    const canvas = tools.recorder.beginRecording(tools.bounds);
    const ring = phase(t, 0, DECK_FINALE.ringLife);
    if (ring > 0 && ring < 1) {
      burst.ring.setAlphaf(1 - ring);
      burst.ring.setStrokeWidth(2 + 10 * (1 - ring));
      canvas.drawCircle(markX, markY, width * (0.08 + 0.45 * (1 - (1 - ring) * (1 - ring))), burst.ring);
    }
    if (back) {
      back.paint.setAlphaf(1);
      for (let i = 0; i < DECK_FINALE.cards; i++) {
        const card = tossedCard(i, t, width, height);
        if (!card.shown) continue;
        canvas.save();
        canvas.translate(card.x, card.y);
        canvas.rotate((card.turn * 180) / Math.PI, 0, 0);
        canvas.scale(DECK_FINALE.cardScale, DECK_FINALE.cardScale);
        canvas.translate(-cardWidth / 2, -cardHeight / 2);
        canvas.drawImageRectOptions(back.image, back.source, back.room, FilterMode.Linear, MipmapMode.None, back.paint);
        canvas.restore();
      }
    }
    placeConfetti(burst.confetti.xforms, t, width, height);
    canvas.drawAtlas(burst.atlas, burst.confetti.sources, burst.confetti.xforms, burst.paint, BlendMode.Modulate, burst.confetti.colors);
    placePops(burst.pops.xforms, t, width, height, markX, markY);
    canvas.drawAtlas(burst.atlas, burst.pops.sources, burst.pops.xforms, burst.paint, BlendMode.Modulate, burst.pops.colors);
    return tools.recorder.finishRecordingAsPicture();
  }, [tools, burst, back, width, height, cardWidth, cardHeight, markX, markY]);

  if (over) return null;
  return (
    <Canvas pointerEvents="none" style={[styles.canvas, { width, height }]}>
      <Picture picture={picture} />
    </Canvas>
  );
}

const styles = StyleSheet.create({
  canvas: { position: 'absolute', left: 0, top: 0 },
});
