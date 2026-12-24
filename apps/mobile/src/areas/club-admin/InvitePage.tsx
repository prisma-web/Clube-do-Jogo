import { useState } from 'react';
import { View } from 'react-native';
import { useClientSession, useInvitePreview } from '@clube-do-jogo/client';
import { errorText, redeemInvite } from '@clube-do-jogo/data';
import { inviteBlockText, inviteJoinedMessage, parseInviteInput } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { haptic, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Reveal, Skeleton } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { toast } from '@/ui/overlayStore';
import { Card } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { InvitePreview } from './invite-bits';
import { useOpenNewClub, writer } from './pieces';

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function PreviewSkeleton() {
  return (
    <View className="gap-6">
      <View className="items-center">
        <Skeleton className="size-20 rounded-[24px]" />
        <Skeleton className="mt-5 h-4 w-44" />
        <Skeleton className="mt-2 h-8 w-56" />
        <Skeleton className="mt-4 h-8 w-40 rounded-button" />
        <Skeleton className="mt-5 h-5 w-48" />
        <Skeleton className="mt-2 h-4 w-28" />
      </View>
      <Skeleton className="h-[3.25rem] w-full" />
    </View>
  );
}

export function InvitePage({ token }: { token: string }) {
  const input = parseInviteInput(safeDecode(token));
  const { ready, userId, isDemo } = useApp();
  const session = useClientSession();
  const newClub = useOpenNewClub();
  const signedIn = !!userId && !isDemo;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canLookUp = !!input && ready && (input.kind === 'token' || signedIn);
  const query = useInvitePreview(input?.value ?? null, canLookUp);
  const preview = query.data;
  const loading = !!input && preview === undefined && !query.error && (canLookUp || !ready);
  const login = () => go(`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`);

  async function join() {
    if (!preview || !input) return;
    if (preview.membership === 'active') return newClub.open(preview.club.slug);
    setBusy(true);
    setError('');
    try {
      const joined = await redeemInvite(writer(session), input.value);
      haptic.done();
      toast({ message: inviteJoinedMessage(joined) });
      newClub.open(joined.slug);
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível entrar no clube. Tente novamente.'));
      setBusy(false);
    }
  }

  const blocked = preview ? inviteBlockText(preview) : null;
  return (
    <Screen back={signedIn ? '/clubes' : true}>
      <View className="flex-1 justify-center py-6">
        <Reveal
          loading={loading}
          skeleton={
            <Card className="min-h-[26rem] justify-center px-5 py-7">
              <PreviewSkeleton />
            </Card>
          }
        >
          {() => (
            <Card className="min-h-[26rem] justify-center px-5 py-7">
              {preview ? (
                <View className="gap-6">
                  <InvitePreview preview={preview} />
                  {blocked || error ? <Notice tone="error">{blocked || error}</Notice> : null}
                  {signedIn ? (
                    <Button block size="lg" loading={busy || newClub.opening} disabled={!!blocked} title={preview.membership === 'active' ? 'Abrir clube' : 'Entrar no clube'} onPress={() => void join()} />
                  ) : (
                    <View className="gap-2">
                      <Button block size="lg" title="Entrar no clube" onPress={login} />
                      <Text className="px-2 text-center text-footnote text-label-2">Entre ou crie sua conta: depois você volta direto para este convite.</Text>
                    </View>
                  )}
                </View>
              ) : query.error ? (
                <EmptyState
                  icon="cloud-off"
                  title="Não foi possível abrir o convite"
                  message={errorText(query.error, 'Tente de novo.')}
                  action={
                    <View className="items-center gap-2">
                      {signedIn ? null : <Button title="Entrar ou criar conta" onPress={login} />}
                      <Button variant="tinted" title="Tentar de novo" onPress={() => void query.refetch()} />
                    </View>
                  }
                />
              ) : input && input.kind === 'code' && !signedIn ? (
                <EmptyState
                  icon="key-round"
                  title="Entre para usar o código"
                  message="Convites por código são conferidos com a sua conta. Depois de entrar, você volta para cá."
                  action={<Button title="Entrar ou criar conta" onPress={login} />}
                />
              ) : (
                <EmptyState
                  icon="ticket-x"
                  title="Convite indisponível"
                  message="Este convite não existe, expirou ou foi revogado. Peça um novo a quem convidou."
                  action={<Button variant="tinted" title={signedIn ? 'Ver meus clubes' : 'Conhecer o Clube do Jogo'} onPress={() => go(signedIn ? '/clubes' : '/')} />}
                />
              )}
            </Card>
          )}
        </Reveal>
        <Text className="mt-5 text-center text-footnote text-label-2">Clube do Jogo</Text>
      </View>
    </Screen>
  );
}
