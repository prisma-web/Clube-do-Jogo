import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { backFoil } from './card-paint';
import { cardTextures, CardShell, FoilStack, Glare, type Tilt } from './CardSurface';
import { QUICK_CARD_HEIGHT_RATIO } from './QuickVoteCardFace';

export const QuickVoteCardBack = memo(function QuickVoteCardBack({ width, tilt, foil = true }: { width: number; tilt: Tilt | null; foil?: boolean }) {
  const height = width * QUICK_CARD_HEIGHT_RATIO;
  const unit = width / 100;
  return (
    <CardShell width={width} height={height} edge={backFoil.edge} tilt={tilt}>
      <Image source={cardTextures.back} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} />
      {foil ? <FoilStack layers={backFoil.art} width={width} height={height} tilt={tilt} /> : null}
      <View pointerEvents="none" style={[styles.word, { bottom: height * 0.155, gap: unit * 2.4 }]}>
        <View style={[styles.rule, { width: unit * 7 }]} />
        <Text style={[styles.label, { fontSize: unit * 3.9, letterSpacing: unit * 1.6, paddingLeft: unit * 1.6, textShadowOffset: { width: 0, height: unit * 0.45 } }]}>CLUBE DO JOGO</Text>
        <View style={[styles.rule, styles.ruleEnd, { width: unit * 7 }]} />
      </View>
      {foil ? <Glare width={width} height={height} tilt={tilt} /> : null}
    </CardShell>
  );
});

const styles = StyleSheet.create({
  word: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1, experimental_backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.7))' },
  ruleEnd: { transform: [{ scaleX: -1 }] },
  label: { color: '#f1f2f9', fontWeight: '800', textShadowColor: 'rgba(10,9,20,0.85)', textShadowRadius: 0.1 },
});
