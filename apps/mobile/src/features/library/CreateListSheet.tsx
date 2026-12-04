import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { DIARY_VISIBILITY_LABELS, type DiaryVisibility } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { useCreateList, useDiaryVisibility } from '@/state/diary-queries';
import { radii, spacing, themedStyles } from '@/theme';

const VISIBILITIES = Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[];

export function CreateListSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const router = useRouter();
  const create = useCreateList();
  const [title, setTitle] = useState('');
  const preferred = useDiaryVisibility();
  const [choice, setChoice] = useState<DiaryVisibility | null>(null);
  const visibility = choice ?? preferred.data ?? 'followers';
  const name = title.trim();

  function close() {
    setTitle('');
    setChoice(null);
    create.reset();
    onClose();
  }

  function save() {
    if (!name || create.isPending) return;
    create.mutate({ title: name, visibility }, {
      onSuccess: list => {
        close();
        router.push({ pathname: '/(app)/listas/[id]', params: { id: list.id } });
      },
    });
  }

  return (
    <Sheet
      visible={visible}
      title="Criar lista"
      onClose={close}
      dirty={Boolean(name)}
      footer={<Button label="Criar lista" onPress={save} disabled={!name} loading={create.isPending} />}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Nome da lista"
          placeholderTextColor={styles.placeholder.color}
          maxLength={100}
          returnKeyType="done"
          onSubmitEditing={save}
          accessibilityLabel="Nome da lista"
          style={styles.input}
        />
        <Text style={styles.label}>Quem pode ver</Text>
        <View style={styles.chips}>
          {VISIBILITIES.map(value => (
            <Chip key={value} label={DIARY_VISIBILITY_LABELS[value]} selected={visibility === value} onPress={() => setChoice(value)} />
          ))}
        </View>
        {create.error ? <Text style={styles.error}>{create.error.message}</Text> : null}
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  content: { padding: spacing.lg, gap: spacing.md },
  input: { height: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceDeep, paddingHorizontal: spacing.md, color: colors.foreground, fontSize: 15 },
  placeholder: { color: colors.zinc600 },
  label: { fontSize: 14, fontWeight: '700', color: colors.zinc300 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  error: { fontSize: 13, color: colors.red300 },
}));
