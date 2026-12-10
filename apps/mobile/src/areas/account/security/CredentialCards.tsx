import { useState } from 'react';
import { View } from 'react-native';
import { changeEmail, changePassword, sendReauthenticationCode, type DataSupabaseClient } from '@clube-do-jogo/data';
import { PASSWORD_MIN_LENGTH, SECURITY_MESSAGES } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { emailRedirectUrl } from '../../auth/links';
import type { SecurityActions } from './perform';

function CardTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="text-headline text-label">
      {children}
    </Text>
  );
}

export function PasswordCard({ db, actions }: { db: DataSupabaseClient | null; actions: SecurityActions }) {
  const [password, setPassword] = useState('');
  const [nonce, setNonce] = useState('');
  const { busy, needsReauthentication, setNeedsReauthentication, perform } = actions;
  const submit = () => {
    if (!db || password.length < PASSWORD_MIN_LENGTH) return;
    void perform(async () => {
      const outcome = await changePassword(db, password, nonce || undefined);
      if (outcome === 'done') {
        setPassword('');
        setNonce('');
        setNeedsReauthentication(false);
      }
      return outcome;
    }, SECURITY_MESSAGES.passwordChanged);
  };
  return (
    <View className="gap-4 rounded-card bg-surface-card p-4">
      <CardTitle>Senha</CardTitle>
      <TextField
        label="Nova senha"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        value={password}
        onChangeText={setPassword}
        hint={`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {needsReauthentication ? (
        <View className="gap-3">
          <Button title="Enviar código de segurança" variant="gray" disabled={busy || !db} onPress={() => db && void perform(() => sendReauthenticationCode(db), SECURITY_MESSAGES.codeSent)} />
          <TextField
            label="Código de segurança"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
            value={nonce}
            onChangeText={(value) => setNonce(value.replace(/\D/g, ''))}
          />
        </View>
      ) : null}
      <Button title="Alterar senha" disabled={busy || !db || password.length < PASSWORD_MIN_LENGTH || (needsReauthentication && nonce.length < 6)} onPress={submit} />
    </View>
  );
}

export function EmailCard({ db, actions }: { db: DataSupabaseClient | null; actions: SecurityActions }) {
  const [email, setEmail] = useState('');
  const { busy, perform } = actions;
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const submit = () => {
    if (!db || !valid) return;
    void perform(() => changeEmail(db, email.trim(), emailRedirectUrl('/conta/seguranca')), SECURITY_MESSAGES.emailRequested);
  };
  return (
    <View className="gap-4 rounded-card bg-surface-card p-4">
      <CardTitle>E-mail</CardTitle>
      <TextField
        label="Novo e-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        value={email}
        onChangeText={setEmail}
        hint="Você confirma a troca nos dois endereços."
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Button title="Alterar e-mail" variant="gray" disabled={busy || !db || !valid} onPress={submit} />
    </View>
  );
}
