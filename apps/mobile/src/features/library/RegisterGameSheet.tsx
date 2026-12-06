import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GameListRow } from '@/components/GameListRow';
import { Sheet, SheetFlatList } from '@/components/Sheet';
import { LoadingState } from '@/components/StateViews';
import { useGameActions } from '@/features/diary/game-actions-context';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { SHEET_SWITCH_MS } from '@/hooks/use-sheet-layer';
import type { DiaryGame } from '@/state/diary-queries';
import { useDiscoveryPages } from '@/state/library-queries';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

export function RegisterGameSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState('');
  function close() {
    setDraft('');
    onClose();
  }
  return (
    <Sheet visible={visible} title="Registrar um jogo" onClose={close} fullHeight>
      <GamePicker draft={draft} setDraft={setDraft} onPick={close} />
    </Sheet>
  );
}

function GamePicker({ draft, setDraft, onPick }: { draft: string; setDraft: (value: string) => void; onPick: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const actions = useGameActions();
  const search = useDebouncedValue(draft.trim(), 300);
  const results = useDiscoveryPages('popular', { search: search || undefined });
  const items = results.data?.pages.flatMap(page => page.items).slice(0, 30) ?? [];
  const pick = (game: DiaryGame) => {
    onPick();
    setTimeout(() => actions.openMenu(game), SHEET_SWITCH_MS);
  };
  return (
    <View style={styles.picker}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.zinc500} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Buscar jogo"
          placeholderTextColor={colors.zinc600}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar jogo"
        />
      </View>
      {results.isLoading ? <LoadingState /> : null}
      <SheetFlatList
        data={items}
        keyboardShouldPersistTaps="handled"
        keyExtractor={item => item.game.id}
        style={styles.results}
        renderItem={({ item }) => <GameListRow game={item.game} onPress={pick} info />}
      />
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  picker: { padding: spacing.lg, gap: spacing.md, flex: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 44, borderRadius: radii.full, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceDeep },
  input: { flex: 1, color: colors.foreground, fontSize: 15 },
  results: { flex: 1 },
}));
