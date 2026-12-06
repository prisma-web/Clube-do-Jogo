import type { Ref } from 'react';
import { Pressable, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SPOILER_HINT_MAX_LENGTH, spoilerLabels } from '@clube-do-jogo/domain';
import { pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

export type SpoilerDraft = { enabled: boolean; hint: string };

export function MessageComposer({ ref, body, onBody, spoiler, onSpoiler, context, onCancelContext, sending, error, onSend }: {
  ref?: Ref<TextInputInstance>;
  body: string;
  onBody: (value: string) => void;
  spoiler: SpoilerDraft;
  onSpoiler: (draft: SpoilerDraft) => void;
  context: { title: string; text: string } | null;
  onCancelContext: () => void;
  sending: boolean;
  error?: string;
  onSend: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const blocked = !body.trim() || sending;
  return (
    <View style={styles.composer}>
      {context ? (
        <View style={styles.context}>
          <View style={styles.contextText}>
            <Text style={styles.contextTitle} numberOfLines={1}>{context.title}</Text>
            <Text style={styles.contextBody} numberOfLines={1}>{context.text}</Text>
          </View>
          <Pressable onPress={onCancelContext} accessibilityRole="button" accessibilityLabel="Cancelar" style={pressedStyle(styles.icon)}>
            <Ionicons name="close" size={20} color={colors.zinc300} />
          </Pressable>
        </View>
      ) : null}
      {spoiler.enabled ? (
        <TextInput
          value={spoiler.hint}
          onChangeText={hint => onSpoiler({ enabled: true, hint })}
          maxLength={SPOILER_HINT_MAX_LENGTH}
          placeholder={spoilerLabels.hintPlaceholder}
          placeholderTextColor={colors.zinc500}
          style={[styles.input, styles.hint]}
          testID="timeline-composer-spoiler-hint"
          accessibilityLabel={spoilerLabels.hintPlaceholder}
        />
      ) : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <View style={styles.row}>
        <Pressable
          onPress={() => onSpoiler({ enabled: !spoiler.enabled, hint: spoiler.hint })}
          accessibilityRole="switch"
          accessibilityLabel={spoilerLabels.toggle}
          accessibilityState={{ checked: spoiler.enabled }}
          style={pressedStyle(styles.icon)}
        >
          <Ionicons name={spoiler.enabled ? 'eye-off' : 'eye-off-outline'} size={22} color={spoiler.enabled ? colors.amber300 : colors.zinc400} />
        </Pressable>
        <TextInput
          ref={ref}
          value={body}
          onChangeText={onBody}
          placeholder="Mensagem"
          placeholderTextColor={colors.zinc500}
          multiline
          style={styles.input}
          testID="timeline-composer-input"
          accessibilityLabel="Escrever mensagem"
        />
        <Pressable
          onPress={onSend}
          disabled={blocked}
          accessibilityRole="button"
          accessibilityLabel="Enviar"
          accessibilityState={{ disabled: blocked, busy: sending }}
          style={pressedStyle(styles.send, blocked ? styles.sendBlocked : styles.sendReady)}
        >
          <Ionicons name="send" size={18} color={blocked ? colors.zinc400 : colors.primaryOn} />
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  composer: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: spacing.sm, backgroundColor: colors.card },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  input: { flex: 1, minHeight: 44, maxHeight: 132, borderRadius: 22, backgroundColor: colors.surfaceSoft, paddingHorizontal: spacing.lg, paddingVertical: 10, fontSize: 16, color: colors.foreground },
  hint: { flex: 0 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  send: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  sendReady: { backgroundColor: colors.violet500 },
  sendBlocked: { backgroundColor: colors.surfaceSoft },
  context: { flexDirection: 'row', alignItems: 'center', borderRadius: radii.md, backgroundColor: colors.surfaceSoft, paddingLeft: spacing.md },
  contextText: { flex: 1, minWidth: 0 },
  contextTitle: { fontSize: 13, fontWeight: '700', color: colors.foreground },
  contextBody: { fontSize: 13, color: colors.zinc300 },
  error: { fontSize: 13, color: colors.red300, paddingHorizontal: spacing.sm },
}));
