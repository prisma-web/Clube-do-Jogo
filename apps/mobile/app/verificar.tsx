import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { listChallengeFactors, mfaError, verifyTotpChallenge, type TotpFactorSummary } from '@clube-do-jogo/data';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { TotpCodeInput } from '@/features/security';
import { canSubmitTotp, cooldownSeconds, totpFailure } from '@/features/security/totp-flow';
import { getMobileSupabaseClient } from '@/platform';
import { useApp } from '@/state/app-provider';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';

type Factors =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; factors: TotpFactorSummary[] };

/**
 * Two-step challenge: the account has a verified authenticator and this session signed in with the
 * password only (aal1). Nothing of the account loads until the code is accepted (aal2).
 */
export default function VerifyScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { mfaChallenge, signOut, recheckSession } = useApp();
  const accountId = mfaChallenge?.userId ?? null;
  const input = useRef<TextInput>(null);
  const [factors, setFactors] = useState<Factors>({ status: 'loading' });
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const [rejectedCode, setRejectedCode] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [signingOut, setSigningOut] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const client = getMobileSupabaseClient();
    if (!client || !accountId) return undefined;
    let active = true;
    listChallengeFactors(client)
      .then(list => {
        if (!active) return;
        setFactors({ status: 'ready', factors: list });
        setFactorId(current => list.some(factor => factor.id === current) ? current : list[0]?.id ?? null);
      })
      .catch(value => {
        if (!active) return;
        setFactors({ status: 'error', message: mfaError(value, 'Não foi possível consultar seus autenticadores.').message });
      });
    return () => {
      active = false;
    };
  }, [accountId, reload]);

  // Counts down a rate-limit pause.
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return undefined;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= cooldownUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  /** Autofill and the sixth digit submit by themselves, but never resend a refused code; the button can. */
  const submit = useCallback(async (value: string, manual: boolean) => {
    const client = getMobileSupabaseClient();
    const current = Date.now();
    setNow(current);
    if (!client || !canSubmitTotp({ code: value, busy, rejectedCode: manual ? '' : rejectedCode, cooldownUntil, now: current })) return;
    setBusy(true);
    setError('');
    try {
      await verifyTotpChallenge(client, factorId, value);
      setVerified(true);
      // The session is aal2 now; the app loads the account and continues where it was going.
      recheckSession();
    } catch (value_) {
      const failure = totpFailure(value_, value, Date.now(), 'Não foi possível confirmar o código. Tente novamente.');
      setError(failure.message);
      setRejectedCode(failure.rejectedCode);
      setCooldownUntil(failure.cooldownUntil);
      if (failure.clearCode) {
        setCode('');
        input.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  }, [busy, cooldownUntil, factorId, recheckSession, rejectedCode]);

  async function leave() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (value) {
      Alert.alert('Não foi possível sair', value instanceof Error ? value.message : 'Tente novamente.');
    } finally {
      setSigningOut(false);
    }
  }

  const waitSeconds = cooldownSeconds(cooldownUntil, now);
  const list = factors.status === 'ready' ? factors.factors : [];
  const noFactor = factors.status === 'ready' && list.length === 0;
  const disabled = busy || verified || signingOut || waitSeconds > 0 || !factorId;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentContainerStyle={styles.content}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Ionicons name="shield-checkmark" size={30} color={colors.primaryOn} />
          </View>
          <Text style={styles.title} accessibilityRole="header">Confirme sua identidade</Text>
          <Text style={styles.subtitle}>Digite o código de seis dígitos do seu aplicativo autenticador.</Text>
          {mfaChallenge?.email ? <Text style={styles.account}>Conta: {mfaChallenge.email}</Text> : null}
        </View>

        <View style={styles.card}>
          {factors.status === 'loading' ? (
            <ActivityIndicator color={colors.violet400} accessibilityLabel="Carregando autenticadores" />
          ) : factors.status === 'error' ? (
            <View style={styles.form}>
              <Notice text={factors.message} tone="error" />
              <Button label="Tentar de novo" variant="secondary" onPress={() => {
                setFactors({ status: 'loading' });
                setReload(value => value + 1);
              }} />
            </View>
          ) : noFactor ? (
            <Notice text="Nenhum autenticador ativo foi encontrado nesta conta. Saia e entre novamente." tone="error" />
          ) : (
            <View style={styles.form}>
              {list.length > 1 ? (
                <View style={styles.factors}>
                  <Text style={styles.label}>Qual autenticador você vai usar?</Text>
                  <View style={styles.chips}>
                    {list.map(factor => (
                      <Chip
                        key={factor.id}
                        label={factor.friendlyName}
                        icon="key-outline"
                        selected={factor.id === factorId}
                        onPress={() => {
                          setFactorId(factor.id);
                          setRejectedCode('');
                          setError('');
                        }}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
              <TotpCodeInput
                ref={input}
                value={code}
                autoFocus
                editable={!verified && !signingOut}
                onChange={next => {
                  setCode(next);
                  if (next !== code) setError('');
                }}
                onComplete={next => void submit(next, false)}
              />
              {error ? <Notice text={error} tone="error" /> : null}
              {verified ? <Notice text="Código confirmado. Abrindo o clube…" tone="success" /> : null}
              <Button
                label={waitSeconds > 0 ? `Aguarde ${waitSeconds}s` : 'Verificar'}
                onPress={() => void submit(code, true)}
                loading={busy || verified}
                disabled={disabled || code.length !== 6}
              />
              <Text style={styles.hint}>
                O código muda a cada 30 segundos. Se ele não for aceito, confira se a data e a hora do celular estão automáticas.
              </Text>
            </View>
          )}
        </View>

        <Button
          label={signingOut ? 'Saindo…' : 'Sair desta conta'}
          variant="ghost"
          onPress={() => void leave()}
          disabled={signingOut || busy}
          icon={<Ionicons name="log-out-outline" size={16} color={colors.violet300} />}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Notice({ text, tone }: { text: string; tone: 'error' | 'success' }) {
  const styles = useStyles();
  return (
    <View style={[styles.notice, tone === 'error' ? styles.noticeError : styles.noticeSuccess]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={tone === 'error' ? styles.noticeErrorText : styles.noticeSuccessText}>{text}</Text>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.xl },
  brand: { alignItems: 'center', gap: spacing.sm },
  logo: {
    width: 64,
    height: 64,
    borderRadius: radii.xl,
    backgroundColor: colors.violet600,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: { ...typography.h2, color: colors.foreground, textAlign: 'center' },
  subtitle: { ...typography.small, color: colors.zinc400, textAlign: 'center', maxWidth: 280 },
  account: { ...typography.small, color: colors.zinc500, textAlign: 'center' },
  card: {
    borderRadius: radii.xxxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    padding: spacing.xl,
    gap: spacing.md,
  },
  form: { gap: spacing.md },
  factors: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  label: { ...typography.small, color: colors.zinc400 },
  hint: { fontSize: 11, color: colors.zinc500, textAlign: 'center' },
  notice: { borderRadius: radii.md, borderWidth: 1, padding: spacing.md },
  noticeError: { borderColor: 'rgba(239,68,68,0.2)', backgroundColor: 'rgba(239,68,68,0.1)' },
  noticeSuccess: { borderColor: 'rgba(16,185,129,0.2)', backgroundColor: 'rgba(16,185,129,0.1)' },
  noticeErrorText: { color: colors.red300, fontSize: 12, fontWeight: '600' },
  noticeSuccessText: { color: colors.emerald300, fontSize: 12, fontWeight: '600' },
}));
