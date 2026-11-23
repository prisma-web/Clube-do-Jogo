import { forwardRef } from 'react';
import { Platform, TextInput } from 'react-native';
import { normalizeTotpCode } from '@clube-do-jogo/data';
import { radii, spacing, themedStyles, useThemeColors } from '@/theme';

/**
 * Six-digit authenticator code. Pasted text keeps only its digits ("123 456" → "123456"), and the
 * system offers the code from an authenticator or password manager: `oneTimeCode` on iOS, the
 * authenticator-app hint on Android.
 */
export const TotpCodeInput = forwardRef<TextInput, {
  value: string;
  onChange(code: string): void;
  onComplete?(code: string): void;
  editable?: boolean;
  autoFocus?: boolean;
  accessibilityLabel?: string;
}>(function TotpCodeInput({ value, onChange, onComplete, editable = true, autoFocus, accessibilityLabel }, ref) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={text => {
        const code = normalizeTotpCode(text);
        onChange(code);
        if (code.length === 6 && code !== value) onComplete?.(code);
      }}
      editable={editable}
      autoFocus={autoFocus}
      placeholder="000000"
      placeholderTextColor={colors.zinc600}
      keyboardType="number-pad"
      inputMode="numeric"
      textContentType="oneTimeCode"
      autoComplete={Platform.OS === 'android' ? '2fa-app-otp' : 'one-time-code'}
      importantForAutofill="yes"
      autoCorrect={false}
      autoCapitalize="none"
      spellCheck={false}
      returnKeyType="done"
      selectTextOnFocus
      style={styles.input}
      accessibilityLabel={accessibilityLabel ?? 'Código de seis dígitos'}
    />
  );
});

const useStyles = themedStyles(colors => ({
  input: {
    height: 56,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceDeep,
    paddingHorizontal: spacing.lg,
    color: colors.foreground,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
}));
