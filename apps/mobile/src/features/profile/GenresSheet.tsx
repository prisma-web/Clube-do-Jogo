import { useState } from 'react';
import { Text, View } from 'react-native';
import { FAVORITE_GENRES_MAX, PROFILE_GENRES, toggleGenre, type ProfileGenre } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { useProfileShowcase, useSaveFavoriteGenres } from '@/state/diary-queries';
import { spacing, themedStyles } from '@/theme';
import { useFreshRead } from './use-fresh-read';

export function GenresSheet({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const showcase = useProfileShowcase();
  const save = useSaveFavoriteGenres();
  const [initial, setInitial] = useState<readonly ProfileGenre[]>([]);
  const [genres, setGenres] = useState<ProfileGenre[]>([]);
  const dirty = genres.join() !== initial.join();
  const fresh = useFreshRead(async () => {
    const { data, isSuccess } = await showcase.refetch();
    if (!isSuccess) return false;
    setInitial(data.genres);
    setGenres(data.genres);
    return true;
  });

  return (
    <Sheet
      visible
      title="Gêneros preferidos"
      description={`Escolha até ${FAVORITE_GENRES_MAX}. Eles aparecem no seu perfil.`}
      onClose={onClose}
      dirty={dirty && !save.isPending}
      footer={<Button label="Salvar gêneros" disabled={!dirty} loading={save.isPending} onPress={() => save.mutate(genres, { onSuccess: onClose })} />}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        {fresh.failed ? <ErrorState message="Não foi possível carregar seus gêneros. Confira sua conexão." onRetry={fresh.retry} /> : null}
        {!fresh.ready && !fresh.failed ? <LoadingState /> : null}
        {save.error ? <Text style={styles.error}>{save.error.message}</Text> : null}
        {fresh.ready ? (
          <View style={styles.chips}>
            {PROFILE_GENRES.map(({ key, label }) => (
              <Chip key={key} label={label} selected={genres.includes(key)} onPress={() => setGenres(current => toggleGenre(current, key))} />
            ))}
          </View>
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  content: { padding: spacing.lg, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: 10 },
  error: { fontSize: 13, color: colors.red300 },
}));
