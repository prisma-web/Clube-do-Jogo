import { View } from 'react-native';
import { gameActions, latestRegistro } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import type { DiaryGame } from '@/state/diary-queries';
import { useGameRegistros } from '@/state/registro-queries';
import { decorSquare, radii, spacing, themedStyles } from '@/theme';
import { useGameActions } from './game-actions-context';

export function RegistroActions({ game, onInstant }: { game: DiaryGame; onInstant?: () => void }) {
  const styles = useStyles();
  const { run } = useGameActions();
  const { data, isError, refetch } = useGameRegistros(game.id);
  return (
    <View style={styles.row}>
      {data ? gameActions(data.status, latestRegistro(data.registros)).map(action => (
        <Button
          key={action.id}
          label={action.label}
          variant={action.primary ? 'primary' : 'secondary'}
          onPress={() => {
            if (!action.opensForm) onInstant?.();
            run(game, action);
          }}
          style={styles.button}
        />
      )) : isError ? <Button label="Tentar de novo" variant="secondary" onPress={() => void refetch()} style={styles.button} /> : null}
    </View>
  );
}

const useStyles = themedStyles((_colors, { decor }) => ({
  row: { minHeight: 48, flexDirection: 'row', gap: spacing.sm },
  button: { flexGrow: 1, flexShrink: 1, paddingHorizontal: spacing.sm, borderRadius: radii.full, ...decorSquare(decor) },
}));
