import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image, type ImageRef } from 'expo-image';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { box } from '@/ui/overlayStore';
import { CardBack } from './CardBack';
import { CARD_RATIO } from './CardSurface';

export const BACK_ROOM = 32;

const shots = box<ReadonlyMap<number, ImageRef | null>>(new Map());
const slot = (width: number) => Math.round(width * 10);

export function useBackSnapshot(width: number): ImageRef | null {
  return shots.useValue().get(slot(width)) ?? null;
}

function keep(width: number, shot: ImageRef | null) {
  shots.set(new Map(shots.get()).set(slot(width), shot));
}

export function BackSnapshot({ width }: { width: number }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [drawn, setDrawn] = useState(false);
  const missing = width > 0 && !shots.useValue().has(slot(width));
  useEffect(() => {
    if (!missing || !drawn) return;
    const frame = requestAnimationFrame(() => {
      captureRef(ref, { format: 'png', result: 'tmpfile' })
        .then((uri) => Image.loadAsync(uri).finally(() => releaseCapture(uri)))
        .then(
          (shot) => keep(width, shot),
          () => keep(width, null),
        );
    });
    return () => cancelAnimationFrame(frame);
  }, [drawn, missing, width]);
  if (!missing) return null;
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <View ref={ref} collapsable={false} style={{ width: width + BACK_ROOM * 2, height: width * CARD_RATIO + BACK_ROOM * 2, padding: BACK_ROOM }}>
        <CardBack width={width} tilt={null} foil={false} onDrawn={() => setDrawn(true)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: 0, top: 0, opacity: 0 },
});
