import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { listChallengeFactors, normalizeTotpCode, verifyTotpChallenge, type TotpFactorSummary } from '@clube-do-jogo/data';
import { mfaVerifyMessage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { getMobileSupabaseClient } from '@/platform';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { ListRow, ListSection } from '@/ui/list';
import { Notice } from '../account/Notice';
import { RowSelect } from '../account/RowSelect';
import { AuthFrame } from './AuthFrame';
import { takeNext } from './links';

export function VerifyScreen() {
  const { userId, mfaChallenge, recheckSession, signOut } = useApp();
  const [factors, setFactors] = useState<TotpFactorSummary[] | null>(() => (getMobileSupabaseClient() ? null : []));
  const [factorId, setFactorId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    const supabase = getMobileSupabaseClient();
    let alive = true;
    if (!supabase) return;
    listChallengeFactors(supabase).then(
      (list) => {
        if (!alive) return;
        setFactors(list);
        setFactorId(list[0]?.id ?? '');
      },
      () => {
        if (!alive) return;
        setError('Não foi possível carregar seus autenticadores. Volte e tente de novo.');
        setFactors([]);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (verified && userId && !mfaChallenge) go(takeNext(), { replace: true });
  }, [verified, userId, mfaChallenge]);

  async function verify() {
    const supabase = getMobileSupabaseClient();
    if (!supabase || !factorId || code.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await verifyTotpChallenge(supabase, factorId, code);
      setVerified(true);
      recheckSession();
    } catch (verifyError) {
      setCode('');
      setError(mfaVerifyMessage(verifyError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Confirme sua identidade"
      subtitle="Digite o código de seis dígitos do seu aplicativo autenticador."
      footer={
        <Button
          title="Sair desta conta"
          variant="plain"
          onPress={() =>
            void signOut()
              .catch(() => undefined)
              .finally(() => go('/entrar', { replace: true }))
          }
        />
      }
    >
      <View className="gap-4">
        {factors && factors.length > 1 ? (
          <ListSection>
            <ListRow
              title="Autenticador"
              trailing={<RowSelect label="Autenticador" value={factorId} onChange={setFactorId} options={factors.map((factor, index) => ({ value: factor.id, label: factor.friendlyName || `Autenticador ${index + 1}` }))} />}
            />
          </ListSection>
        ) : null}
        {factors && factors.length === 0 && !error ? <Notice tone="warning">Nenhum autenticador ativo nesta conta. Saia e entre novamente.</Notice> : null}
        <TextField
          label="Código de seis dígitos"
          value={code}
          onChangeText={(value) => setCode(normalizeTotpCode(value))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          autoFocus
          textAlign="center"
          returnKeyType="done"
          onSubmitEditing={() => void verify()}
        />
        <Button title="Verificar" size="lg" block loading={busy || verified} disabled={busy || verified || !factorId || code.length !== 6} onPress={() => void verify()} />
        {error ? <Notice tone="error">{error}</Notice> : null}
      </View>
    </AuthFrame>
  );
}
