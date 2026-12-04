import { View } from 'react-native';
import { GameTiles } from '@/features/diary/GameTiles';
import { RegistroActions } from '@/features/diary/RegistroActions';
import type { DiaryGame } from '@/state/diary-queries';
import { spacing } from '@/theme';

export function CycleActions({ game }: { game: DiaryGame }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <RegistroActions game={game} />
      <GameTiles game={game} />
    </View>
  );
}
