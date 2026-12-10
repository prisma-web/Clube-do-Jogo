import { useState } from 'react';
import { Image, View } from 'react-native';
import { useApp } from '@/boot/app-provider';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { Screen } from '@/ui/screen';

import logo from '../../assets/brand/logo.png';

export default function EntrarRoute() {
  const { signIn, enterDemo, error } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'login' | 'demo' | null>(null);
  const [formError, setFormError] = useState('');
  const run = async (kind: 'login' | 'demo') => {
    setBusy(kind);
    setFormError('');
    try {
      if (kind === 'login') await signIn(email.trim(), password);
      else await enterDemo();
    } catch (value) {
      setFormError(value instanceof Error ? value.message : 'Não foi possível autenticar.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Screen keyboard>
      <View className="items-center gap-2 pt-10">
        <Image source={logo} style={{ width: 72, height: 72 }} accessibilityIgnoresInvertColors />
        <Text display className="text-title1">
          Clube do Jogo
        </Text>
        <Text className="text-center text-subhead text-label-2">Um jogo por ciclo. Muitas histórias para compartilhar.</Text>
      </View>
      <View className="gap-3">
        <TextField label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="Seu e-mail" />
        <TextField label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Sua senha" />
        {formError || error ? <Text className="px-4 text-footnote text-sys-red">{formError || error}</Text> : null}
        <Button title="Entrar" block loading={busy === 'login'} disabled={!email || !password || !!busy} onPress={() => void run('login')} />
        <Button title="Explorar no modo demonstração" variant="gray" block loading={busy === 'demo'} disabled={!!busy} onPress={() => void run('demo')} />
      </View>
    </Screen>
  );
}
