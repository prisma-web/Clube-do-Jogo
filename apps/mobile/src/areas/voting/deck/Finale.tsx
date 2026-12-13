import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, FilterMode, MipmapMode, Picture, Skia } from '@shopify/react-native-skia';
import { Easing, useAnimatedReaction, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { haptic } from '@/ui/base';
import type { BackSprite } from './card-ink';
import { impactTime, phase } from './entrance';
import { tossedCard } from './finale-motion';
import { placeDust, placeStreaks, placeWisps } from './particle-motion';
import { drawFlash, drawGlow, drawRing, drawShock, drawSwarm, type Burst } from './particles';
import { DECK_FINALE, DECK_FINALE_BEATS } from './style';

const beatHaptic = (kind: 'tick' | 'light' | 'lift') => haptic[kind]();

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
      for (const beat of DECK_FINALE_BEATS) {
        if ((before ?? 0) < beat.at && now >= beat.at) scheduleOnRN(beatHaptic, beat.haptic);
      }
    },
  );

  const picture = useDerivedValue(() => {
    const f = DECK_FINALE;
    const t = impactTime(clock.get(), f.impactAt, f.hold);
    const canvas = tools.recorder.beginRecording(tools.bounds);
    const unit = width * 0.62;
    const hit = t >= f.impactAt ? 1 - phase(t, f.impactAt, f.kickLife) : 0;
    if (hit > 0) canvas.translate(Math.sin(t * 0.19) * hit * hit * f.kick, Math.cos(t * 0.27) * hit * hit * f.kick);
    if (t < f.impactAt) {
      const built = phase(t, 0, f.impactAt);
      drawGlow(canvas, burst, markX, markY, unit * (0.3 + 0.5 * built), built * built * f.glow);
      drawRing(canvas, burst, markX, markY, unit * (1.4 - 1.25 * built * built), 1.5 + 6 * built, built * f.ring);
      placeWisps(burst.finale.wisps.xforms, t, 0, f.impactAt, markX, markY, unit * 1.3, f.wispSize);
      drawSwarm(canvas, burst, burst.finale.wisps);
    } else {
      drawFlash(canvas, burst, phase(t, f.impactAt, f.flashLife), f.flash);
      placeDust(burst.finale.dust.xforms, t, f.impactAt, f.dustLife, markX, markY, unit, height * 0.2, f.dustSize);
      drawSwarm(canvas, burst, burst.finale.dust);
      drawShock(canvas, burst, markX, markY, unit, phase(t, f.impactAt, f.ringLife), f.ring);
      placeStreaks(burst.finale.streaks.xforms, t, f.impactAt, f.streakLife, markX, markY, unit, f.streakSize);
      drawSwarm(canvas, burst, burst.finale.streaks);
      const settled = phase(t, f.settleAt, f.settleLife);
      if (settled > 0 && settled < 1) drawRing(canvas, burst, markX, markY, unit * (0.18 + 0.5 * settled), 2, (1 - settled) * f.settle);
    }
    if (back) {
      back.paint.setAlphaf(1);
      const reach = (Math.hypot(back.room.width, back.room.height) * f.cardScale) / 2;
      for (let i = 0; i < f.cards; i++) {
        const card = tossedCard(i, t, width, height, markY, reach);
        if (!card.shown) continue;
        canvas.save();
        canvas.translate(card.x, card.y);
        canvas.rotate((card.turn * 180) / Math.PI, 0, 0);
        canvas.scale(f.cardScale, f.cardScale);
        canvas.translate(-cardWidth / 2, -cardHeight / 2);
        canvas.drawImageRectOptions(back.image, back.source, back.room, FilterMode.Linear, MipmapMode.None, back.paint);
        canvas.restore();
      }
    }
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
