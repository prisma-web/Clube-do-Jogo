import { Text } from 'react-native';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { ThemePicker } from '@/features/settings/ThemePicker';
import { useProfileShowcase, useSaveProfileTheme } from '@/state/diary-queries';
import { useUnlockedThemeIds } from '@/state/reward-queries';
import { spacing, themedStyles } from '@/theme';

export function ProfileThemeSheet({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const theme = useProfileShowcase().data?.theme ?? null;
  const unlockedThemeIds = useUnlockedThemeIds();
  const save = useSaveProfileTheme();
  return (
    <Sheet
      visible
      title="Tema do perfil"
      description="Quem abre seu perfil vê o app neste tema enquanto estiver nele. Ao sair, volta ao tema de cada um."
      onClose={onClose}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        {save.error ? <Text style={styles.error}>{save.error.message}</Text> : null}
        <SheetRow
          icon="person-outline"
          label="Nenhum: cada um vê no próprio tema"
          selected={!theme}
          disabled={save.isPending}
          onPress={() => save.mutate(null)}
        />
        <ThemePicker value={theme} unlockedThemeIds={unlockedThemeIds} saving={save.isPending} onSelect={themeId => save.mutate(themeId)} />
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  content: { padding: spacing.lg, gap: spacing.md },
  error: { fontSize: 13, color: colors.red300 },
}));
