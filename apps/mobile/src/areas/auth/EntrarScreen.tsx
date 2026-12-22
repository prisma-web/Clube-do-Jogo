import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useEmailCodeSignIn } from '@clube-do-jogo/client';
import {
  AUTH_MESSAGES,
  authMessage,
  authLinkProblem,
  confirmationSentMessage,
  EMAIL_CODE_SIGN_IN,
  GOOGLE_SIGN_IN,
  isUnconfirmedEmailError,
  OAUTH_PROVIDERS,
  PASSWORD_MIN_LENGTH,
  signupName,
  SUPPORT_PATH,
  supportLabels,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { getMobileCf, getMobileSupabaseClient, type MobileCfBackend } from '@/platform';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Segmented } from '@/ui/controls';
import { TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { AuthFrame } from './AuthFrame';
import { Captcha, captchaRequired } from './Captcha';
import { EmailCodeSteps } from './EmailCodeSteps';
import { emailRedirectUrl, rememberNext, returnPath } from './links';
import { startGoogleSignIn, startOAuth, useOAuthProviders } from './oauth';

type Mode = 'login' | 'signup';

const MODES = [
  { value: 'login', label: 'Entrar' },
  { value: 'signup', label: 'Criar conta' },
] as const;

function LegalFooter() {
  return (
    <>
      <Press feedback="none" label={supportLabels.signInHelp} onPress={() => go(SUPPORT_PATH)} className="min-h-11 justify-center px-4">
        <Text className="text-footnote font-medium text-accent-text">{supportLabels.signInHelp}</Text>
      </Press>
      <Text className="text-center text-footnote text-label-3">
        Ao continuar você aceita os{' '}
        <Text className="text-footnote text-label-2 underline" accessibilityRole="link" onPress={() => go('/legal/termos')}>
          Termos
        </Text>{' '}
        e a{' '}
        <Text className="text-footnote text-label-2 underline" accessibilityRole="link" onPress={() => go('/legal/privacidade')}>
          Privacidade
        </Text>
        .
      </Text>
    </>
  );
}

export function EntrarScreen() {
  const cf = getMobileCf();
  return cf ? <GoogleEntrar cf={cf} /> : <PasswordEntrar />;
}

function GoogleEntrar({ cf }: { cf: MobileCfBackend }) {
  const { userId, isDemo, enterDemo, error: sessionError } = useApp();
  const params = useLocalSearchParams<{ next?: string; error?: string; reason?: string }>();
  const next = returnPath(params.next);
  const [busy, setBusy] = useState<'google' | 'demo' | null>(null);
  const [error, setError] = useState('');
  const [entered, setEntered] = useState(false);
  const emailCode = useEmailCodeSignIn(cf.auth, () => setEntered(true));
  const reason = params.error || params.reason;
  const problem = reason ? authLinkProblem({ reason, google: true }) : null;

  useEffect(() => {
    if (entered && userId && !isDemo) go(next, { replace: true });
  }, [entered, userId, isDemo, next]);

  async function google() {
    setBusy('google');
    setError('');
    rememberNext(next);
    try {
      await startGoogleSignIn(cf, next);
    } catch {
      setError(GOOGLE_SIGN_IN.unavailable);
    } finally {
      setBusy(null);
    }
  }

  async function demo() {
    setBusy('demo');
    setError('');
    try {
      await enterDemo();
      go(next, { replace: true });
    } catch (demoError) {
      setError(demoError instanceof Error ? demoError.message : AUTH_MESSAGES.signInFailed);
    } finally {
      setBusy(null);
    }
  }

  function openEmailCode() {
    setEntered(false);
    emailCode.open();
  }

  if (emailCode.step !== 'closed' && !(entered && sessionError)) return <EmailCodeSteps flow={emailCode} />;

  const shownError = error || sessionError || '';
  return (
    <AuthFrame title="Clube do Jogo" subtitle={GOOGLE_SIGN_IN.subtitle} footer={<LegalFooter />}>
      {problem && !shownError ? (
        <View className="mb-5">
          <Notice tone="error" title={problem.title}>
            {problem.detail}
          </Notice>
        </View>
      ) : null}
      {shownError ? (
        <View className="mb-5">
          <Notice tone="error">{shownError}</Notice>
        </View>
      ) : null}
      <Button title={GOOGLE_SIGN_IN.button} size="lg" block loading={busy === 'google'} disabled={!!busy} onPress={() => void google()} />
      {emailCode.available ? (
        <Button title={EMAIL_CODE_SIGN_IN.open} variant="gray" size="lg" block className="mt-3" disabled={!!busy} onPress={openEmailCode} />
      ) : null}
      <View className="mt-6">
        <Button title="Explorar no modo demonstração" variant="plain" block loading={busy === 'demo'} disabled={!!busy} onPress={() => void demo()} />
      </View>
    </AuthFrame>
  );
}

function PasswordEntrar() {
  const { userId, isDemo, mfaChallenge, enterDemo, error: sessionError } = useApp();
  const params = useLocalSearchParams<{ next?: string }>();
  const next = returnPath(params.next);
  const providers = useOAuthProviders();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'submit' | 'demo' | 'oauth' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const [entered, setEntered] = useState(false);
  const signup = mode === 'signup';
  const captchaPending = captchaRequired && !captchaToken;

  useEffect(() => {
    if (entered && userId && !mfaChallenge && !isDemo) go(next, { replace: true });
  }, [entered, userId, mfaChallenge, isDemo, next]);

  function resetCaptcha() {
    setCaptchaToken('');
    setCaptchaReset((value) => value + 1);
  }

  function switchMode(value: Mode) {
    setMode(value);
    setError('');
    setMessage('');
    setUnconfirmedEmail('');
  }

  async function submit() {
    const supabase = getMobileSupabaseClient();
    if (!supabase) {
      setError('Configure o Supabase para entrar com uma conta.');
      return;
    }
    const address = email.trim();
    if (!address || (signup ? password.length < PASSWORD_MIN_LENGTH : !password)) return;
    setBusy('submit');
    setError('');
    setMessage('');
    setUnconfirmedEmail('');
    rememberNext(next);
    try {
      if (!signup) {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: address, password, options: { captchaToken } });
        if (authError) throw authError;
        setEntered(true);
        return;
      }
      const { data, error: authError } = await supabase.auth.signUp({
        email: address,
        password,
        options: { captchaToken, data: { name: signupName(address) }, emailRedirectTo: emailRedirectUrl(next) },
      });
      if (authError) throw authError;
      if (data.session) {
        setEntered(true);
        return;
      }
      if (data.user && data.user.identities?.length === 0) {
        setMode('login');
        setMessage(AUTH_MESSAGES.existingAccount);
        return;
      }
      setUnconfirmedEmail(address);
      setMessage(confirmationSentMessage(address));
    } catch (authError) {
      if (isUnconfirmedEmailError(authError)) setUnconfirmedEmail(address);
      setError(authMessage(authError, AUTH_MESSAGES.signInFailed));
    } finally {
      setBusy(null);
      resetCaptcha();
    }
  }

  async function resend() {
    const supabase = getMobileSupabaseClient();
    if (!supabase) return;
    setBusy('submit');
    setError('');
    try {
      const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: unconfirmedEmail, options: { captchaToken, emailRedirectTo: emailRedirectUrl(next) } });
      if (resendError) throw resendError;
      setUnconfirmedEmail('');
      setMessage(AUTH_MESSAGES.resent);
    } catch (resendError) {
      setError(authMessage(resendError, AUTH_MESSAGES.resendFailed));
    } finally {
      setBusy(null);
      resetCaptcha();
    }
  }

  async function demo() {
    setBusy('demo');
    setError('');
    try {
      await enterDemo();
      go(next, { replace: true });
    } catch (demoError) {
      setError(demoError instanceof Error ? demoError.message : AUTH_MESSAGES.signInFailed);
    } finally {
      setBusy(null);
    }
  }

  const shownError = error || sessionError || '';
  return (
    <AuthFrame title="Clube do Jogo" footer={<LegalFooter />}>
      <Segmented block label="Entrar ou criar conta" value={mode} options={MODES} onChange={switchMode} />
      {shownError || message ? (
        <View className="mt-5">
          <Notice tone={shownError ? 'error' : 'success'}>
            {shownError || message}
          </Notice>
          {unconfirmedEmail ? (
            <Button variant="plain" size="sm" className="self-start" title="Reenviar link de confirmação" disabled={!!busy || captchaPending} onPress={() => void resend()} />
          ) : null}
        </View>
      ) : null}
      <View className="mt-6 gap-4">
        <TextField
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="username"
          placeholder="voce@exemplo.com"
          returnKeyType="next"
        />
        <View>
          <TextField
            label="Senha"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={signup ? 'new-password' : 'current-password'}
            textContentType={signup ? 'newPassword' : 'password'}
            placeholder={signup ? `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres` : 'Sua senha'}
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
          />
          {!signup ? (
            <View className="mt-1 flex-row justify-end">
              <Press feedback="none" label="Esqueci minha senha" onPress={() => go('/recuperar-senha')} className="min-h-8 justify-center px-4">
                <Text className="text-footnote font-medium text-accent-text">Esqueci minha senha</Text>
              </Press>
            </View>
          ) : null}
        </View>
        <Captcha onToken={setCaptchaToken} resetKey={captchaReset} />
        <Button
          title={signup ? 'Criar conta' : 'Entrar'}
          size="lg"
          block
          className={signup ? 'mt-2' : ''}
          loading={busy === 'submit'}
          disabled={!!busy || captchaPending || !email.trim() || !password}
          onPress={() => void submit()}
        />
      </View>
      {providers.length > 0 ? (
        <View className="mt-6">
          <View className="flex-row items-center gap-3">
            <View className="h-hairline flex-1 bg-separator" />
            <Text className="text-footnote text-label-3">ou</Text>
            <View className="h-hairline flex-1 bg-separator" />
          </View>
          <View className="mt-4 gap-2">
            {OAUTH_PROVIDERS.filter(({ id }) => providers.includes(id)).map(({ id, label }) => (
              <Button
                key={id}
                title={label}
                variant="gray"
                block
                disabled={!!busy}
                loading={busy === 'oauth'}
                onPress={() => {
                  setBusy('oauth');
                  setError('');
                  rememberNext(next);
                  startOAuth(id, next)
                    .catch(() => setError(AUTH_MESSAGES.oauthUnavailable))
                    .finally(() => setBusy(null));
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View className="mt-6">
        <Button title="Explorar no modo demonstração" variant="plain" block loading={busy === 'demo'} disabled={!!busy} onPress={() => void demo()} />
      </View>
    </AuthFrame>
  );
}
