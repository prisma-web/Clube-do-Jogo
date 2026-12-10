import { View } from 'react-native';
import { go } from '@/lib/nav';
import { Icon, Text } from '@/ui/base';
import { ClubCard } from './NowTab';

export function ConversationCard({ slug }: { slug: string }) {
  return (
    <ClubCard label="Conversa" href={`/c/${slug}/conversa`} hrefLabel="Abrir">
      <View className="flex-row items-center gap-3 px-4 pb-4">
        <Icon name="message-circle" size={32} strokeWidth={1.5} color="label-3" />
        <Text className="flex-1 text-subhead text-label-2" onPress={() => go(`/c/${slug}/conversa`)}>
          Nenhuma mensagem ainda. Comece a conversa sobre o jogo do ciclo.
        </Text>
      </View>
    </ClubCard>
  );
}
