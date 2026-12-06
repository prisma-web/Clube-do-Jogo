import { memo } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { openGameLabel, openGameShortLabel } from '@clube-do-jogo/domain';
import { imageArrival } from '@/lib/image-arrival';
import { gameCoverUrl } from '@/lib/media';
import { pressedStyle, useThemeColors } from '@/theme';
import { useOpenGame } from './game-link';

export type CoverGame = { id: string; title: string; image_url: string | null };

export const GameCoverImage = memo(function GameCoverImage({ game, style, opens = true, arrival = false, recycle = false, testID }: {
  game: CoverGame;
  style?: StyleProp<ViewStyle>;
  opens?: boolean;
  arrival?: boolean;
  recycle?: boolean;
  testID?: string;
}) {
  const openGame = useOpenGame();
  const uri = gameCoverUrl(game.image_url);
  const image = (
    <Image
      source={{ uri }}
      recyclingKey={recycle ? game.id : undefined}
      style={styles.fill}
      contentFit="cover"
      accessible={false}
      {...(arrival ? imageArrival(uri) : null)}
    />
  );
  if (!opens) return <View style={[styles.frame, style]} testID={testID}>{image}</View>;
  return (
    <Pressable
      onPress={() => openGame(game.id)}
      accessibilityRole="link"
      accessibilityLabel={openGameLabel(game.title)}
      testID={testID}
      style={pressedStyle(styles.frame, style)}
    >
      {image}
    </Pressable>
  );
});

export function GameInfoButton({ game, style, color }: { game: Pick<CoverGame, 'id' | 'title'>; style?: StyleProp<ViewStyle>; color?: string }) {
  const colors = useThemeColors();
  const openGame = useOpenGame();
  const tint = color ?? colors.zinc400;
  return (
    <Pressable
      onPress={() => openGame(game.id)}
      accessibilityRole="link"
      accessibilityLabel={openGameLabel(game.title)}
      hitSlop={6}
      style={pressedStyle(styles.info, style)}
    >
      <Ionicons name="information-circle-outline" size={18} color={tint} />
      <Text style={[styles.infoLabel, { color: tint }]} numberOfLines={1}>{openGameShortLabel}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  info: { minWidth: 44, minHeight: 44, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', gap: 1 },
  infoLabel: { fontSize: 10, lineHeight: 12, fontWeight: '700' },
});
