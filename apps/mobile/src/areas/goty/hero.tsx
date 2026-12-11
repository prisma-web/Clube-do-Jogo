import { View } from 'react-native';
import { formatGotyCeremony, gotyCopy, gotyHeroView, gotyTiming, type GotyEventConfig, type GotyFullState } from '@clube-do-jogo/domain';
import { Icon, Press, Text } from '@/ui/base';
import { Card } from '@/ui/list';
import { PersonAvatarStack } from '@/ui/people';
import { useRatingStarColor } from '@/theme';
import { NomineeArt } from './art';
import { GotyNomineesSkeleton } from './skeletons';

export function GotyHero({ event, state, userId, now, onOpenMain }: { event: GotyEventConfig; state?: GotyFullState; userId: string; now: Date; onOpenMain: () => void }) {
  const { main, chosen, winner, caption, guessers } = gotyHeroView(state, userId);
  const star = useRatingStarColor();
  return (
    <Card>
      <View accessibilityLabel={event.title} className="p-4">
        <Text display accessibilityRole="header" className="text-title1 text-label">
          {event.title}
        </Text>
        <Text className="mt-1 text-subhead text-label-2">
          {gotyCopy.ceremonyHost}
          {event.ceremony_at ? `, ${formatGotyCeremony(event.ceremony_at)}` : ''}
        </Text>
        <Text className="tabular mt-1 text-subhead font-medium text-label">{gotyTiming(event, now)}</Text>
        <View className="mt-4">
          {main ? (
            <Press feedback="scale" label={gotyCopy.openMainLabel(caption)} onPress={onOpenMain}>
              <View className="flex-row gap-1.5">
                {main.nominees.slice(0, 6).map((nominee) => (
                  <View key={nominee.id} className="flex-1" style={{ opacity: winner && nominee.id !== winner.id ? 0.45 : 1 }}>
                    <NomineeArt title={nominee.title} imageUrl={nominee.image_url} kind={nominee.nominee_kind} compact radius={6} />
                    {nominee.id === chosen?.id ? (
                      <View className="absolute -right-1 -top-1 size-5 items-center justify-center rounded-full border-2 border-bg-2 bg-accent-solid">
                        <Icon name="check" size={12} strokeWidth={3.2} color="accent-fg" />
                      </View>
                    ) : null}
                    {nominee.id === winner?.id ? (
                      <View className="absolute -right-1 -top-1 size-5 items-center justify-center rounded-full border-2 border-bg-2 bg-bg-2">
                        <Icon name="crown" size={14} strokeWidth={2.2} color={star} fill />
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
              <Text numberOfLines={1} className="mt-2 text-center text-footnote text-label-2">
                {caption}
              </Text>
            </Press>
          ) : state ? (
            <View style={{ aspectRatio: 6 / 1.62 }} />
          ) : (
            <GotyNomineesSkeleton />
          )}
        </View>
        <View className="mt-4 min-h-8 flex-row items-center gap-2">
          {guessers.length > 0 ? (
            <>
              <PersonAvatarStack people={guessers} max={5} size={28} />
              <Text className="text-footnote text-label-2">
                <Text className="tabular font-semibold text-label">{guessers.length}</Text> {gotyCopy.guessersLine(guessers.length)}
              </Text>
            </>
          ) : null}
        </View>
      </View>
    </Card>
  );
}
