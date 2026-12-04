import { useState } from 'react';
import { Alert, Text, TextInput } from 'react-native';
import { followRequestLabels } from '@clube-do-jogo/domain';
import { Button } from '@/components/Button';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { useSheetLayer } from '@/hooks/use-sheet-layer';
import { useProfileStats } from '@/state/diary-queries';
import { useRemoveFollower } from '@/state/follow-queries';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';
import { shareProfile } from './share-profile';
import { useBlock, useReport, useSharedClub } from './use-profile-safety';

const REASON_MIN = 5;
const REASON_MAX = 2000;

export function ProfileMenu({ profileId, name, onClose }: { profileId: string; name: string; onClose: () => void }) {
  const styles = useStyles();
  const block = useBlock(profileId);
  const club = useSharedClub(profileId);
  const stats = useProfileStats(profileId);
  const remove = useRemoveFollower();
  const { layer, open } = useSheetLayer<'menu' | 'report'>('menu');

  function confirmBlock() {
    Alert.alert(`Bloquear ${name}?`, 'Vocês deixam de se seguir e de ver o perfil um do outro.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Bloquear',
        style: 'destructive',
        onPress: () => block.mutate(true, {
          onSuccess: onClose,
          onError: () => Alert.alert('Não foi possível bloquear', 'Tente novamente em instantes.'),
        }),
      },
    ]);
  }

  if (layer === 'report' && club.data) return <ReportSheet profileId={profileId} clubId={club.data} name={name} onClose={onClose} />;
  if (layer !== 'menu') return null;
  return (
    <Sheet visible title={name} onClose={onClose}>
      <SheetScrollView contentContainerStyle={styles.rows}>
        <SheetRow icon="share-outline" label="Compartilhar perfil" onPress={() => void shareProfile(profileId)} />
        {stats.data?.visible && stats.data.follows_me ? (
          <SheetRow
            icon="person-remove-outline"
            label={followRequestLabels.remove}
            disabled={remove.isPending}
            onPress={() => remove.mutate(profileId, {
              onSuccess: onClose,
              onError: () => Alert.alert('Não foi possível remover', 'Tente novamente em instantes.'),
            })}
          />
        ) : null}
        <SheetRow icon="ban-outline" label="Bloquear" disabled={block.isPending} onPress={confirmBlock} />
        {club.data ? <SheetRow icon="flag-outline" label="Denunciar" onPress={() => open('report')} /> : null}
      </SheetScrollView>
    </Sheet>
  );
}

function ReportSheet({ profileId, clubId, name, onClose }: { profileId: string; clubId: string; name: string; onClose: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const report = useReport(profileId);
  const [reason, setReason] = useState('');
  const text = reason.trim();

  return (
    <Sheet visible title={`Denunciar ${name}`} description="A denúncia vai para a administração do clube." onClose={onClose} dirty={Boolean(text) && !report.isPending}>
      <SheetScrollView contentContainerStyle={styles.form}>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="O que aconteceu?"
          placeholderTextColor={colors.zinc500}
          accessibilityLabel="Motivo da denúncia"
          maxLength={REASON_MAX}
          multiline
          autoFocus
          style={styles.input}
        />
        {report.isError ? <Text style={styles.error}>Não foi possível enviar. Tente novamente.</Text> : null}
        <Button
          label="Enviar denúncia"
          disabled={text.length < REASON_MIN}
          loading={report.isPending}
          onPress={() => report.mutate({ clubId, reason: text }, {
            onSuccess: () => Alert.alert('Denúncia enviada', undefined, [{ text: 'OK', onPress: onClose }]),
          })}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  rows: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  form: { gap: spacing.md, padding: spacing.lg },
  input: { minHeight: 112, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft, color: colors.foreground, fontSize: 16, textAlignVertical: 'top' },
  error: { fontSize: 14, color: colors.red300 },
}));
