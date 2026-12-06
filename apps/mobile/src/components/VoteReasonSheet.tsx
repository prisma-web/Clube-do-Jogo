import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { Sheet, SheetScrollView } from './Sheet';
import { Button } from './Button';
import { VOTE_REASON_TEXT_MAX, voteReasonAnswer, voteReasonLabels, voteReasonNeedsText, type VoteReason } from '@clube-do-jogo/domain';

export const voteReasons: Array<{ value: VoteReason; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'played_before', label: voteReasonLabels.played_before, icon: 'refresh-outline' },
  { value: 'cannot_run', label: voteReasonLabels.cannot_run, icon: 'desktop-outline' },
  { value: 'too_expensive', label: voteReasonLabels.too_expensive, icon: 'pricetag-outline' },
  { value: 'too_long', label: voteReasonLabels.too_long, icon: 'hourglass-outline' },
  { value: 'played_similar', label: voteReasonLabels.played_similar, icon: 'copy-outline' },
  { value: 'other', label: voteReasonLabels.other, icon: 'create-outline' },
];

export { voteReasonLabel } from '@clube-do-jogo/domain';

export function VoteReasonSheet({ visible, initialReason, initialText, onClose, onConfirm }: {
  visible: boolean;
  initialReason?: VoteReason | null;
  initialText?: string | null;
  onClose: () => void;
  onConfirm: (reason: VoteReason, text: string | null) => void;
}) {
  const [reason, setReason] = useState<VoteReason | null>(initialReason || null);
  const [text, setText] = useState(initialText || '');
  const colors = useThemeColors();
  const styles = useStyles();
  const needsText = reason !== null && voteReasonNeedsText(reason);
  const answer = needsText ? voteReasonAnswer(reason, text) : null;
  const dirty = needsText && text !== (initialText || '');

  function pick(value: VoteReason) {
    setReason(value);
    if (!voteReasonNeedsText(value)) onConfirm(value, null);
  }

  return (
    <Sheet visible={visible} title="Por que você não jogaria?" onClose={onClose} dirty={dirty}>
      <SheetScrollView contentContainerStyle={styles.body}>
        {voteReasons.map(option => {
          const selected = reason === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => pick(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={option.label}
              style={[styles.option, selected && styles.optionSelected]}
            >
              <Ionicons name={option.icon} size={18} color={selected ? colors.red300 : colors.zinc400} />
              <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{option.label}</Text>
              {selected ? <Ionicons name="checkmark" size={18} color={colors.red300} /> : null}
            </Pressable>
          );
        })}
        {needsText ? (
          <>
            <TextInput
              value={text}
              onChangeText={value => setText(value.slice(0, VOTE_REASON_TEXT_MAX))}
              placeholder="Conte o motivo"
              placeholderTextColor={colors.zinc600}
              multiline
              numberOfLines={3}
              style={styles.textInput}
              accessibilityLabel="Motivo detalhado"
            />
            <Text style={styles.counter} accessibilityLabel={`${text.length} de ${VOTE_REASON_TEXT_MAX} caracteres`}>{text.length}/{VOTE_REASON_TEXT_MAX}</Text>
          </>
        ) : null}
        <View style={styles.actions}>
          <Button label="Cancelar" variant="secondary" onPress={onClose} style={styles.actionButton} />
          {needsText ? (
            <Button
              label="Enviar"
              variant="danger"
              disabled={!answer}
              onPress={() => answer && onConfirm(answer.reason, answer.text)}
              style={styles.actionButton}
            />
          ) : null}
        </View>
      </SheetScrollView>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  body: { padding: spacing.lg, gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
  },
  optionSelected: { borderColor: colors.red400, backgroundColor: colors.surfaceSoft },
  optionLabel: { ...typography.small, color: colors.zinc300, flex: 1 },
  optionLabelSelected: { color: colors.red300 },
  textInput: {
    minHeight: 80,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    color: colors.foreground,
    padding: spacing.md,
    textAlignVertical: 'top',
    ...typography.body,
  },
  counter: { fontSize: 9, fontWeight: '700', color: colors.zinc500, textAlign: 'right', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.sm },
  actionButton: { flex: 1 },
}));
