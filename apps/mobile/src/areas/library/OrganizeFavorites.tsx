import { useState } from 'react';
import { View } from 'react-native';
import { useFavoriteActions, useFavoriteGames } from '@clube-do-jogo/client';
import type { FavoriteEntry } from '@clube-do-jogo/data';
import { isFavoriteHidden } from '@clube-do-jogo/domain';
import { GameRowBody } from '@/components/GameCollection';
import { toRegistroGame } from '@/components/registro-store';
import { Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { ListSkeleton } from '@/ui/feedback';
import { ScreenScroll } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { Sortable, SortableGrip } from '@/ui/sortable';
import { GamePicker } from './GamePicker';

const signature = (entries: readonly FavoriteEntry[]) => entries.map((entry) => `${entry.game.id}:${entry.hidden}`).join('|');

function Editor({ entries, picking, setPicking, draft, setDraft }: { entries: FavoriteEntry[]; picking: boolean; setPicking: (picking: boolean) => void; draft: FavoriteEntry[]; setDraft: (update: (list: FavoriteEntry[]) => FavoriteEntry[]) => void }) {
  const taken = new Set(draft.map((entry) => entry.game.id));
  if (picking)
    return (
      <View className="gap-3">
        <View className="-ml-2 self-start">
          <Button variant="plain" size="sm" icon="chevron-left" title="Favoritos" onPress={() => setPicking(false)} />
        </View>
        <GamePicker
          taken={taken}
          onPick={(game) => setDraft((list) => [{ game, position: null, hidden: false, created_at: new Date().toISOString() }, ...list])}
          onRemove={(game) => setDraft((list) => list.filter((entry) => entry.game.id !== game.id))}
        />
      </View>
    );
  return (
    <View className="gap-4 pb-2">
      <Text className="px-1 text-subhead text-label-2">{entries.length || draft.length ? 'Todos aparecem no seu perfil. Toque no olho para esconder um jogo.' : 'Os jogos que você favoritar aparecem no seu perfil.'}</Text>
      <Button variant="tinted" block icon="plus" title="Adicionar favorito" onPress={() => setPicking(true)} />
      {draft.length > 0 ? (
        <ScreenScroll value={null}>
          <Sortable
            items={draft.map((entry) => entry.game.id)}
            onOrderChange={(order) => setDraft((list) => order.flatMap((id) => list.find((entry) => entry.game.id === id) ?? []))}
            renderItem={(id) => {
              const entry = draft.find((item) => item.game.id === id);
              if (!entry) return <View />;
              return (
                <View className="min-h-[67px] flex-row items-center gap-3 py-1.5 pl-4 pr-4">
                  <View className="min-w-0 flex-1 flex-row items-center gap-3" style={{ opacity: entry.hidden ? 0.45 : 1 }}>
                    <GameRowBody game={toRegistroGame(entry.game)} meta={entry.hidden ? 'Escondido' : undefined} />
                  </View>
                  <IconButton
                    icon={entry.hidden ? 'eye-off' : 'eye'}
                    variant="plain"
                    label={entry.hidden ? 'Mostrar no perfil' : 'Esconder do perfil'}
                    onPress={() => setDraft((list) => list.map((item) => (item.game.id === id ? { ...item, hidden: !item.hidden } : item)))}
                  />
                  <SortableGrip label={`Mover ${entry.game.title}`} />
                </View>
              );
            }}
          />
        </ScreenScroll>
      ) : null}
    </View>
  );
}

function OrganizeSheet({ open, onClose, onClosed, entries }: { open: boolean; onClose: () => void; onClosed: () => void; entries: FavoriteEntry[] }) {
  const { arrangeFavorites } = useFavoriteActions();
  const [initial] = useState(entries);
  const [draft, setDraft] = useState(entries);
  const [picking, setPicking] = useState(false);
  const changed = signature(draft) !== signature(initial);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      title="Favoritos do perfil"
      size="full"
      dirty={changed}
      footer={
        picking ? undefined : (
          <Button
            block
            title="Salvar favoritos"
            disabled={!changed}
            onPress={() => {
              onClose();
              void arrangeFavorites(draft, initial);
            }}
          />
        )
      }
    >
      <Editor entries={initial} picking={picking} setPicking={setPicking} draft={draft} setDraft={setDraft} />
    </Sheet>
  );
}

export function OrganizeFavorites({ open, onClose }: { open: boolean; onClose: () => void }) {
  const favorites = useFavoriteGames();
  const [phase, setPhase] = useState<'closed' | 'waiting' | 'editing'>('closed');
  if (open && phase === 'closed') setPhase('waiting');
  if (phase === 'waiting' && favorites.data && !favorites.isFetching) setPhase('editing');
  if (phase === 'closed') return null;
  const closed = () => setPhase('closed');
  if (phase === 'waiting' || !favorites.data)
    return (
      <Sheet open={open} onClose={onClose} onClosed={closed} title="Favoritos do perfil">
        <ListSkeleton />
      </Sheet>
    );
  return <OrganizeSheet open={open} onClose={onClose} onClosed={closed} entries={favorites.data.map((entry) => ({ ...entry, hidden: isFavoriteHidden(entry) }))} />;
}
