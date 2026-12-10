import { useState } from 'react';
import { View } from 'react-native';
import { AUTH_MESSAGES } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { getMobileSupabaseClient } from '@/platform';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { Notice } from '../account/Notice';
import { AuthFrame } from './AuthFrame';
import { Captcha, captchaRequired } from './Captcha';
import { emailRedirectUrl } from './links';

export function RecoveryScreen() {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [reset, setReset] = useState(0);

  async function submit() {
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    try {
      const supabase = getMobileSupabaseClient();
      if (!supabase) throw new Error('unavailable');
      const { error } = await supabase.auth.resetPasswordForEmail(address, { captchaToken: token, redirectTo: emailRedirectUrl('/conta/seguranca') });
      if (error) throw error;
      setResult({ tone: 'success', text: AUTH_MESSAGES.recoverySent });
    } catch {
      setResult({ tone: 'error', text: AUTH_MESSAGES.recoveryFailed });
    } finally {
      setBusy(false);
      setToken('');
      setReset((value) => value + 1);
    }
  }

  return (
    <AuthFrame title="Recuperar senha" footer={<Button title="Voltar para entrar" variant="plain" onPress={() => go('/entrar', { replace: true })} />}>
      <View className="gap-4">
        <TextField
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          placeholder="voce@exemplo.com"
          returnKeyType="send"
          onSubmitEditing={() => void submit()}
        />
        <Captcha onToken={setToken} resetKey={reset} />
        <Button title="Enviar link" size="lg" block loading={busy} disabled={busy || !email.trim() || (captchaRequired && !token)} onPress={() => void submit()} />
        {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      </View>
    </AuthFrame>
  );
}
