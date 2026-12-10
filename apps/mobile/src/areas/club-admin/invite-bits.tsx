import { View } from 'react-native';
import { inviteExpiryText, type ClubInvitePreview } from '@clube-do-jogo/domain';
import { Text } from '@/ui/base';
import { ClubMark } from '@/ui/club-mark';
import { Avatar } from '@/ui/media';
import { PersonAvatarStack } from '@/ui/people';

export function InvitePreview({ preview }: { preview: ClubInvitePreview }) {
  const people = preview.members.map((member, index) => ({ ...member, id: String(index) }));
  return (
    <View className="items-center">
      <ClubMark club={preview.club} size={80} />
      <Text className="mt-4 text-center text-subhead text-label-2">Você recebeu um convite para</Text>
      <Text display className="mt-0.5 text-center text-title1 text-label">
        {preview.club.name}
      </Text>
      <View className="mt-3 min-h-8 flex-row items-center justify-center gap-2.5">
        {people.length > 0 ? <PersonAvatarStack people={people} max={5} size={32} /> : null}
        <Text className="tabular text-subhead text-label-2">
          {preview.member_count} {preview.member_count === 1 ? 'membro' : 'membros'}
        </Text>
      </View>
      {preview.inviter ? (
        <View className="mt-4 max-w-full flex-row items-center justify-center gap-2">
          <Avatar src={preview.inviter.avatar_url} crop={preview.inviter.avatar_crop} name={preview.inviter.name} size={24} />
          <Text numberOfLines={1} className="min-w-0 shrink text-subhead text-label-2">
            Convite de <Text className="font-medium text-label">{preview.inviter.name}</Text>
          </Text>
        </View>
      ) : null}
      <Text className="mt-1 text-center text-footnote text-label-2">{inviteExpiryText(preview.expires_at)}</Text>
    </View>
  );
}
