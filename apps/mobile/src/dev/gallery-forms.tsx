import { useState } from 'react';
import { View } from 'react-native';
import type Animated from 'react-native-reanimated';
import type { AnimatedRef } from 'react-native-reanimated';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { Text } from '@/ui/base';
import { Disclosure } from '@/ui/disclosure';
import { FormRow, Notice, RowNumber, Stepper } from '@/ui/form';
import { ListRow, ListSection, SectionHeader } from '@/ui/list';
import { Poster } from '@/ui/media';
import { HorizontalScroller } from '@/ui/scroller';
import { Sortable, SortableGrip } from '@/ui/sortable';

const games = demoGames.slice(0, 8);
const byId = new Map(demoGames.map((game) => [game.id, game]));

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3">
      <SectionHeader title={title} />
      {children}
    </View>
  );
}

export function FormBlocks({ scrollRef }: { scrollRef?: AnimatedRef<Animated.ScrollView> }) {
  const [votes, setVotes] = useState(3);
  const [days, setDays] = useState(14);
  const [order, setOrder] = useState(() => demoGames.slice(0, 5).map((game) => game.id));
  return (
    <>
      <Block title="Disclosure">
        <View className="overflow-hidden rounded-card bg-surface-card">
          <Disclosure summary="Como funciona a votação?" triggerClassName="px-4" contentClassName="px-4 pb-4">
            <Text className="text-subhead text-label-2">Cada pessoa vota uma vez por jogo. Quem jogaria sobe no ranking e o clube escolhe o jogo do mês.</Text>
          </Disclosure>
          <View className="ml-4 h-hairline bg-separator" />
          <Disclosure defaultOpen summary="Quando fecha o ciclo?" meta="Dia 30" triggerClassName="px-4" contentClassName="px-4 pb-4">
            <Text className="text-subhead text-label-2">O ciclo fecha no último dia do mês, às 23h59, e o novo jogo começa no dia seguinte.</Text>
          </Disclosure>
        </View>
      </Block>
      <Block title="Carrossel horizontal">
        <HorizontalScroller label="Jogos do clube">
          {games.map((game) => (
            <View key={game.id} className="w-25">
              <Poster src={game.image_url} title={game.title} width={100} />
              <Text numberOfLines={2} className="mt-1.5 text-footnote text-label-2">
                {game.title}
              </Text>
            </View>
          ))}
        </HorizontalScroller>
      </Block>
      <Block title="Formulário">
        <ListSection title="Regras do clube" footer="Vale a partir do próximo ciclo.">
          <FormRow label="Votos por pessoa" hint="Por ciclo">
            <Stepper label="Votos por pessoa" value={votes} onChange={setVotes} min={1} max={10} />
          </FormRow>
          <FormRow label="Duração do ciclo">
            <RowNumber label="Duração do ciclo" value={days} onChange={setDays} min={7} max={31} suffix="dias" />
          </FormRow>
          <FormRow label="Nome do ciclo" error="Escolha um nome com pelo menos 3 letras.">
            <Text className="text-body text-label-3">Dezembro</Text>
          </FormRow>
        </ListSection>
        <Notice tone="error" title="Não deu para salvar">
          Confira os campos marcados e tente de novo.
        </Notice>
        <Notice tone="success">Regras salvas.</Notice>
      </Block>
      <Block title="Lista ordenável">
        <Sortable
          items={order}
          onOrderChange={setOrder}
          scrollRef={scrollRef}
          renderItem={(id) => {
            const game = byId.get(id);
            if (!game) return <View />;
            return (
              <ListRow
                leading={<Poster src={game.image_url} title={game.title} width={36} thumb />}
                title={game.title}
                subtitle={game.release_year ? String(game.release_year) : undefined}
                trailing={<SortableGrip label={`Mover ${game.title}`} />}
                className="py-1.5"
              />
            );
          }}
        />
      </Block>
    </>
  );
}
