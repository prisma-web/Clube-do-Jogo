import { useState } from 'react';
import { View } from 'react-native';
import { type VoteChoice } from '@clube-do-jogo/domain';
import { demoGames, demoProfiles } from '@clube-do-jogo/domain/demo';
import { Press, Text } from '@/ui/base';
import { Badge, Bubble, Counts, Indicator, type IndicatorBox } from '@/ui/badges';
import { ClubMark } from '@/ui/club-mark';
import { GameCover } from '@/ui/game-cover';
import { Glass } from '@/ui/glass';
import { SectionHeader } from '@/ui/list';
import { PlacementMedal } from '@/ui/medal';
import { PersonAvatarStack } from '@/ui/people';
import { VoteButtons } from '@/ui/vote';

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3">
      <SectionHeader title={title} />
      {children}
    </View>
  );
}

const people = demoProfiles.map((p) => ({ id: p.id, name: p.name, avatar_url: p.avatar_url }));
const editions = demoGames.slice(0, 3).flatMap((g) => (g.image_url ? [{ title: g.title, cover: g.image_url }] : []));
const tabs = ['Todos', 'Jogando', 'Zerados'];

function IndicatorDemo() {
  const [index, setIndex] = useState(0);
  const [boxes, setBoxes] = useState<Record<number, IndicatorBox>>({});
  return (
    <View className="flex-row gap-1 self-start rounded-button bg-fill-3 p-1">
      <Indicator target={boxes[index] ?? null} className="rounded-button bg-fill" />
      {tabs.map((label, i) => (
        <Press
          key={label}
          feedback="none"
          label={label}
          onPress={() => setIndex(i)}
          onLayout={(e) => {
            const { x, y, width, height } = e.nativeEvent.layout;
            setBoxes((prev) => ({ ...prev, [i]: { left: x, top: y, right: x + width, bottom: y + height } }));
          }}
          className="h-8 items-center justify-center px-3"
        >
          <Text className={`text-subhead ${i === index ? 'font-semibold' : 'text-label-2'}`}>{label}</Text>
        </Press>
      ))}
    </View>
  );
}

export function VisualBlocks() {
  const [vote, setVote] = useState<VoteChoice | null>('would_play');
  const [deckVote, setDeckVote] = useState<VoteChoice | null>(null);
  const [first, second, third] = demoGames;
  return (
    <>
      <Block title="Capa de jogo">
        <View className="flex-row gap-3">
          <GameCover src={first.image_url} title={first.title} width={110} ratio={264 / 374} />
          <GameCover src={second.image_url} title={second.title} width={110} ratio={264 / 374} />
          <GameCover src={null} title="Jogo sem capa" width={110} ratio={264 / 374} />
        </View>
        <View className="flex-row gap-3">
          <GameCover
            src={third.image_url}
            title={third.title}
            width={160}
            editions={editions}
          />
        </View>
      </Block>
      <Block title="Vidro">
        <View className="h-24 items-center justify-center overflow-hidden rounded-card bg-bg-3">
          <Glass className="px-6 py-4">
            <Text>Superfície de vidro</Text>
          </Glass>
        </View>
      </Block>
      <Block title="Medalhas">
        <View className="flex-row items-center gap-4">
          {[1, 2, 3, 4, 12].map((n) => (
            <PlacementMedal key={n} value={n} />
          ))}
          <PlacementMedal value={1} size="sm" />
          <PlacementMedal value={5} size="sm" />
        </View>
      </Block>
      <Block title="Votação">
        <VoteButtons value={vote} onChange={setVote} />
        <VoteButtons value={vote} counts={{ would_not_play: 2, neutral: 4, would_play: 7 }} wouldPlayBlocked onChange={setVote} />
        <VoteButtons deck value={deckVote} lean={deckVote ? { [deckVote]: 1 } : undefined} onChange={setDeckVote} />
      </Block>
      <Block title="Pessoas">
        <PersonAvatarStack people={people.slice(0, 2)} />
        <PersonAvatarStack people={[...people, ...people.map((p) => ({ ...p, id: `${p.id}-2` }))].slice(0, 6)} />
      </Block>
      <Block title="Clube">
        <View className="flex-row items-center gap-3">
          <ClubMark club={{ name: 'Clube do Jogo' }} />
          <ClubMark club={{ name: 'Noite de Co-op', id: 'a1b2c3', art: 3 }} />
          <ClubMark club={{ name: 'Retro Games', id: 'd4e5f6' }} size={48} />
          <ClubMark club={{ name: 'Com Foto', id: 'g7h8i9', pictureVersion: '1' }} picture={{ url: people[1].avatar_url ?? '', crop: null }} />
        </View>
      </Block>
      <Block title="Selos, balões e contagens">
        <View className="flex-row items-center gap-3">
          <Badge count={3} />
          <Badge count={120} />
          <Badge dot />
          <Badge count={7} tone="accent" />
          <Badge count={7} tone="neutral" />
        </View>
        <View className="gap-2">
          <Bubble tone="quote">
            <Text className="text-subhead">Citação de uma resposta</Text>
          </Bubble>
          <Bubble tone="theirs" className="self-start">
            <Text className="text-subhead">Mensagem de outro membro</Text>
          </Bubble>
          <Bubble tone="mine" className="self-end">
            <Text className="text-subhead">Minha mensagem</Text>
          </Bubble>
        </View>
        <Counts
          items={[
            { value: 12, label: 'jogos' },
            { value: 48, label: 'registros' },
            { value: 0, label: 'listas' },
          ]}
        />
        <IndicatorDemo />
      </Block>
    </>
  );
}
