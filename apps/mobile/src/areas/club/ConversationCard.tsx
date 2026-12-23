import { View } from 'react-native';
import { useThread } from '@clube-do-jogo/client';
import { conversationPreview, groupThreadMessages, messagePreviewText } from '@clube-do-jogo/domain';
import { formatRelative } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { Avatar } from '@/ui/media';
import { MessageFrame, MessageQuote, MessageRow, TimeTail } from './conversation/MessageBubble';
import { cycleThreadId } from './ConversationPage';
import { ClubCard } from './ClubCard';
import { useClubCycle } from './use-club-cycle';
import { bounded, FEW_MAX } from '@/ui/bounded';

function Lines({ rows }: { rows: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-3 px-4 pb-4">
      {bounded(Array.from({ length: rows }), FEW_MAX).map((_, index) => (
        <View key={index} className="h-10 flex-row items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ConversationCard({ slug }: { slug: string }) {
  const { userId, profile, isDemo } = useApp();
  const { activeCycle, loaded, failed } = useClubCycle();
  const threadId = cycleThreadId(activeCycle, isDemo);
  const open = !!activeCycle;
  const thread = useThread('cycle', threadId, { id: userId ?? '', name: profile?.name || 'Você', avatar_url: profile?.avatar_url ?? null, avatar_crop: profile?.avatar_crop ?? null });
  const messages = conversationPreview(thread.state?.messages ?? []);
  const href = `/c/${slug}/conversa`;
  return (
    <ClubCard label="Conversa" href={href} hrefLabel="Abrir">
      {(!loaded && !failed) || (open && !thread.state && thread.query.isPending) ? (
        <Lines rows={3} />
      ) : messages.length ? (
        <Press feedback="none" label="Abrir a conversa" onPress={() => go(href)} className="px-4 pb-1 pt-1">
          {groupThreadMessages(messages).map((group) =>
            bounded(group, FEW_MAX).map((message, index) => {
              const mine = message.user_id === profile?.id;
              return (
                <MessageRow key={message.id} mine={mine} first={index === 0} author={message.author}>
                  <View className="max-w-[80%]">
                    <MessageFrame inCard mine={mine} first={index === 0} author={message.author} time={message.created_at} timeLabel={formatRelative(message.created_at)}>
                      {message.parent ? <MessageQuote parent={message.parent} myId={profile?.id} inCard mine={mine} /> : null}
                      <Text className="text-body">
                        {messagePreviewText(message, 110)}
                        <TimeTail />
                      </Text>
                    </MessageFrame>
                  </View>
                </MessageRow>
              );
            }),
          )}
        </Press>
      ) : (
        <View className="min-h-24 flex-row items-center gap-3 px-4 pb-2">
          <Icon name="message-circle" size={32} strokeWidth={1.5} color="label-3" />
          <Text className="flex-1 text-subhead text-label-2">
            {failed || (open && thread.query.isError && !thread.state)
              ? 'Não foi possível carregar a conversa.'
              : !open
                ? 'A conversa começa junto com o primeiro ciclo.'
                : 'Nenhuma mensagem ainda. Comece a conversa sobre o jogo do ciclo.'}
          </Text>
        </View>
      )}
      {open ? (
        <View className="flex-row items-center gap-3 px-4 pb-4 pt-2">
          <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} size={36} />
          <Press feedback="none" label="Escrever na conversa" onPress={() => go(`${href}?escrever=1`)} className="min-h-11 min-w-0 flex-1 justify-center rounded-field bg-fill-3 px-4">
            <Text className="text-body text-label-3">Escrever…</Text>
          </Press>
        </View>
      ) : null}
    </ClubCard>
  );
}
