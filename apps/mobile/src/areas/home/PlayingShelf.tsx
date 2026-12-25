import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { FEED_PLAYING_FACES, gameHref, linkPath, playingNames, playingOpenGameLabel, playingPeopleLabel, sinceLabel, type PlayingGroup } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Button } from '@/ui/button';
import { ListRow } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { PersonAvatarStack } from '@/ui/people';
import { HorizontalScroller } from '@/ui/scroller';
import { Sheet } from '@/ui/sheet';

const COVER = 100;
const PEOPLE_MAX = 50;

function PlayingSheet({ group, open, onClose }: { group: PlayingGroup; open: boolean; onClose: () => void }) {
  const { game, people } = group;
  const visit = (href: string) => {
    onClose();
    go(href);
  };
  return (
    <Sheet open={open} onClose={onClose} title={game.title} description={playingPeopleLabel(people.length)} footer={<Button title={playingOpenGameLabel} block onPress={() => visit(gameHref(game))} />}>
      <View className="-mx-4 border-t-hairline border-separator">
        {bounded(people, PEOPLE_MAX).map(({ user, since }) => (
          <ListRow key={user.id} leading={<Avatar src={user.avatar_url} crop={user.avatar_crop} name={user.name} size={40} />} title={user.name} subtitle={sinceLabel(since)} onPress={() => visit(linkPath('perfil', user))} />
        ))}
      </View>
    </Sheet>
  );
}

function PlayingItem({ group }: { group: PlayingGroup }) {
  const [open, setOpen] = useState(false);
  const { game, people } = group;
  const names = playingNames(people);
  return (
    <View style={{ width: COVER }}>
      <Poster src={game.image_url} title={game.title} width={COVER} onPress={() => go(gameHref(game))} />
      <Press feedback="scale" label={`${game.title}: ${names}`} onPress={() => setOpen(true)} className="mt-2">
        <PersonAvatarStack people={people.map(({ user }) => user)} max={FEED_PLAYING_FACES} size={22} ring="bg" />
        <Text numberOfLines={1} className="mt-1 text-footnote text-label-2">
          {names}
        </Text>
      </Press>
      <PlayingSheet group={group} open={open} onClose={() => setOpen(false)} />
    </View>
  );
}

export function PlayingShelf({ label, groups }: { label: string; groups: readonly PlayingGroup[] }) {
  const render = useCallback(({ item }: { item: PlayingGroup }) => <PlayingItem group={item} />, []);
  return <HorizontalScroller label={label} data={groups} renderItem={render} keyExtractor={(group) => group.game.id} />;
}
