import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useLocalSearchParams } from 'expo-router';
import { chooseDate, dateChoiceLabels, REVEAL_PACK, revealCards, todayISO, type PartialDate } from '@clube-do-jogo/domain';
import { demoGames } from '@clube-do-jogo/domain/demo';
import { RevealPack } from '@/areas/voting/RevealPack';
import { resolveTheme } from '@clube-do-jogo/domain/themes';
import { setThemePref, THEMES, useThemePref } from '@/theme';
import { haptic, Icon, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Chip, ChipRow, Segmented, Switch } from '@/ui/controls';
import { DatePicker, MonthPicker, YearPicker } from '@/ui/date-picker';
import { Popover, TitleMenu } from '@/ui/popover';
import { RowSelect, Select } from '@/ui/select';
import { FormBlocks } from './gallery-forms';
import { VisualBlocks } from './gallery-visual';
import { EmptyState, ListSkeleton, Skeleton } from '@/ui/feedback';
import { SearchField, TextArea, TextField } from '@/ui/fields';
import type { QuickMenu } from '@/ui/hold-press';
import { useHoldList } from '@/ui/hold-list';
import { useHoldWheel } from '@/ui/hold-wheel';
import { LikeButton } from '@/ui/like';
import { ListRow, ListSection, SectionHeader } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { confirm, toast } from '@/ui/overlayStore';
import { AverageRating, RatingInput, Stars } from '@/ui/rating';
import { Screen } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';

const game = demoGames[0];

const packCards = revealCards(demoGames.slice(0, REVEAL_PACK.cards).map((item, index) => ({ game: item, totalPoints: (index * 7) % 11, myChoice: 'would_play' as const })));

const wheelMenu = (shape: 'full' | 'half'): QuickMenu => ({
  title: shape === 'full' ? game.title : 'Registrar',
  shape,
  items:
    shape === 'full'
      ? [
          { key: 'log', label: 'Registrar', icon: 'notebook-pen' },
          { key: 'favorite', label: 'Favoritar', short: 'Favorito', icon: 'heart' },
          { key: 'list', label: 'Adicionar a uma lista', short: 'Lista', icon: 'list-plus' },
          { key: 'vote', label: 'Jogaria na votação', short: 'Votação', icon: 'circle-check' },
        ]
      : [
          { key: 'want', label: 'Quero jogar', icon: 'bookmark', active: true, fill: true },
          { key: 'start', label: 'Comecei a jogar', short: 'Comecei', icon: 'gamepad-2' },
          { key: 'add', label: 'Já joguei', icon: 'calendar-check' },
          { key: 'rate', label: 'Dar nota', icon: 'star' },
        ],
  onPick: (key, next) => (key === 'log' ? next(wheelMenu('half')) : toast({ message: key })),
});

const listMenu: QuickMenu = {
  title: 'Biblioteca',
  items: [
    { key: 'log', label: 'Registrar um jogo', short: 'Registrar', icon: 'notebook-pen' },
    { key: 'jogos', label: 'Jogos', icon: 'shapes' },
    { key: 'diario', label: 'Diário', icon: 'book-open' },
    { key: 'listas', label: 'Listas', icon: 'list-ordered', active: true },
  ],
  onPick: (key) => toast({ message: key }),
};

const PLATFORMS = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'pc', label: 'PC' },
  { value: 'ps5', label: 'PlayStation 5' },
  { value: 'switch', label: 'Nintendo Switch' },
  { value: 'xbox', label: 'Xbox Series X|S' },
  { value: 'mobile', label: 'Celular' },
  { value: 'other', label: 'Outra', disabled: true },
] as const;
type Platform = (typeof PLATFORMS)[number]['value'];

function PickedChip({ choice, value, onChange }: { choice: 'month' | 'year'; value: PartialDate | null; onChange: (value: PartialDate) => void }) {
  const [open, setOpen] = useState(false);
  const [today] = useState(todayISO);
  const draft = chooseDate(choice, value, today) ?? { date: today, precision: choice };
  const pick = (date: string) => {
    onChange({ date, precision: choice });
    setOpen(false);
  };
  const props = { value: draft.date, today, onPick: pick };
  return (
    <Popover open={open} onOpenChange={setOpen} label={dateChoiceLabels[choice]} content={choice === 'month' ? <MonthPicker {...props} /> : <YearPicker {...props} />}>
      <Chip label={dateChoiceLabels[choice]} selected={value?.precision === choice} onPress={() => setOpen(true)} />
    </Popover>
  );
}

function PickerBlock() {
  const [platform, setPlatform] = useState<Platform>('none');
  const [day, setDay] = useState('2026-12-03');
  const [when, setWhen] = useState<PartialDate | null>(null);
  return (
    <>
      <Select label="Plataforma" value={platform} onValueChange={setPlatform} options={PLATFORMS} hint="Onde você jogou." />
      <ListSection>
        <ListRow title="Plataforma" trailing={<RowSelect label="Plataforma" value={platform} onValueChange={setPlatform} options={PLATFORMS} />} />
        <ListRow title="Terminei em" trailing={<DatePicker label="Terminei em" value={day} onChange={setDay} max={todayISO()} />} />
      </ListSection>
      <DatePicker variant="field" label="Data do encontro" value={day} onChange={setDay} min={todayISO()} />
      <View className="flex-row flex-wrap gap-2">
        <PickedChip choice="month" value={when} onChange={setWhen} />
        <PickedChip choice="year" value={when} onChange={setWhen} />
        <Text className="self-center text-subhead text-label-2">{when ? `${when.precision}: ${when.date}` : 'Sem data'}</Text>
      </View>
      <TitleMenu eyebrow="Clube" title="Clube do Jogo" large menu={[{ title: 'Clube do Jogo', checked: true, onPress: () => {} }, { title: 'Retrô Local', checked: false, onPress: () => {} }, '-', { title: 'Seus clubes', icon: 'users-round', onPress: () => {} }]} />
      <TitleMenu title="Dezembro de 2026" menu={[{ title: 'Novembro de 2026', onPress: () => {} }, { title: 'Dezembro de 2026', checked: true, onPress: () => {} }]} />
    </>
  );
}

const PARTS = [
  { value: 'base', label: 'Base' },
  { value: 'escolhas', label: 'Escolhas' },
  { value: 'visual', label: 'Visual' },
  { value: 'formularios', label: 'Formulários' },
  { value: 'menus', label: 'Menus' },
  { value: 'pacote', label: 'Pacote (protótipo)' },
] as const;
type Part = (typeof PARTS)[number]['value'];

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3">
      <SectionHeader title={title} />
      {children}
    </View>
  );
}

export function Gallery() {
  const { tema, secao } = useLocalSearchParams<{ tema?: string; secao?: string }>();
  const [part, setPart] = useState<Part>(PARTS.some((p) => p.value === secao) ? (secao as Part) : 'base');
  const [theme] = useThemePref();
  useEffect(() => {
    const t = resolveTheme(tema);
    if (t) setThemePref(t);
  }, [tema]);
  const [seg, setSeg] = useState<'a' | 'b' | 'c'>('a');
  const [on, setOn] = useState(true);
  const [chip, setChip] = useState(1);
  const [rating, setRating] = useState<number | null>(7);
  const [liked, setLiked] = useState(false);
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState(false);
  const [platform, setPlatform] = useState<Platform>('none');
  const wheel = useHoldWheel(() => wheelMenu('full'), { anchor: 'pointer' });
  const list = useHoldList(() => listMenu, { anchor: 'pointer' });
  return (
    <Screen title="Componentes" back="/inicio">
      <Block title="Tema">
        <ChipRow label="Tema">
          {THEMES.map((t) => (
            <Chip key={t.id} label={t.name} selected={t.id === theme} onPress={() => setThemePref(t.id)} />
          ))}
        </ChipRow>
      </Block>
      <Block title="Seção">
        <ChipRow label="Seção">
          {PARTS.map((p) => (
            <Chip key={p.value} label={p.label} selected={p.value === part} onPress={() => setPart(p.value)} />
          ))}
        </ChipRow>
      </Block>
      {part === 'base' ? (
      <>
      <Block title="Texto">
        <Text display className="text-large-title">
          Large title
        </Text>
        <Text className="text-title2">Title 2</Text>
        <Text className="text-headline">Headline</Text>
        <Text>Body — Um jogo por ciclo.</Text>
        <Text className="text-subhead text-label-2">Subhead secundário</Text>
        <Text className="text-footnote text-label-3">Footnote terciário</Text>
      </Block>
      <Block title="Botões">
        <View className="flex-row flex-wrap gap-2">
          <Button title="Filled" />
          <Button title="Tinted" variant="tinted" />
          <Button title="Gray" variant="gray" />
          <Button title="Plain" variant="plain" />
          <Button title="Destructive" variant="destructive" />
          <Button title="Glass" variant="glass" />
          <Button title="Pequeno" size="sm" icon="plus" />
          <Button title="Grande" size="lg" />
          <Button title="Carregando" loading />
          <Button title="Desativado" disabled />
        </View>
        <View className="flex-row gap-2">
          <IconButton icon="share-2" label="Compartilhar" />
          <IconButton icon="plus" label="Adicionar" variant="tinted" />
          <IconButton icon="x" label="Fechar" size="sm" />
          <IconButton icon="star" label="Nota" variant="filled" />
          <IconButton icon="ellipsis" label="Mais" variant="plain" />
        </View>
      </Block>
      <Block title="Controles">
        <Segmented block value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Todos' }, { value: 'b', label: 'Amigos' }, { value: 'c', label: 'Clube' }]} />
        <ListSection>
          <ListRow title="Resultado" trailing={<Segmented size="sm" label="Resultado" value={seg === 'a' ? 'a' : 'b'} onChange={setSeg} options={[{ value: 'a', label: 'Finalizado' }, { value: 'b', label: '100%' }]} />} />
        </ListSection>
        <ChipRow>
          {['Jogando', 'Pausado', 'Terminado', 'Larguei'].map((l, i) => (
            <Chip key={l} label={l} selected={chip === i} onPress={() => setChip(i)} />
          ))}
        </ChipRow>
        <View className="flex-row items-center gap-3">
          <Switch value={on} onChange={setOn} label="Ligado" />
          <LikeButton liked={liked} onLikedChange={setLiked} />
        </View>
      </Block>
      <Block title="Lista">
        <ListSection title="Seus registros" footer="Rodapé da seção.">
          <ListRow title="Terminei em 3 de dezembro" subtitle="“Que jogo.”" trailing={<Stars rating={9} size="sm" />} onPress={() => haptic.tick()} />
          <ListRow leading={<Avatar name="Ana Lima" size={36} />} title="Ana Lima" subtitle="Jogando" trailing={<Stars rating={6} size="sm" />} onPress={() => {}} />
          <ListRow title="Quem vê" trailing="Todos" menu={[{ title: 'Todos', checked: true, onPress: () => {} }, { title: 'Só eu', onPress: () => {} }]} />
          <ListRow destructive title="Apagar registro" chevron={false} onPress={() => void confirm({ title: 'Apagar registro?', message: 'A análise também será apagada.', confirm: 'Apagar', destructive: true })} />
        </ListSection>
      </Block>
      <Block title="Nota">
        <RatingInput label="Nota" value={rating} onChange={setRating} />
        <View className="flex-row items-center gap-4">
          <Stars rating={rating} />
          <AverageRating value={8.4} />
        </View>
      </Block>
      <Block title="Campos">
        <SearchField value={text} onChangeText={setText} placeholder="Buscar jogos" />
        <TextField label="E-mail" placeholder="Seu e-mail" />
        <TextField label="Com erro" value="abc" error="Use um e-mail válido." />
        <TextArea label="O que você achou?" placeholder="Opcional" />
      </Block>
      </>
      ) : null}
      {part === 'escolhas' ? (
      <Block title="Escolhas e datas">
        <PickerBlock />
      </Block>
      ) : null}
      {part === 'visual' ? <VisualBlocks /> : null}
      {part === 'pacote' ? <RevealPack cards={packCards} /> : null}
      {part === 'formularios' ? <FormBlocks /> : null}
      {part === 'menus' ? (
      <>
      <Block title="Capas e menus de segurar">
        <View className="flex-row gap-3">
          <GestureDetector gesture={wheel}>
            <View collapsable={false} className="w-32">
              <Poster src={game.image_url} title={game.title} ratio={264 / 374} />
              <Text className="mt-2 text-footnote font-semibold">Segure: roda</Text>
            </View>
          </GestureDetector>
          <GestureDetector gesture={list}>
            <View collapsable={false} className="w-32">
              <Poster src={null} title="Jogo sem capa" ratio={264 / 374} />
              <Text className="mt-2 text-footnote font-semibold">Segure: lista</Text>
            </View>
          </GestureDetector>
          <Poster src={game.image_url} title={game.title} thumb width={48} />
        </View>
      </Block>
      <Block title="Sobreposições">
        <View className="flex-row flex-wrap gap-2">
          <Button size="sm" variant="gray" title="Folha" onPress={() => setSheet(true)} />
          <Button size="sm" variant="gray" title="Aviso" onPress={() => toast({ message: 'Registro salvo', undo: () => toast({ message: 'Desfeito' }) })} />
          <Button size="sm" variant="gray" title="Erro" onPress={() => toast({ message: 'Não foi possível concluir. Tente de novo.', tone: 'error' })} />
          <Button size="sm" variant="gray" title="Confirmar" onPress={() => void confirm({ title: 'Descartar alterações?', message: 'O que você mudou não será salvo.', confirm: 'Descartar', cancel: 'Continuar', destructive: true })} />
          <Button size="sm" variant="gray" title="Menu" menuOnTap menu={[{ title: 'Editar', icon: 'pencil', onPress: () => {} }, '-', { title: 'Excluir', icon: 'trash-2', destructive: true, onPress: () => {} }]} />
        </View>
      </Block>
      <Block title="Estados">
        <EmptyState icon="history" title="Nenhum registro deste jogo" action={<Button variant="tinted" icon="plus" title="Adicionar" />} />
        <Skeleton className="h-11 rounded-button" />
        <ListSkeleton rows={2} />
      </Block>
      </>
      ) : null}
      <View className="flex-row items-center gap-2">
        <Icon name="check" color="sys-green" />
        <Text className="text-footnote text-label-2">Fim da galeria</Text>
      </View>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Dar nota" cancel trailing={<Button size="sm" title="Salvar" onPress={() => setSheet(false)} />}>
        <View className="gap-4 pb-4">
          <ListSection>
            <View className="min-h-14 flex-row items-center justify-between pl-4 pr-2">
              <Text>Nota</Text>
              <RatingInput label="Nota" value={rating} onChange={setRating} />
            </View>
          </ListSection>
          <TextArea label="O que você achou?" placeholder="Opcional" />
          <ListSection>
            <ListRow title="Quem vê" trailing="Todos" menu={[{ title: 'Todos', checked: true, onPress: () => {} }, { title: 'Só eu', onPress: () => {} }]} />
            <ListRow title="Plataforma" trailing={<RowSelect label="Plataforma" value={platform} onValueChange={setPlatform} options={PLATFORMS} />} />
          </ListSection>
          <Button size="sm" variant="gray" title="Mais ações" menuOnTap menu={[{ title: 'Editar', icon: 'pencil', onPress: () => {} }, { title: 'Excluir', icon: 'trash-2', destructive: true, onPress: () => {} }]} />
        </View>
      </Sheet>
    </Screen>
  );
}
