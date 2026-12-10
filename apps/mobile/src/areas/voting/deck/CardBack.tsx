import { memo, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { QUICK_CARD_BACK_DOTS } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { QUICK_DECK_BACK, QUICK_DECK_MARK } from '../quick-voting';
import { CardShell, CARD_RATIO, FoilLayer, FoilStack, Glare, type CardTilt } from './CardSurface';
import { BACK_EDGE, BACK_FOIL, BACK_SWEEP } from './paint';

export const CardBack = memo(function CardBack({ width, tilt, foil = true, onDrawn }: { width: number; tilt: CardTilt | null; foil?: boolean; onDrawn?: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= 2) onDrawn?.();
  }, [onDrawn, shown]);
  const showOne = onDrawn ? () => setShown((count) => count + 1) : undefined;
  const height = width * CARD_RATIO;
  const unit = width / 100;
  const mark = unit * 56;
  return (
    <CardShell width={width} height={height} edge={BACK_EDGE} tilt={tilt}>
      <Image source={QUICK_DECK_BACK} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} onDisplay={showOne} />
      <View pointerEvents="none" style={[styles.frame, { left: unit * 4.4, top: unit * 4.4, right: unit * 4.4, bottom: unit * 4.4, borderRadius: unit * 3, boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.26), inset 0 0 0 ${unit * 0.9}px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.3)` }]} />
      {foil ? <FoilStack layers={BACK_FOIL} width={width} height={height} tilt={tilt} /> : null}
      <Image source={QUICK_DECK_MARK} style={{ position: 'absolute', width: mark, height: mark, left: (width - mark) / 2, top: height * 0.43 - mark / 2 }} contentFit="contain" transition={0} onDisplay={showOne} />
      <View pointerEvents="none" style={[styles.word, { bottom: height * 0.155, gap: unit * 2.4 }]}>
        <View style={[styles.rule, { width: unit * 7 }]} />
        <Text maxFontSizeMultiplier={1} style={[styles.label, { fontSize: unit * 3.9, lineHeight: unit * 4.6, letterSpacing: unit * 1.64, paddingLeft: unit * 1.64, textShadowOffset: { width: 0, height: unit * 0.47 } }]}>
          CLUBE DO JOGO
        </Text>
        <View style={[styles.rule, styles.ruleEnd, { width: unit * 7 }]} />
      </View>
      <View pointerEvents="none" style={[styles.dots, { bottom: height * 0.096, gap: unit * 1.6 }]}>
        {QUICK_CARD_BACK_DOTS.map((color) => (
          <View key={color} style={{ width: unit * 1.5, height: unit * 1.5, borderRadius: unit, backgroundColor: color, boxShadow: `inset 0 -${unit * 0.3}px ${unit * 0.4}px rgba(0,0,0,0.35), 0 0 ${unit * 0.8}px ${color}` }} />
        ))}
      </View>
      {foil ? <FoilLayer layer={BACK_SWEEP} width={width} height={height} tilt={tilt} /> : null}
      {foil ? <Glare width={width} height={height} tilt={tilt} /> : null}
    </CardShell>
  );
});

const styles = StyleSheet.create({
  frame: { position: 'absolute' },
  word: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1, experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.7))' },
  ruleEnd: { transform: [{ scaleX: -1 }] },
  label: { color: '#f1f2f9', fontWeight: '800', textShadowColor: 'rgba(10,9,20,0.85)', textShadowRadius: 0.1 },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center' },
});
