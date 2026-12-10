import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession } from '@clube-do-jogo/client';
import { clubErrorMessage, secretVotingLabels, type VotePrivacy } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { confirm, toast } from '@/ui/overlayStore';
import { Notice } from '@/ui/form';

export function SecretVotingBanner({ state }: { state: VotePrivacy['state'] }) {
  const { isAdmin } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (state === 'open') return null;
  const hidden = state === 'hidden';

  async function ask() {
    const yes = await confirm({
      title: hidden ? secretVotingLabels.revealConfirmTitle : secretVotingLabels.hideConfirmTitle,
      message: hidden ? secretVotingLabels.revealConfirmMessage : secretVotingLabels.hideConfirmMessage,
      confirm: hidden ? 'Revelar' : 'Esconder',
    });
    if (!yes) return;
    setBusy(true);
    try {
      const next = await session.dataClient.setVotesRevealed(hidden);
      queryClient.setQueryData(keys.votePrivacy(session), next);
      void queryClient.invalidateQueries({ queryKey: keys.club(session) });
      toast({ message: hidden ? secretVotingLabels.revealed : secretVotingLabels.hidden });
    } catch (error) {
      toast({ message: clubErrorMessage(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Notice icon={hidden ? 'eye-off' : 'eye'} title={hidden ? secretVotingLabels.hiddenTitle : secretVotingLabels.revealedTitle}>
      <Text className="text-subhead text-label-2">{hidden ? secretVotingLabels.hiddenMessage : secretVotingLabels.revealedMessage}</Text>
      {isAdmin ? (
        <View className="mt-2 flex-row">
          <Button size="sm" variant="tinted" loading={busy} title={hidden ? secretVotingLabels.reveal : secretVotingLabels.hide} onPress={() => void ask()} />
        </View>
      ) : null}
    </Notice>
  );
}
