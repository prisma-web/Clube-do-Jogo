import { useCallback, useEffect, useState } from 'react';
// Core Clipboard is deprecated but still native in this React Native; no extra native module needed.
import { ActivityIndicator, Alert, Clipboard, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  cancelTotpEnrollment,
  confirmTotpEnrollment,
  listTotpFactors,
  mfaError,
  removeTotpFactor,
  startTotpEnrollment,
  type TotpEnrollment,
  type TotpFactorSummary,
} from '@clube-do-jogo/data';
import { Button } from '@/components/Button';
import { getMobileSupabaseClient } from '@/platform';
import { useApp } from '@/state/app-provider';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { TotpCodeInput } from './TotpCodeInput';
import { canSubmitTotp, cooldownSeconds, totpFailure } from './totp-flow';

type Message = { text: string; tone: 'error' | 'success' } | null;

/** Groups the base32 secret in fours so it can be read and typed on another device. */
function groupedSecret(secret: string) {
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * Two-step verification (TOTP), same rules as the web's /conta/seguranca: list, enroll (abandoned
 * setups are removed first, names stay unique), confirm with the first code, remove.
 */
function clockNow() {
  return Date.now();
}

export function TwoFactorSettings() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { userId, isDemo } = useApp();
  const [factors, setFactors] = useState<TotpFactorSummary[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const client = getMobileSupabaseClient();
    if (!client || !userId || isDemo) return undefined;
    let active = true;
    listTotpFactors(client)
      .then(list => { if (active) setFactors(list); })
      .catch(error => {
        if (!active) return;
        setFactors([]);
        setMessage({ text: mfaError(error, 'Não foi possível consultar os autenticadores.').message, tone: 'error' });
      });
    return () => {
      active = false;
    };
  }, [isDemo, revision, userId]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return undefined;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= cooldownUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  const run = useCallback(async (action: () => Promise<void>, success: string | null, fallback: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ text: success, tone: 'success' });
    } catch (error) {
      setMessage({ text: mfaError(error, fallback).message, tone: 'error' });
    } finally {
      setRevision(value => value + 1);
      setBusy(false);
    }
  }, []);

  if (isDemo || !userId) return null;
  const client = getMobileSupabaseClient();
  if (!client) return null;

  const hasVerified = Boolean(factors?.some(factor => factor.verified));
  const waitSeconds = cooldownSeconds(cooldownUntil, now);

  const start = () => void run(async () => {
    setEnrollment(null);
    setCode('');
    setEnrollment(await startTotpEnrollment(client));
  }, null, 'Não foi possível iniciar a configuração. Tente novamente.');

  const confirm = async (value: string) => {
    if (!enrollment) return;
    const current = clockNow();
    setNow(current);
    if (!canSubmitTotp({ code: value, busy, rejectedCode: '', cooldownUntil, now: current })) return;
    setBusy(true);
    setMessage(null);
    try {
      await confirmTotpEnrollment(client, enrollment.factorId, value);
      setEnrollment(null);
      setCode('');
      setMessage({ text: 'Autenticador ativado. Nas próximas entradas, o app vai pedir o código.', tone: 'success' });
    } catch (error) {
      const failure = totpFailure(error, value, clockNow(), 'Não foi possível confirmar o autenticador. Tente novamente.');
      setMessage({ text: failure.message, tone: 'error' });
      setCooldownUntil(failure.cooldownUntil);
      if (failure.clearCode) setCode('');
    } finally {
      setRevision(value_ => value_ + 1);
      setBusy(false);
    }
  };

  const cancel = () => {
    if (!enrollment) return;
    const pending = enrollment.factorId;
    void run(async () => {
      await cancelTotpEnrollment(client, pending);
      setEnrollment(null);
      setCode('');
    }, 'Configuração cancelada.', 'Não foi possível cancelar a configuração. Tente novamente.');
  };

  const remove = (factor: TotpFactorSummary) => {
    Alert.alert(
      'Remover autenticador?',
      factor.verified
        ? `“${factor.friendlyName}” deixará de gerar códigos para sua conta.${factors?.filter(item => item.verified).length === 1 ? ' Sem autenticador, a conta volta a entrar só com a senha.' : ''}`
        : 'A configuração pendente será descartada.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: () => void run(async () => {
            await removeTotpFactor(client, factor.id);
            if (enrollment?.factorId === factor.id) setEnrollment(null);
          }, 'Autenticador removido.', 'Não foi possível remover o autenticador. Tente novamente.'),
        },
      ],
    );
  };

  const openAuthenticator = () => {
    if (!enrollment) return;
    // No canOpenURL: iOS would need the scheme declared. A failure means no app handles otpauth://.
    Linking.openURL(enrollment.uri).catch(() => {
      setMessage({ text: 'Nenhum aplicativo autenticador abriu o link. Copie a chave e adicione-a manualmente no aplicativo.', tone: 'error' });
    });
  };

  const copySecret = () => {
    if (!enrollment) return;
    try {
      Clipboard.setString(enrollment.secret);
      setMessage({ text: 'Chave copiada.', tone: 'success' });
    } catch {
      setMessage({ text: 'Copie a chave manualmente.', tone: 'error' });
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.violet300} />
        <Text style={styles.title}>Verificação em duas etapas</Text>
      </View>
      <Text style={styles.description}>
        Recomendado para proprietários e administradores. Guarde uma cópia segura do autenticador: perder todos os fatores pode impedir o acesso.
      </Text>

      {factors === null ? <ActivityIndicator color={colors.violet400} accessibilityLabel="Carregando autenticadores" /> : null}

      {factors?.map(factor => (
        <View key={factor.id} style={styles.factorRow}>
          <View style={styles.factorInfo}>
            <Text style={styles.factorName} numberOfLines={2}>{factor.friendlyName}</Text>
            <Text style={factor.verified ? styles.factorActive : styles.factorPending}>
              {factor.verified ? 'ativo' : 'configuração pendente'}
            </Text>
          </View>
          <Pressable
            onPress={() => remove(factor)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Remover ${factor.friendlyName}`}
            style={({ pressed }) => [styles.removeButton, pressed && styles.pressed, busy && styles.disabled]}
          >
            <Text style={styles.removeText}>Remover</Text>
          </Pressable>
        </View>
      ))}

      {enrollment ? (
        <View style={styles.enrollment}>
          <Text style={styles.description}>
            Toque em “Abrir no aplicativo autenticador” ou copie a chave e adicione-a no aplicativo (Google Authenticator, Microsoft Authenticator, 1Password…). Depois digite o código de seis dígitos que ele mostrar.
          </Text>
          <Button
            label="Abrir no aplicativo autenticador"
            variant="secondary"
            onPress={openAuthenticator}
            icon={<Ionicons name="open-outline" size={16} color={colors.violet300} />}
          />
          <View style={styles.secretBox}>
            <Text style={styles.secretLabel}>Chave de configuração</Text>
            <Text selectable style={styles.secret} accessibilityLabel={`Chave de configuração ${enrollment.secret.split('').join(' ')}`}>
              {groupedSecret(enrollment.secret)}
            </Text>
            <Button
              label="Copiar chave"
              variant="ghost"
              onPress={copySecret}
              icon={<Ionicons name="copy-outline" size={16} color={colors.violet300} />}
            />
          </View>
          <Text style={styles.secretLabel}>Código de seis dígitos</Text>
          <TotpCodeInput
            value={code}
            onChange={setCode}
            onComplete={value => void confirm(value)}
            editable={!busy}
          />
          <Button
            label={waitSeconds > 0 ? `Aguarde ${waitSeconds}s` : 'Confirmar'}
            onPress={() => void confirm(code)}
            loading={busy}
            disabled={busy || waitSeconds > 0 || code.length !== 6}
          />
          <Button label="Cancelar" variant="ghost" onPress={cancel} disabled={busy} />
        </View>
      ) : (
        <Button
          label={hasVerified ? 'Adicionar outro autenticador' : 'Configurar autenticador'}
          variant="secondary"
          onPress={start}
          loading={busy && !enrollment}
          disabled={busy || factors === null}
        />
      )}

      {message ? (
        <Text style={message.tone === 'error' ? styles.error : styles.success} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  card: {
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...typography.h3, color: colors.foreground },
  description: { ...typography.small, color: colors.zinc400, lineHeight: 18 },
  factorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
  },
  factorInfo: { flex: 1, gap: 2 },
  factorName: { ...typography.body, color: colors.foreground },
  factorActive: { fontSize: 11, fontWeight: '700', color: colors.emerald300 },
  factorPending: { fontSize: 11, fontWeight: '700', color: colors.amber300 },
  removeButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  removeText: { fontSize: 12, fontWeight: '800', color: colors.red300 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  enrollment: { gap: spacing.md },
  secretBox: {
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceDeep,
    padding: spacing.md,
  },
  secretLabel: { ...typography.small, color: colors.zinc400 },
  secret: { fontSize: 16, fontWeight: '700', color: colors.foreground, letterSpacing: 1, fontVariant: ['tabular-nums'] },
  error: { ...typography.small, color: colors.red300 },
  success: { ...typography.small, color: colors.emerald300 },
}));
